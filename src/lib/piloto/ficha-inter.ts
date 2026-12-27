// Ficha pronta para o cadastro no Inter: os dados do caso na ordem do portal de
// parceiros, com o que falta destacado. É uma PESSOA que confere e digita; nada
// aqui conversa com o banco. Puro: testado em tests/ficha-inter.test.ts.
//
// Cada dado diz de onde veio quando não é o do cadastro. O que vem da leitura
// dos documentos ou da consulta de CPF é para conferir antes de digitar.

import type { DadosExtraidos } from "@/lib/pre-analise/politica";

/** Menor valor de crédito que o portal do Inter aceita. */
export const INTER_VALOR_MINIMO_REAIS = 70_000;
/** Limite do campo de nome no portal. */
const NOME_MAX = 50;

export type LeadFicha = {
  nome: string;
  cpf: string | null;
  whatsapp: string | null;
  email: string | null;
  estadoCivil: string | null;
  ocupacao: string | null;
  rendaMensalCentavos: number | null;
  tipoImovel: string | null;
  situacaoImovel: string | null;
  valorImovelCentavos: number | null;
  saldoDevedorCentavos: number | null;
  valorCreditoCentavos: number | null;
  objetivoCredito: string | null;
  cidade: string | null;
  estado: string | null;
  imovelCep: string | null;
  imovelLogradouro: string | null;
  imovelNumero: string | null;
  imovelComplemento: string | null;
  imovelBairro: string | null;
  conjugeNome: string | null;
  conjugeCpf: string | null;
  conjugeEmail: string | null;
  conjugeNascimento: string | null;
  conjugeWhatsapp: string | null;
  conjugeOcupacao: string | null;
  conjugeRendaCentavos: number | null;
};

/** O que a consulta de CPF traz e serve à ficha (sempre "confirmar com o cliente"). */
export type CadastroFicha = {
  dataNascimento?: string | null;
  enderecos?: Array<{
    logradouro?: string;
    numero?: string;
    complemento?: string;
    bairro?: string;
    cidade?: string;
    uf?: string;
    cep?: string;
  }> | null;
} | null;

export type CampoFicha = {
  rotulo: string;
  /** Null = falta. */
  valor: string | null;
  /** Texto a copiar, no formato que o portal aceita digitado. */
  copiar?: string;
  /** De onde veio, ou o que conferir. */
  nota?: string;
  /** Quem resolve quando falta. */
  falta?: "cliente" | "consultor";
};

export type GrupoFicha = { titulo: string; campos: CampoFicha[] };

export type FichaInter = {
  grupos: GrupoFicha[];
  /** O que perguntar ao cliente, na ordem do portal. */
  perguntar: string[];
  /** O que o consultor define com ele antes de cadastrar. */
  definir: string[];
};

const limpo = (s: string | null | undefined): string | null => s?.trim() || null;
const digitos = (s: string) => s.replace(/\D/g, "");

