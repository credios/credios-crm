import "server-only";

import { createHash, createHmac } from "node:crypto";

import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { after } from "next/server";

import {
  parceiroContratos,
  parceiroInteracoes,
  parceiros,
  parceiroTentativas,
  parceiroUsuarios,
  users,
} from "../../../db/schema";
import { db } from "@/lib/db";
import { limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { formatPhoneNacional } from "@/lib/formatters/phone";
import { listaDeProdutos } from "@/lib/portal-parceiro/produtos-texto";
import {
  chaveDoTelefone,
  ehCnpj,
  type DadosCadastro,
} from "@/lib/validators/cadastro-parceiro";
import { normalizarWhatsapp } from "@/lib/validators/webhook";

import { lerConfigParceiros } from "./atribuicao";
import { escolherResponsavelDaTriagem, registrarPeriodoNaCarteira } from "./carteira";
import { ATIVIDADE_INTERMEDIACAO_LABEL } from "./constants";
import { sendCadastroParceiroEquipeEmail, sendParceirosNaCarteiraEmail } from "./email";
import { emitirContratoAutomatico } from "./emissao";

// Porta única de entrada de parceiros: página do portal, conversa da Heloísa,
// formulário do site e cadastro manual usam a mesma trava e a mesma busca. A
// tabela não tem índice único (há repetidos antigos), então quem evita dois
// cadastros da mesma pessoa é a trava na transação.

export type ResultadoCadastro =
  | { tipo: "criado"; parceiroId: string }
  /** Candidato sem acesso: só preencheu o que estava vazio. */
  | { tipo: "completado"; parceiroId: string }
  | { tipo: "existente"; parceiroId: string; situacao: "ativo" | "convidado" | "suspenso" | "encerrado" }
  /** Dado diferente do cadastrado: a equipe resolve. */
  | { tipo: "conflito"; parceiroId: string };

type Transacao = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Erro do Drizzle traz os parâmetros (nome, CPF, e-mail): no log vai só o código. */
export function erroSemDados(e: unknown): string {
  const err = e as { name?: string; code?: string; cause?: { code?: string } } | null;
  return err?.cause?.code ?? err?.code ?? err?.name ?? "erro";
}

// ── Trava e busca ───────────────────────────────────────────────────────────

export type ChavesParceiro = {
  documento?: string | null;
  email?: string | null;
  whatsapp?: string | null;
};

/** WhatsApp como fica no cadastro (E.164). Null se curto demais para ser um. */
export function whatsappDoCadastro(v: string | null | undefined): string | null {
  return (v ?? "").replace(/\D/g, "").length < 10 ? null : normalizarWhatsapp(v ?? null);
}

function normalizarChaves(c: ChavesParceiro) {
  return {
    documento: limparDocumento(c.documento) || null,
    email: c.email?.trim().toLowerCase() || null,
    whatsapp: whatsappDoCadastro(c.whatsapp),
    fone: chaveDoTelefone(c.whatsapp),
  };
}

/** Uma por vez e em ordem alfabética: duas transações nunca se esperam em círculo. */
async function travarChaves(tx: Transacao, chaves: string[]): Promise<void> {
  for (const chave of [...new Set(chaves)].sort()) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${chave}, 0))`);
  }
}

/**
 * Segura os cadastros com este documento, e-mail e telefone até o fim da
 * transação. Chame ANTES de procurar: a busca feita depois da trava já enxerga
 * o que o outro envio gravou.
 */
export async function travarCadastro(tx: Transacao, c: ChavesParceiro): Promise<void> {
  const { documento, email, whatsapp, fone } = normalizarChaves(c);
  await travarChaves(tx, [
    ...(documento ? [`parceiro:documento:${documento}`] : []),
    ...(email ? [`parceiro:email:${email}`] : []),
    ...(fone || whatsapp ? [`parceiro:fone:${fone ?? whatsapp}`] : []),
  ]);
}

const DOC_SQL = sql`upper(regexp_replace(coalesce(${parceiros.cpfCnpj}, ''), '[^0-9A-Za-z]', '', 'g'))`;
const DIGITOS_SQL = sql`regexp_replace(coalesce(${parceiros.whatsapp}, ''), '[^0-9]', '', 'g')`;
/** DDD + 8 últimos dígitos, a mesma conta de `chaveDoTelefone`. */
const FONE_SQL = sql`(select case when length(n) in (10, 11) then left(n, 2) || right(n, 8) end
  from (select case when length(d) in (12, 13) and d like '55%' then substr(d, 3) else d end as n
        from (select ${DIGITOS_SQL} as d) x) y)`;

export type CadastroEncontrado = {
  id: string;
  nome: string;
  empresa: string | null;
  email: string | null;
  whatsapp: string | null;
  cpfCnpj: string | null;
  segmento: string | null;
  cidade: string | null;
  estado: string | null;
  status: string;
  consultorId: string | null;
  produtosHabilitados: string[];
  produtosContratados: string[];
  representanteNome: string | null;
  representanteCpf: string | null;
  atividadeIntermediacao: DadosCadastro["atividadeIntermediacao"];
  portalAcesso: string;
  portalPartnerId: string | null;
  createdAt: Date;
  loginEmail: string | null;
  temContrato: boolean;
};

/**
 * Cadastros com o mesmo documento, e-mail (o do cadastro ou o do login) ou
 * telefone, do mais recente para o mais antigo. As linhas ficam seguras até o
 * fim da transação: dois envios que chegam ao mesmo cadastro por dados
 * diferentes não o preenchem ao mesmo tempo.
 */
export async function buscarCadastros(tx: Transacao, c: ChavesParceiro): Promise<CadastroEncontrado[]> {
  const { documento, email, whatsapp, fone } = normalizarChaves(c);
  const condicoes: SQL[] = [];
  if (documento) condicoes.push(sql`${DOC_SQL} = ${documento}`);
  if (email) {
    condicoes.push(sql`lower(trim(${parceiros.email})) = ${email}`, sql`lower(${parceiroUsuarios.email}) = ${email}`);
  }
  if (fone) condicoes.push(sql`${FONE_SQL} = ${fone}`);
  else if (whatsapp) condicoes.push(eq(parceiros.whatsapp, whatsapp));
  if (condicoes.length === 0) return [];

  const linhas = await tx
    .select({
      id: parceiros.id,
      nome: parceiros.nome,
      empresa: parceiros.empresa,
      email: parceiros.email,
      whatsapp: parceiros.whatsapp,
      cpfCnpj: parceiros.cpfCnpj,
      segmento: parceiros.segmento,
      cidade: parceiros.cidade,
      estado: parceiros.estado,
      status: parceiros.status,
      consultorId: parceiros.consultorId,
      produtosHabilitados: parceiros.produtosHabilitados,
      produtosContratados: parceiros.produtosContratados,
      representanteNome: parceiros.representanteNome,
      representanteCpf: parceiros.representanteCpf,
      atividadeIntermediacao: parceiros.atividadeIntermediacao,
      portalAcesso: parceiros.portalAcesso,
      portalPartnerId: parceiros.portalPartnerId,
      createdAt: parceiros.createdAt,
      loginEmail: parceiroUsuarios.email,
      temContrato: sql<boolean>`exists (select 1 from ${parceiroContratos} c
        where c.parceiro_id = ${parceiros.id} and c.status <> 'cancelado')`,
    })
    .from(parceiros)
    .leftJoin(parceiroUsuarios, eq(parceiroUsuarios.parceiroId, parceiros.id))
    .where(or(...condicoes))
    .orderBy(parceiros.id)
    .for("no key update", { of: parceiros });
  return linhas.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Tem contrato, login ou parceria em andamento: ninguém de fora mexe. */
export function temVinculo(p: CadastroEncontrado): boolean {
  return (
    p.portalAcesso !== "sem_acesso" ||
    p.temContrato ||
    p.produtosContratados.length > 0 ||
    p.status === "ativo" ||
    p.status === "encerrado"
  );
}

/**
 * Site e cadastro manual só precisam saber qual cadastro já existe. O mesmo
 * documento pesa mais; depois, quem já é parceiro; depois, o mais recente.
 */
export function principalEntre(lista: CadastroEncontrado[], documento?: string | null): CadastroEncontrado | null {
  const doc = limparDocumento(documento);
  const peso = (p: CadastroEncontrado) =>
    (doc && limparDocumento(p.cpfCnpj) === doc ? 2 : 0) + (temVinculo(p) ? 1 : 0);
  return [...lista].sort((a, b) => peso(b) - peso(a))[0] ?? null;
}

// ── Decisão (pura) ──────────────────────────────────────────────────────────

const plano = (v: string | null | undefined) =>
  (v ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
const vazio = (v: string | null | undefined) => !v?.trim();

/** "João" e "João C." cabem em "João Carlos da Silva". */
function cabeEm(curto: string, longo: string): boolean {
  const resto = plano(longo).split(" ");
  return plano(curto)
    .split(" ")
    .every((parte) => {
      const i = resto.findIndex((r) => r === parte || (parte.length === 1 && r.startsWith(parte)));
      if (i < 0) return false;
      resto.splice(0, i + 1);
      return true;
    });
}

export type Divergencia = "documento" | "email" | "semEmail" | "nome" | "perdido";

/** O que foi informado e não bate com o que já está neste cadastro. */
export function divergencias(p: CadastroEncontrado, d: DadosCadastro): Divergencia[] {
  const out: Divergencia[] = [];
  const doc = limparDocumento(p.cpfCnpj);
  if (doc && doc !== d.documento) out.push("documento");
  const emails = [p.email, p.loginEmail].flatMap((e) => (vazio(e) ? [] : [e!.trim().toLowerCase()]));
  if (emails.length > 0 && !emails.includes(d.email)) out.push("email");
  if (!temVinculo(p)) {
    // O contrato e a senha vão para o e-mail. Telefone e documento de alguém,
    // qualquer um digita: só o e-mail que já estava lá prova quem é a pessoa.
    if (emails.length === 0) out.push("semEmail");
    if (p.status === "perdido") out.push("perdido");
  }
  // O contrato de pessoa física sai no nome do cadastro. Nome de outra pessoa
  // (ou da imobiliária) com o CPF desta daria um contrato errado.
  if (!temVinculo(p) && !ehCnpj(d.documento) && !cabeEm(p.nome, d.nome) && !cabeEm(d.nome, p.nome)) {
    out.push("nome");
  }
  return out;
}

export type Decisao =
  | { tipo: "criar" }
  | { tipo: "completar"; alvo: CadastroEncontrado; outros: CadastroEncontrado[] }
  | { tipo: "existente"; alvo: CadastroEncontrado }
  | { tipo: "conflito"; alvo: CadastroEncontrado; diferencas: Divergencia[]; outros: CadastroEncontrado[] };

/** `encontrados` vem do mais recente para o mais antigo. */
export function decidirCadastro(encontrados: CadastroEncontrado[], d: DadosCadastro): Decisao {
  if (encontrados.length === 0) return { tipo: "criar" };
  const mesmoDocumento = (p: CadastroEncontrado) => limparDocumento(p.cpfCnpj) === d.documento;
  const conflito = (alvo: CadastroEncontrado): Decisao => ({
    tipo: "conflito",
    alvo,
    diferencas: divergencias(alvo, d),
    outros: encontrados.filter((p) => p !== alvo),
  });

  const comVinculo = encontrados.filter(temVinculo);
  if (comVinculo.length > 1) return conflito(comVinculo.find(mesmoDocumento) ?? comVinculo[0]!);
  if (comVinculo.length === 1) {
    const alvo = comVinculo[0]!;
    return divergencias(alvo, d).length > 0 ? conflito(alvo) : { tipo: "existente", alvo };
  }

  // Só candidatos daqui para baixo. Documento de outra pessoa é contradição.
  const outroDocumento = encontrados.find((p) => divergencias(p, d).includes("documento"));
  if (outroDocumento) return conflito(outroDocumento);
  const servem = encontrados.filter((p) => divergencias(p, d).length === 0);
  const alvo = servem.find(mesmoDocumento) ?? servem[0];
  if (!alvo) return conflito(encontrados[0]!);
  return { tipo: "completar", alvo, outros: encontrados.filter((p) => p !== alvo) };
}

/** Só o que está vazio no cadastro. `rotulos` vai para o histórico. */
export function camposParaCompletar(
  p: CadastroEncontrado,
  d: DadosCadastro,
): { set: Partial<typeof parceiros.$inferInsert>; rotulos: string[]; diferentes: string[] } {
  const set: Partial<typeof parceiros.$inferInsert> = {};
  const rotulos: string[] = [];
  const diferentes: string[] = [];
  const pj = ehCnpj(d.documento);

  if (vazio(p.cpfCnpj)) {
    set.cpfCnpj = d.documento;
    rotulos.push(pj ? "CNPJ" : "CPF");
  }
  if (vazio(p.email)) {
    set.email = d.email;
    rotulos.push("e-mail");
  }
  if (vazio(p.whatsapp)) {
    set.whatsapp = d.whatsapp;
    rotulos.push("WhatsApp");
  } else if (chaveDoTelefone(p.whatsapp) !== chaveDoTelefone(d.whatsapp)) {
    diferentes.push(`WhatsApp ${formatPhoneNacional(d.whatsapp)}`);
  }
  // Nome incompleto ("João") ganha o sobrenome; nome diferente fica como está.
  if (plano(d.nome).length > plano(p.nome).length && cabeEm(p.nome, d.nome)) {
    set.nome = d.nome;
    rotulos.push("nome completo");
  } else if (!cabeEm(d.nome, p.nome)) {
    diferentes.push(`contato ${d.nome}`);
  }
  if (pj) {
    if (vazio(p.empresa)) {
      set.empresa = d.empresa;
      rotulos.push("razão social");
    } else if (plano(p.empresa) !== plano(d.empresa)) {
      diferentes.push(`razão social ${d.empresa}`);
    }
    // Nome e CPF de quem assina são um par: não misturar duas pessoas.
    const mesmoNome = vazio(p.representanteNome) || plano(p.representanteNome) === plano(d.representanteNome);
    const mesmoCpf = vazio(p.representanteCpf) || limparDocumento(p.representanteCpf) === d.representanteCpf;
    if (!mesmoNome || !mesmoCpf) {
      diferentes.push(`quem assina ${d.representanteNome}`);
    } else if (vazio(p.representanteNome) || vazio(p.representanteCpf)) {
      if (vazio(p.representanteNome)) set.representanteNome = d.representanteNome;
      if (vazio(p.representanteCpf)) set.representanteCpf = d.representanteCpf;
      rotulos.push("quem assina pela empresa");
    }
  }
  if (!p.atividadeIntermediacao && d.atividadeIntermediacao) {
    set.atividadeIntermediacao = d.atividadeIntermediacao;
    rotulos.push("atividade do CNPJ");
  }
  if (vazio(p.segmento) && d.segmento) {
    set.segmento = d.segmento;
    rotulos.push("área de atuação");
  }
  // A UF informada é da cidade informada: só entra se a cidade for a mesma.
  if (vazio(p.cidade) && d.cidade && (vazio(p.estado) || p.estado === d.estado)) {
    set.cidade = d.cidade;
    rotulos.push("cidade");
  }
  if (vazio(p.estado) && d.estado && (vazio(p.cidade) || plano(p.cidade) === plano(d.cidade))) {
    set.estado = d.estado;
    rotulos.push("UF");
  }
  return { set, rotulos, diferentes };
}

// ── Cadastro ────────────────────────────────────────────────────────────────

const DE_ONDE = {
  portal: "pela página de cadastro do portal",
  heloisa: "na conversa com a Heloísa, no WhatsApp",
  link: "pelo link de cadastro que a Heloísa enviou",
} as const;

const MOTIVO: Record<Divergencia, string> = {
  documento: "documento diferente do que já temos",
  email: "e-mail diferente do que já temos",
  nome: "nome diferente do que já temos",
  semEmail: "o cadastro que já temos não tem e-mail para confirmar quem é a pessoa",
  perdido: "o cadastro que já temos está como perdido",
};

/** Do aceite do uso dos dados fica o que foi aceito, quando e de onde. */
export type AceiteDados = {
  versao: string;
  em: string;
  canal: "portal" | "whatsapp";
  ip?: string | null;
  navegador?: string | null;
};

const REPETIR_AVISO_APOS_DIAS = 7;

/**
 * Evento no histórico do parceiro que não se repete: a mesma situação de novo
 * em menos de 7 dias não grava nem avisa ninguém outra vez.
 */
async function registrarSemRepetir(
  tx: Transacao,
  e: { parceiroId: string; kind: string; assunto: string; conteudo: string; metadata?: Record<string, unknown> },
): Promise<boolean> {
  const chave = createHash("sha256").update(e.assunto).digest("hex").slice(0, 16);
  const [ja] = await tx
    .select({ id: parceiroInteracoes.id })
    .from(parceiroInteracoes)
    .where(
      and(
        eq(parceiroInteracoes.parceiroId, e.parceiroId),
        sql`${parceiroInteracoes.metadata} ->> 'kind' = ${e.kind}`,
        sql`${parceiroInteracoes.metadata} ->> 'chave' = ${chave}`,
        sql`${parceiroInteracoes.criadoEm} > now() - make_interval(days => ${REPETIR_AVISO_APOS_DIAS}::int)`,
      ),
    )
    .limit(1);
  if (ja) return false;
  await tx.insert(parceiroInteracoes).values({
    parceiroId: e.parceiroId,
    tipo: "evento_sistema",
    conteudo: e.conteudo,
    metadata: { ...e.metadata, kind: e.kind, chave },
  });
  return true;
}

export async function emailsDosAdmins(): Promise<string[]> {
  const rows = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.perfil, "admin"), eq(users.ativo, true)));
  return rows.map((r) => r.email);
}

/** E-mail da equipe sai depois da resposta; fora de uma requisição, sai na hora. */
async function avisarDepois(tarefa: () => Promise<void>): Promise<void> {
  const segura = () =>
    tarefa().catch((e) => console.error("[cadastro-parceiro] aviso à equipe falhou:", erroSemDados(e)));
  try {
    after(segura);
  } catch {
    await segura();
  }
}

/** Quem recebe um candidato novo, se a distribuição estiver ligada. */
export async function responsavelPelaTriagem(): Promise<{ id: string; nome: string; email: string } | null> {
  const config = await lerConfigParceiros().catch(() => null);
  return config?.distribuirTriagem ? escolherResponsavelDaTriagem().catch(() => null) : null;
}

function situacaoDe(p: CadastroEncontrado): "ativo" | "convidado" | "suspenso" | "encerrado" {
  if (p.status === "encerrado") return "encerrado";
  if (p.portalAcesso === "suspenso") return "suspenso";
  return p.portalAcesso === "ativo" || p.status === "ativo" ? "ativo" : "convidado";
}

/**
 * Cadastro feito pelo próprio parceiro. Cria, completa um candidato que ainda
 * não tem acesso, ou devolve o que já existe. Nunca troca um dado que já estava
 * no cadastro. Depois de "criado" e "completado", chame `concluirAutocadastro`.
 *
 * Quem chama mostra a MESMA resposta nos quatro casos e não registra o erro
 * inteiro em log (`erroSemDados`): ele leva os dados da pessoa.
 */
export async function cadastrarParceiro(
  dados: DadosCadastro,
  o: {
    origem: "portal" | "heloisa";
    /** Preencheu a página do portal a partir do link da conversa. */
    peloLink?: boolean;
    aceite?: AceiteDados;
  },
): Promise<ResultadoCadastro> {
  const deOnde = DE_ONDE[o.peloLink ? "link" : o.origem];
  // Fora da transação: usa outra conexão.
  const responsavel = await responsavelPelaTriagem();

  const r = await db.transaction(async (tx) => {
    await travarCadastro(tx, dados);
    const decisao = decidirCadastro(await buscarCadastros(tx, dados), dados);

    if (decisao.tipo === "existente") {
      const { alvo } = decisao;
      return {
        resultado: { tipo: "existente", parceiroId: alvo.id, situacao: situacaoDe(alvo) } as const,
        aviso: null,
      };
    }

    if (decisao.tipo === "conflito") {
      const { alvo, diferencas, outros } = decisao;
      const informado = [
        // Pode ser documento de outra pessoa: no histórico fica só o final.
        `${ehCnpj(dados.documento) ? "CNPJ" : "CPF"} com final ${dados.documento.slice(-4)}`,
        `nome ${dados.empresa ?? dados.nome}`,
        `e-mail ${dados.email}`,
        `WhatsApp ${formatPhoneNacional(dados.whatsapp)}`,
      ].join(", ");
      const motivo = diferencas.length
        ? diferencas.map((x) => MOTIVO[x]).join("; ")
        : "mais de um cadastro com estes dados";
      const novo = await registrarSemRepetir(tx, {
        parceiroId: alvo.id,
        kind: "autocadastro_conflito",
        assunto: `${dados.documento}|${dados.email}`,
        conteudo:
          `Tentativa de cadastro ${deOnde}: ${motivo}. Nada foi mudado. Informado agora: ${informado}.` +
          (outros.length ? ` Outros cadastros com os mesmos dados: ${outros.map((p) => p.nome).join(", ")}.` : "") +
          " Fale com a pessoa e acerte o cadastro.",
        metadata: { diferencas, outros: outros.map((p) => p.id), origem: o.origem },
      });
      return {
        resultado: { tipo: "conflito", parceiroId: alvo.id } as const,
        aviso: novo ? ({ tipo: "conflito", id: alvo.id, nome: alvo.nome, detalhe: motivo } as const) : null,
      };
    }

    const produtos = listaDeProdutos(dados.produtos);
    const atividade = dados.atividadeIntermediacao
      ? ` Atividade de intermediação no CNPJ: ${ATIVIDADE_INTERMEDIACAO_LABEL[dados.atividadeIntermediacao].toLowerCase()}.`
      : "";
    const aceite = o.aceite ? " Autorizou o uso dos dados para o cadastro." : "";
    const metadata = { origem: o.origem, produtos: dados.produtos, ...(o.aceite ? { aceite: o.aceite } : {}) };

    if (decisao.tipo === "completar") {
      const { alvo, outros } = decisao;
      const { set, rotulos, diferentes } = camposParaCompletar(alvo, dados);
      const mudouProdutos = [...alvo.produtosHabilitados].sort().join() !== [...dados.produtos].sort().join();
      await tx
        .update(parceiros)
        .set({
          ...set,
          produtosHabilitados: dados.produtos,
          updatedAt: new Date(),
        })
        .where(eq(parceiros.id, alvo.id));
      const novidade = rotulos.length > 0 || mudouProdutos;
      const novo = await registrarSemRepetir(tx, {
        parceiroId: alvo.id,
        kind: "autocadastro_completado",
        // Reenvio que não muda nada não vira outro evento.
        assunto: novidade ? `${rotulos.join()}|${dados.produtos.join()}` : "sem novidade",
        conteudo:
          `Completou o cadastro ${deOnde}.` +
          (rotulos.length ? ` Preencheu: ${rotulos.join(", ")}.` : "") +
          ` Produtos: ${produtos}.${atividade}${aceite}` +
          (diferentes.length ? ` Informou diferente e ficou como estava: ${diferentes.join(", ")}.` : "") +
          (outros.length
            ? ` Há outros cadastros com o mesmo contato: ${outros.map((p) => p.nome).join(", ")}.`
            : ""),
        metadata: { ...metadata, campos: Object.keys(set), outros: outros.map((p) => p.id) },
      });
      return {
        resultado: { tipo: "completado", parceiroId: alvo.id } as const,
        aviso:
          novo && novidade
            ? ({ tipo: "completado", id: alvo.id, nome: set.nome ?? alvo.nome, detalhe: produtos } as const)
            : null,
      };
    }

    const [criado] = await tx
      .insert(parceiros)
      .values({
        nome: dados.nome,
        empresa: dados.empresa,
        email: dados.email,
        whatsapp: dados.whatsapp,
        cpfCnpj: dados.documento,
        representanteNome: dados.representanteNome,
        representanteCpf: dados.representanteCpf,
        atividadeIntermediacao: dados.atividadeIntermediacao,
        segmento: dados.segmento,
        cidade: dados.cidade,
        estado: dados.estado,
        produtosHabilitados: dados.produtos,
        origem: o.origem,
        status: "novo",
        // Sem distribuição automática, fica sem dono: a triagem é do admin.
        ...(responsavel ? { consultorId: responsavel.id, atribuidoEm: new Date() } : {}),
      })
      .returning({ id: parceiros.id });
    const id = criado!.id;
    if (responsavel) {
      await registrarPeriodoNaCarteira(tx, {
        parceiroId: id,
        userId: responsavel.id,
        motivo: "Distribuição automática da triagem",
        feitoPor: null,
      });
    }
    await tx.insert(parceiroInteracoes).values({
      parceiroId: id,
      tipo: "evento_sistema",
      conteudo:
        `Cadastro feito pelo próprio parceiro ${deOnde}. Produtos: ${produtos}.${atividade}${aceite}` +
        (responsavel ? ` Distribuído para ${responsavel.nome}.` : ""),
      metadata: { ...metadata, kind: "autocadastro_criado", distribuidoPara: responsavel?.id ?? null },
    });
    return {
      resultado: { tipo: "criado", parceiroId: id } as const,
      aviso: { tipo: "criado", id, nome: dados.empresa ?? dados.nome, detalhe: produtos } as const,
    };
  });

  const { aviso } = r;
  if (aviso) {
    await avisarDepois(async () => {
      await sendCadastroParceiroEquipeEmail({ ...aviso, deOnde }, await emailsDosAdmins());
      if (aviso.tipo === "criado" && responsavel) {
        await sendParceirosNaCarteiraEmail({
          para: { email: responsavel.email, nome: responsavel.nome },
          parceiros: [{ id: aviso.id, nome: aviso.nome }],
          motivo: `cadastro feito ${deOnde} (distribuição automática)`,
        });
      }
    });
  }
  return r.resultado;
}

/**
 * Emite o contrato e manda o convite (um e-mail só). Se não der, a equipe fica
 * sabendo uma vez e o cadastro continua lá.
 */
export async function concluirAutocadastro(
  parceiroId: string,
  origem: "autocadastro" | "heloisa",
): Promise<{ ok: true } | { ok: false; erro: string }> {
  // Envio repetido (dois cliques) não gera dois convites: o segundo mataria o
  // link do primeiro.
  const tentativa = [{ chave: `conclusao:${parceiroId}`, limites: [{ max: 1, minutos: 2 }] }];
  if (!(await registrarTentativa(tentativa))) return { ok: true };

  const r = await emitirContratoAutomatico(parceiroId, origem).catch((e) => {
    console.error("[cadastro-parceiro] emissão automática falhou:", erroSemDados(e));
    return { ok: false as const, erro: "Falha inesperada ao gerar o contrato." };
  });
  if (r.ok) return { ok: true };

  // Libera a próxima tentativa na hora.
  await db
    .delete(parceiroTentativas)
    .where(inArray(parceiroTentativas.chaveHash, tentativa.map((t) => hashDaChave(t.chave))));
  await avisarEquipeSobre(parceiroId, {
    kind: "autocadastro_sem_contrato",
    tipo: "sem_contrato",
    detalhe: r.erro,
    conteudo: `O próximo passo não saiu sozinho. ${r.erro} O parceiro está esperando o e-mail com o contrato.`,
  });
  return { ok: false, erro: r.erro };
}

/** Situação que precisa de gente: histórico do parceiro e e-mail aos admins, sem repetir. */
export async function avisarEquipeSobre(
  parceiroId: string,
  a: { kind: string; tipo: "sem_contrato" | "sem_acesso"; detalhe: string; conteudo: string },
): Promise<void> {
  const p = await db.transaction(async (tx) => {
    await travarChaves(tx, [`parceiro:aviso:${parceiroId}`]);
    const [linha] = await tx
      .select({ nome: parceiros.nome, empresa: parceiros.empresa })
      .from(parceiros)
      .where(eq(parceiros.id, parceiroId))
      .limit(1);
    if (!linha) return null;
    const novo = await registrarSemRepetir(tx, {
      parceiroId,
      kind: a.kind,
      assunto: a.detalhe,
      conteudo: a.conteudo,
    });
    return novo ? linha : null;
  });
  if (!p) return;
  await avisarDepois(async () =>
    sendCadastroParceiroEquipeEmail(
      { tipo: a.tipo, id: parceiroId, nome: p.empresa ?? p.nome, detalhe: a.detalhe },
      await emailsDosAdmins(),
    ),
  );
}

// ── Limite de tentativas ────────────────────────────────────────────────────

/**
 * No banco fica só o resumo da chave. Com segredo do servidor: sem ele, um IP ou
 * e-mail conhecido poderia ser conferido contra a tabela.
 */
function hashDaChave(chave: string): string {
  return createHmac("sha256", process.env.WEBHOOK_SECRET ?? "credios").update(chave).digest("hex");
}

/**
 * Quem conta como "o mesmo IP". No IPv6 cada pessoa recebe um bloco /64 inteiro:
 * sem agrupar, trocar de endereço a cada envio driblaria o limite.
 */
export function faixaDoIp(ip: string): string {
  const v4 = ip.match(/(?:^|:)(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (v4 || !ip.includes(":")) return v4 ?? ip;
  const [inicio, fim] = ip.toLowerCase().split("%")[0]!.split("::");
  const antes = inicio ? inicio.split(":") : [];
  const depois = fim ? fim.split(":") : [];
  const zeros = fim === undefined ? 0 : Math.max(0, 8 - antes.length - depois.length);
  const grupos = [...antes, ...Array<string>(zeros).fill("0"), ...depois];
  return `${grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

type Tentativa = { chave: string; limites: { max: number; minutos: number }[] };

/**
 * Conta a tentativa e diz se cabe em todos os limites. Vale para todas as
 * instâncias (banco, não memória). Tentativa recusada não é gravada: insistir
 * não prolonga o bloqueio. Registros com mais de 2 dias saem aqui mesmo.
 */
export async function registrarTentativa(tentativas: Tentativa[]): Promise<boolean> {
  const itens = tentativas.map((t) => ({ hash: hashDaChave(t.chave), limites: t.limites }));
  return db.transaction(async (tx) => {
    await travarChaves(tx, itens.map((i) => `tentativa:${i.hash}`));
    // Pula o que outra chamada já está apagando: limpeza não pode travar envio.
    await tx.execute(sql`delete from ${parceiroTentativas} where id in (
      select id from ${parceiroTentativas} where criado_em < now() - interval '2 days'
      for update skip locked)`);
    for (const { hash, limites } of itens) {
      for (const { max, minutos } of limites) {
        const [c] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(parceiroTentativas)
          .where(
            and(
              eq(parceiroTentativas.chaveHash, hash),
              sql`${parceiroTentativas.criadoEm} > now() - make_interval(mins => ${minutos}::int)`,
            ),
          );
        if ((c?.n ?? 0) >= max) return false;
      }
    }
    await tx.insert(parceiroTentativas).values(itens.map((i) => ({ chaveHash: i.hash })));
    return true;
  });
}
