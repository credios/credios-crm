import "server-only";

import { eq } from "drizzle-orm";

import { parceiroInteracoes, parceiros, parceiroUsuarios } from "../../../db/schema";
import { db } from "@/lib/db";
import { isValidCpf, limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { convidarParceiro, sincronizarEmailDeLogin } from "@/lib/portal-parceiro/conta";
import { regrasDoContrato } from "@/lib/portal-parceiro/contrato/mescla";
import { mesclarContratoPrevia, normalizarProdutos } from "@/lib/portal-parceiro/contrato/previa";
import {
  contratoVigente,
  garantirContratoPendente,
  situacaoContratual,
} from "@/lib/portal-parceiro/contrato/servico";
import { sendNovoContratoParceiroEmail } from "@/lib/portal-parceiro/email";
import { listaDeProdutos } from "@/lib/portal-parceiro/produtos-texto";

import { descreverRegra } from "./comissao-regras";
import { PARCEIRO_STATUS_PROSPECT } from "./constants";

// Emissão do contrato de parceria, por dois caminhos com o mesmo núcleo
// (`concluirEmissao`): gera o contrato pendente, montado pelos produtos, e avisa
// o parceiro — convite + contrato num e-mail só para quem ainda não tem senha;
// "novo contrato" para quem tem.
//
//  - `emitirContrato`: "Emitir contrato" no CRM (plano de 04/12/2026, 4.5). A
//    pessoa grava produtos e percentuais e completa os dados que faltam.
//  - `emitirContratoAutomatico`: fim do cadastro no portal ou da conversa com a
//    Heloísa (28/12/2026). Sem autor humano e só com o que já está no cadastro.

export type EmissaoInput = {
  produtos: string[];
  /**
   * Ausente = manter o do cadastro; null = sem percentual combinado, vale a
   * tabela vigente. Só admin muda (a rota confere).
   */
  comissaoCgiBps?: number | null;
  comissaoCondominioBps?: number | null;
  /** Dados que faltam para o contrato, preenchidos no próprio diálogo. */
  dados?: {
    cpfCnpj?: string | null;
    email?: string | null;
    empresa?: string | null;
    representanteNome?: string | null;
    representanteCpf?: string | null;
  };
};

export type ResultadoEmissao =
  | { ok: true; contratoId: string; avisado: "convite" | "novo_contrato" | "nenhum" }
  | { ok: false; erro: string; faltando?: string[] };

/** O que falta no cadastro para gerar o contrato (lista legível). */
export function dadosFaltandoParaContrato(p: {
  email: string | null;
  cpfCnpj: string | null;
  empresa: string | null;
  representanteNome: string | null;
  representanteCpf: string | null;
}): string[] {
  const falta: string[] = [];
  const doc = limparDocumento(p.cpfCnpj);
  if (!p.email) falta.push("e-mail");
  if (doc.length !== 11 && doc.length !== 14) falta.push("CPF ou CNPJ");
  if (doc.length === 14) {
    if (!p.empresa?.trim()) falta.push("razão social da empresa");
    if (!p.representanteNome?.trim()) falta.push("nome de quem assina pela empresa");
    if (!isValidCpf(p.representanteCpf)) falta.push("CPF de quem assina pela empresa");
  }
  return falta;
}

type Parceiro = typeof parceiros.$inferSelect;
type MudancasNoCadastro = Partial<typeof parceiros.$inferInsert>;

/** Travas comuns: parceiro suspenso ou encerrado não recebe contrato. */
async function parceiroParaEmissao(
  parceiroId: string,
): Promise<{ ok: true; p: Parceiro } | { ok: false; erro: string }> {
  const [p] = await db.select().from(parceiros).where(eq(parceiros.id, parceiroId)).limit(1);
  if (!p) return { ok: false, erro: "Parceiro não encontrado." };
  if (p.portalAcesso === "suspenso") {
    return { ok: false, erro: "O acesso deste parceiro ao portal está suspenso. Reative antes." };
  }
  if (p.status === "encerrado") {
    return { ok: false, erro: "Esta parceria está encerrada. Reabra antes de emitir contrato." };
  }
  return { ok: true, p };
}

/** Como o histórico conta a emissão sem autor humano. */
const EMISSAO_AUTOMATICA: Record<"autocadastro" | "heloisa", string> = {
  autocadastro: "Contrato emitido automaticamente pelo cadastro no portal",
  heloisa: "Contrato emitido automaticamente pela conversa com a Heloísa",
};

/**
 * Núcleo da emissão: confere o que falta, grava o cadastro, gera o contrato,
 * registra no histórico e avisa o parceiro. `autor` nulo = automático.
 */
async function concluirEmissao(
  p: Parceiro,
  mudancas: MudancasNoCadastro,
  quem:
    | { autor: { id: string; nome: string }; origem: "equipe" }
    | { autor: null; origem: "autocadastro" | "heloisa" },
): Promise<ResultadoEmissao> {
  const cadastro = { ...p, ...mudancas };
  const produtos = normalizarProdutos(cadastro.produtosHabilitados);
  const faltando = dadosFaltandoParaContrato(cadastro);
  if (faltando.length > 0) {
    return { ok: false, erro: `Falta preencher: ${faltando.join(", ")}.`, faltando };
  }

  const set: MudancasNoCadastro = { ...mudancas, updatedAt: new Date() };
  // Quem recebe contrato sai da fase de prospecção.
  if ((PARCEIRO_STATUS_PROSPECT as readonly string[]).includes(p.status)) {
    set.status = "convidado_portal";
    set.convidadoPortalEm = new Date();
  }
  await db.update(parceiros).set(set).where(eq(parceiros.id, p.id));

  const autorId = quem.autor?.id ?? null;
  const pendente = await garantirContratoPendente(p.id, {
    criar: true,
    emitidoPor: autorId,
    origem: quem.origem,
  });
  if (!pendente.ok) return { ok: false, erro: pendente.erro };

  const regras = regrasDoContrato({ ...cadastro, produtos });
  const percentuais = produtos
    .map((x) => `${x === "CGI" ? "CGI" : "condomínio"} ${descreverRegra(regras[x]!)}`)
    .join("; ");
  const inicio = quem.autor
    ? `Contrato emitido por ${quem.autor.nome}`
    : EMISSAO_AUTOMATICA[quem.origem];
  await db.insert(parceiroInteracoes).values({
    parceiroId: p.id,
    autorId,
    tipo: "evento_sistema",
    conteudo: `${inicio}: ${listaDeProdutos(produtos)} (${percentuais}).`,
    metadata: {
      kind: "contrato_emitido",
      contratoId: pendente.id,
      produtos,
      regras,
      origem: quem.origem,
    },
  });

  // ── Aviso ao parceiro ──
  const [login] = await db
    .select({ senhaHash: parceiroUsuarios.senhaHash })
    .from(parceiroUsuarios)
    .where(eq(parceiroUsuarios.parceiroId, p.id))
    .limit(1);
  if (!login?.senhaHash) {
    const r = await convidarParceiro(p.id, autorId, { contratoProdutos: produtos });
    if (!r.ok) return { ok: false, erro: `Contrato gerado, mas o convite falhou: ${r.erro}` };
    return { ok: true, contratoId: pendente.id, avisado: "convite" };
  }
  const vigente = await contratoVigente(p.id);
  const envio = await sendNovoContratoParceiroEmail({
    nome: cadastro.nome,
    email: cadastro.email!,
    produtos,
    novaVersao: !!vigente,
  });
  return { ok: true, contratoId: pendente.id, avisado: envio.ok ? "novo_contrato" : "nenhum" };
}

/** "Emitir contrato" no CRM: alguém da equipe escolhe produtos e percentuais. */
export async function emitirContrato(
  parceiroId: string,
  input: EmissaoInput,
  autor: { id: string; nome: string; podeMudarIdentidade: boolean },
): Promise<ResultadoEmissao> {
  const produtos = normalizarProdutos(input.produtos);
  if (produtos.length === 0) return { ok: false, erro: "Marque pelo menos um produto." };

  const alvo = await parceiroParaEmissao(parceiroId);
  if (!alvo.ok) return alvo;
  const { p } = alvo;

  // ── Dados que faltam (só preenche o que veio; identidade travada depois do convite) ──
  const set: MudancasNoCadastro = {};
  const d = input.dados ?? {};
  const novoEmail = d.email?.trim().toLowerCase() || undefined;
  const novoDoc = d.cpfCnpj ? limparDocumento(d.cpfCnpj) || undefined : undefined;
  const novoRepCpf = d.representanteCpf ? d.representanteCpf.replace(/\D/g, "") || undefined : undefined;
  const mudaIdentidade =
    (novoEmail !== undefined && novoEmail !== p.email) ||
    (novoDoc !== undefined && novoDoc !== p.cpfCnpj) ||
    (d.representanteNome?.trim() && d.representanteNome.trim() !== p.representanteNome) ||
    (novoRepCpf !== undefined && novoRepCpf !== p.representanteCpf);
  if (mudaIdentidade && p.portalAcesso !== "sem_acesso" && !autor.podeMudarIdentidade) {
    return {
      ok: false,
      erro: "Este parceiro já tem acesso ao portal: e-mail, CPF/CNPJ e representante só o administrador altera.",
    };
  }
  if (novoRepCpf && !isValidCpf(novoRepCpf)) return { ok: false, erro: "CPF de quem assina inválido." };
  if (novoEmail !== undefined && novoEmail !== p.email) {
    const r = await sincronizarEmailDeLogin(parceiroId, novoEmail);
    if (!r.ok) return { ok: false, erro: r.erro };
    set.email = novoEmail;
  }
  if (novoDoc !== undefined) set.cpfCnpj = novoDoc;
  if (d.empresa?.trim()) set.empresa = d.empresa.trim();
  if (d.representanteNome?.trim()) set.representanteNome = d.representanteNome.trim();
  if (novoRepCpf !== undefined) set.representanteCpf = novoRepCpf;

  // ── Produtos e percentuais ──
  set.produtosHabilitados = produtos;
  if (input.comissaoCgiBps !== undefined) set.comissaoPadraoBps = input.comissaoCgiBps;
  if (input.comissaoCondominioBps !== undefined) set.comissaoCondominioBps = input.comissaoCondominioBps;

  return concluirEmissao(p, set, {
    autor: { id: autor.id, nome: autor.nome },
    origem: "equipe",
  });
}

/**
 * Emissão sem autor humano, no fim do cadastro no portal ou da conversa com a
 * Heloísa. Usa só o que já está no cadastro (produtos, dados e percentual) e
 * passa pelas mesmas travas da emissão pela equipe.
 *
 * Quem já tem contrato assinado para todos os produtos do cadastro não recebe
 * outro por aqui: contrato assinado mantém o percentual que tem, e trocar é
 * decisão da equipe.
 */
export async function emitirContratoAutomatico(
  parceiroId: string,
  origem: "autocadastro" | "heloisa",
): Promise<ResultadoEmissao> {
  const alvo = await parceiroParaEmissao(parceiroId);
  if (!alvo.ok) return alvo;
  const { p } = alvo;
  if (normalizarProdutos(p.produtosHabilitados).length === 0) {
    return { ok: false, erro: "Nenhum produto no cadastro para gerar o contrato.", faltando: ["produto"] };
  }
  const { vigente, faltando } = await situacaoContratual(parceiroId, p.produtosHabilitados);
  if (vigente && faltando.length === 0) {
    return { ok: false, erro: "Este parceiro já tem contrato assinado para esses produtos." };
  }
  return concluirEmissao(p, {}, { autor: null, origem });
}

export { mesclarContratoPrevia };