function reais(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function campoValor(rotulo: string, centavos: number | null, extra: Partial<CampoFicha> = {}): CampoFicha {
  if (!centavos || centavos <= 0) return { rotulo, valor: null, falta: "cliente", ...extra };
  return { rotulo, valor: `R$ ${reais(centavos)}`, copiar: reais(centavos), ...extra };
}

function campoTexto(rotulo: string, texto: string | null | undefined, extra: Partial<CampoFicha> = {}): CampoFicha {
  const v = limpo(texto);
  return v ? { rotulo, valor: v, copiar: v, ...extra } : { rotulo, valor: null, falta: "cliente", ...extra };
}

function campoCpf(cpf: string | null | undefined, nota?: string): CampoFicha {
  const d = digitos(cpf ?? "");
  if (d.length !== 11) return { rotulo: "CPF", valor: null, falta: "cliente" };
  return { rotulo: "CPF", valor: d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4"), copiar: d, nota };
}

function campoTelefone(e164: string | null | undefined): CampoFicha {
  const d = digitos(e164 ?? "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length < 10 || d.length > 11) return { rotulo: "Telefone", valor: null, falta: "cliente" };
  return { rotulo: "Telefone", valor: d.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3"), copiar: d };
}

/** "1980-03-07" ou "07/03/1980 00:00:00" viram "07/03/1980"; o resto, null. */
export function dataBr(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return br ? `${br[1]}/${br[2]}/${br[3]}` : null;
}

function campoNascimento(opcoes: Array<[string | null | undefined, string | undefined]>): CampoFicha {
  for (const [v, nota] of opcoes) {
    const d = dataBr(v);
    if (d) return { rotulo: "Data de nascimento", valor: d, copiar: d, nota };
  }
  return { rotulo: "Data de nascimento", valor: null, falta: "cliente" };
}

/** O nome completo do documento vale mais que o digitado no site. */
function campoNome(cadastro: string | null, documento: string | null | undefined): CampoFicha {
  const doc = limpo(documento);
  const cad = limpo(cadastro);
  const nome = doc ?? cad;
  if (!nome) return { rotulo: "Nome completo", valor: null, falta: "cliente" };
  const notas = [
    doc && cad && doc.localeCompare(cad, "pt-BR", { sensitivity: "base" }) !== 0
      ? `nos documentos; no cadastro está "${cad}"`
      : null,
    nome.length > NOME_MAX ? `o portal aceita até ${NOME_MAX} letras` : null,
  ].filter(Boolean);
  return { rotulo: "Nome completo", valor: nome, copiar: nome, nota: notas.join("; ") || undefined };
}

function enderecoEmLinha(e: {
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cep?: string | null;
}): string | null {
  const rua = [limpo(e.logradouro), limpo(e.numero)].filter(Boolean).join(", ");
  if (!rua) return null;
  const cidade = [limpo(e.cidade), limpo(e.uf)].filter(Boolean).join("/");
  const cep = digitos(e.cep ?? "");
  return [
    rua,
    limpo(e.complemento),
    limpo(e.bairro),
    cidade || null,
    cep.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function rendaDosDocumentos(d: DadosExtraidos | null): string | undefined {
  if (!d) return undefined;
  const extratos = d.extratos_titular.media_recorrente_mensal ?? 0;
  const ir = (d.ir_titular.renda_tributavel_anual + d.ir_titular.rendimentos_isentos_anual) / 12;
  const partes = [
    extratos > 0 ? `R$ ${reais(Math.round(extratos * 100))} por mês nos extratos` : null,
    ir > 0 ? `R$ ${reais(Math.round(ir * 100))} por mês no IR` : null,
  ].filter(Boolean);
  return partes.length ? partes.join("; ") : undefined;
}

const COM_CONJUGE = new Set(["Casado(a)", "União Estável"]);

export function montarFichaInter(
  lead: LeadFicha,
  documentos: DadosExtraidos | null,
  cadastro: CadastroFicha = null,
): FichaInter {
  const doc = documentos;
  const enderecoConsulta = enderecoEmLinha(cadastro?.enderecos?.[0] ?? {});

  const grupos: GrupoFicha[] = [
    {
      titulo: "Proponente",
      campos: [
        campoCpf(
          lead.cpf ?? doc?.titular.cpf,
          !lead.cpf && doc?.titular.cpf ? "lido nos documentos" : undefined,
        ),
        campoNome(lead.nome, doc?.titular.nome),
        campoNascimento([
          [doc?.titular.data_nascimento, "lida nos documentos"],
          [cadastro?.dataNascimento, "da consulta de CPF; confirmar"],
        ]),
        campoTelefone(lead.whatsapp),
        campoTexto("E-mail", lead.email),
        campoTexto("Estado civil", lead.estadoCivil),
        campoTexto("Tipo de renda", lead.ocupacao),
        campoValor("Renda bruta", lead.rendaMensalCentavos, { nota: rendaDosDocumentos(doc) }),
        enderecoConsulta
          ? {
              rotulo: "Endereço residencial",
              valor: enderecoConsulta,
              copiar: enderecoConsulta,
              nota: "da consulta de CPF; confirmar com o cliente",
            }
          : { rotulo: "Endereço residencial", valor: null, falta: "cliente" },
      ],
    },
  ];

  if (lead.estadoCivil && COM_CONJUGE.has(lead.estadoCivil)) {
    grupos.push({
      titulo: "Cônjuge",
      campos: [
        campoCpf(
          lead.conjugeCpf ?? doc?.conjuge.cpf,
          !lead.conjugeCpf && doc?.conjuge.cpf ? "lido nos documentos" : undefined,
        ),
        campoNome(lead.conjugeNome, doc?.conjuge.nome),
        campoNascimento([
          [doc?.conjuge.data_nascimento, "lida nos documentos"],
          [lead.conjugeNascimento, undefined],
        ]),
        campoTelefone(lead.conjugeWhatsapp),
        campoTexto("E-mail", lead.conjugeEmail, {
          nota:
            limpo(lead.conjugeEmail)?.toLowerCase() === limpo(lead.email)?.toLowerCase() && limpo(lead.email)
              ? "igual ao do titular; o portal pede um e-mail por pessoa"
              : undefined,
        }),
        campoTexto("Tipo de renda", lead.conjugeOcupacao),
        campoValor("Renda bruta", lead.conjugeRendaCentavos),
      ],
    });
  }

  const enderecoCadastro = enderecoEmLinha({
    logradouro: lead.imovelLogradouro,
    numero: lead.imovelNumero,
    complemento: lead.imovelComplemento,
    bairro: lead.imovelBairro,
    cidade: lead.cidade,
    uf: lead.estado,
    cep: lead.imovelCep,
  });
  const enderecoIptu = limpo(doc?.iptu.endereco);
  const alienado = doc?.matricula.onus.some(
    (o) => o.ativo && (o.tipo === "alienacao_fiduciaria" || o.tipo === "hipoteca"),
  );
  const saldo = lead.saldoDevedorCentavos ?? 0;
  const quitado: string | null =
    saldo > 0
      ? `Não, saldo de R$ ${reais(saldo)}`
      : lead.situacaoImovel
        ? lead.situacaoImovel === "Quitado"
          ? "Sim"
          : `Não (${lead.situacaoImovel})`
        : null;

  grupos.push({
    titulo: "Imóvel",
    campos: [
      campoTexto("Categoria", lead.tipoImovel),
      campoValor("Valor do imóvel", lead.valorImovelCentavos),
      enderecoCadastro
        ? { rotulo: "Endereço do imóvel", valor: enderecoCadastro, copiar: enderecoCadastro }
        : enderecoIptu
          ? { rotulo: "Endereço do imóvel", valor: enderecoIptu, copiar: enderecoIptu, nota: "lido no IPTU" }
          : { rotulo: "Endereço do imóvel", valor: null, falta: "cliente" },
      { rotulo: "Habite-se", valor: null, falta: "cliente" },
      quitado
        ? {
            rotulo: "Quitado",
            valor: quitado,
            nota: quitado === "Sim" && alienado ? "a matrícula mostra garantia ativa; conferir" : undefined,
          }
        : { rotulo: "Quitado", valor: null, falta: "cliente" },
    ],
  });

  const credito = lead.valorCreditoCentavos ?? 0;
  grupos.push({
    titulo: "Operação",
    campos: [
      campoValor("Valor do crédito", lead.valorCreditoCentavos, {
        nota:
          credito > 0 && credito < INTER_VALOR_MINIMO_REAIS * 100
            ? "o Inter aceita a partir de R$ 70 mil"
            : undefined,
      }),
      campoTexto("Finalidade", lead.objetivoCredito),
      { rotulo: "Prazo", valor: null, falta: "cliente" },
      { rotulo: "Price ou SAC", valor: null, falta: "consultor" },
      { rotulo: "Taxa pré ou pós-fixada", valor: null, falta: "consultor" },
      { rotulo: "Incluir despesas", valor: null, falta: "consultor" },
    ],
  });

  const pendentes = (quem: "cliente" | "consultor") =>
    grupos.flatMap((g) =>
      g.campos
        .filter((c) => c.valor === null && c.falta === quem)
        .map((c) => (g.titulo === "Cônjuge" ? `${c.rotulo} do cônjuge` : c.rotulo)),
    );
  return { grupos, perguntar: pendentes("cliente"), definir: pendentes("consultor") };
}
