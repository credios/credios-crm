// ═══════════════════════════════════════════════════════════
// O que o condomínio lê: página do link, os dois PDFs, WhatsApp e ata.
// Um lugar só, para a mesma simulação ter as mesmas palavras e os mesmos
// números em todo canal. Módulo puro.
//
// O crédito é próprio da Credios (CLAUDE.md §14): nada aqui fala em banco,
// financiador, fundo ou "melhor proposta" (teste em condominio-textos.test.ts).
// ═══════════════════════════════════════════════════════════

import { maskCnpj } from "@/lib/formatters/cpf-cnpj";
import { reaisPorExtenso } from "@/lib/formatters/extenso";

import type { EscolhaCondominio, LinhaCondominio } from "./simulacao";

// ───────────────────────── números ─────────────────────────

/** "R$ 300.000" ou "R$ 17.340,69": centavos só quando existem. */
export function dinheiro(v: number): string {
  const casas = Math.round(v * 100) % 100 === 0 ? 0 : 2;
  return `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}`;
}

/** "2,58%" */
export const porcento = (v: number): string =>
  `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

/** "2027-02-26" → "26/02/2027" */
export const dia = (ymd: string): string => ymd.split("-").reverse().join("/");

// ───────────────────────── nome do condomínio ─────────────────────────

/** Nome que já diz o que é ("Edifício Aurora") dispensa a palavra "condomínio". */
export function artigoDoCondominio(nome: string): { artigo: "o" | "a"; nome: string } {
  const n = nome.trim();
  if (/^associa[çc][ãa]o\b/i.test(n)) return { artigo: "a", nome: n };
  if (/^(condom[íi]nio|cond\b|edif[íi]cio|ed\b|residencial|conjunto|pr[ée]dio|parque|centro)/i.test(n)) {
    return { artigo: "o", nome: n };
  }
  return { artigo: "o", nome: `condomínio ${n}` };
}

const com = (prefixo: "" | "d", nome: string) => {
  const c = artigoDoCondominio(nome);
  return `${prefixo}${c.artigo} ${c.nome}`;
};
/** "o Edifício Aurora" */
export const oCondominio = (nome: string) => com("", nome);
/** "do Edifício Aurora" */
export const doCondominio = (nome: string) => com("d", nome);

// ───────────────────────── documentos ─────────────────────────

export type DocumentoCondominio = { id: string; nome: string; detalhe: string };

/** O que a Credios precisa para analisar e aprovar. */
export const DOCS_APROVACAO: DocumentoCondominio[] = [
  {
    id: "cnpj",
    nome: "Cartão do CNPJ do condomínio",
    detalhe: "Sai na hora e de graça no site da Receita Federal.",
  },
  {
    id: "convencao",
    nome: "Convenção do condomínio",
    detalhe: "Completa, com as alterações. A administradora costuma ter; se não, peça no Cartório de Registro de Imóveis.",
  },
  {
    id: "balancetes",
    nome: "Balancetes dos últimos 3 meses",
    detalhe: "Um por mês, com as receitas e as despesas. Peça à administradora.",
  },
  {
    // A administradora que recebe na conta dela não costuma dar extrato (owner, 28/12/2026).
    id: "extratos",
    nome: "Extratos bancários, se houver conta própria",
    detalhe: "Dos últimos 3 meses, de todas as contas. Se a conta é da administradora, não precisa: bastam os balancetes.",
  },
  {
    id: "inadimplencia",
    nome: "Relatório detalhado da inadimplência",
    detalhe: "Peça à administradora: unidade, meses em aberto e valor de cada uma. Não precisa dos nomes.",
  },
];

/** O que falta para assinar o contrato e liberar o dinheiro. */
export const DOCS_ASSINATURA: DocumentoCondominio[] = [
  {
    id: "ata_eleicao",
    nome: "Ata de eleição do síndico, registrada",
    detalhe: "Registrada no Cartório de Títulos e Documentos, com o mandato em vigor. É ela que dá ao síndico o poder de assinar pelo condomínio.",
  },
  {
    id: "ata_credito",
    nome: "Ata da assembleia que aprovou o crédito",
    detalhe: "Com o valor do crédito, o número e o valor das parcelas.",
  },
];

// ───────────────────────── avisos ─────────────────────────

export const DEPENDE =
  "A contratação depende da análise do condomínio pela Credios e da aprovação em assembleia.";

/** Sempre junto da validade: proposta com prazo, sozinha, parece crédito aprovado. */
export const SUJEITA = "Sujeita à análise da Credios e à aprovação em assembleia.";

export const ORDEM_DOS_DOCUMENTOS =
  "Primeiro a Credios analisa os documentos do condomínio. Com a aprovação, você convoca a assembleia e junta as 2 atas.";

/** A primeira pergunta de um morador que lê a ata. */
export const SOBRE_A_CESSAO =
  "Cessão de cotas quer dizer que o condomínio usa parte do que vai arrecadar nos próximos meses para pagar as parcelas.";

export const SOBRE_A_ASSEMBLEIA =
  "Todos os condôminos precisam ser convocados, com o assunto na pauta. O número de votos depende da finalidade do crédito e da convenção: confirme com a administradora antes de convocar.";

/** "Proposta válida até 26/02/2027 (60 dias)" */
export const validade = (validaAte: string, dias: number) => `Proposta válida até ${dia(validaAte)} (${dias} dias)`;

/** Nunca dizer que é "igual a um empréstimo": a frase enfraquece o motivo de não haver IOF. */
export const MOTIVO_SEM_IOF = "Sem IOF: o contrato é de antecipação de receita condominial.";

/** Só onde as parcelas são fixas (não no IPCA + da simulação da ficha). */
export const SEM_IOF =
  MOTIVO_SEM_IOF +
  " Na prática, nada muda para o condomínio: recebe o valor e paga em parcelas fixas.";

export const SOBRE_O_CET =
  "O Custo Efetivo Total (CET) junta tudo o que se paga em um número só. Aqui ele é igual à taxa de juros, porque não há IOF nem tarifa. É por ele que se comparam propostas.";

// ───────────────────────── a simulação em palavras ─────────────────────────

export const parcelas = (l: LinhaCondominio) => `${l.meses} parcelas de ${dinheiro(l.parcela)}`;

/** "Total de R$ 416.617,20": o que o condomínio mais olha, logo abaixo da parcela. */
export const total = (l: LinhaCondominio) => `Total de ${dinheiro(l.total)}`;

/** "Em média, R$ 217 por unidade ao mês"; null sem o número de unidades. */
export function porUnidade(l: LinhaCondominio): string | null {
  return l.porUnidade === null ? null : `Em média, ${dinheiro(Math.round(l.porUnidade))} por unidade ao mês`;
}

export const primeiraParcela = (carencia: number) => `${carencia} dias depois da liberação`;

/** O detalhe do prazo escolhido, na ordem em que aparece na página e no PDF. */
export type ItemDoResumo = { id: "recebe" | "primeira" | "total" | "taxa" | "iof" | "cet"; rotulo: string; valor: string; nota: string | null };

export function resumo(e: EscolhaCondominio, l: LinhaCondominio): ItemDoResumo[] {
  return [
    { id: "recebe", rotulo: "O condomínio recebe", valor: dinheiro(e.valor), nota: null },
    { id: "primeira", rotulo: "Primeira parcela", valor: primeiraParcela(e.carencia), nota: null },
    {
      id: "total",
      rotulo: "Total das parcelas",
      valor: dinheiro(l.total),
      nota: `${dinheiro(l.juros)} são juros`,
    },
    { id: "taxa", rotulo: "Taxa de juros", valor: `${porcento(l.taxaAm)} ao mês`, nota: `${porcento(l.taxaAa)} ao ano` },
    { id: "iof", rotulo: "IOF", valor: "Não há", nota: null },
    { id: "cet", rotulo: "Custo Efetivo Total (CET)", valor: `${porcento(l.taxaAa)} ao ano`, nota: `${porcento(l.taxaAm)} ao mês` },
  ];
}

/** Mensagem pronta para o conselho, o grupo do condomínio ou o prestador. */
export function textoWhatsApp(p: {
  nome: string;
  escolha: EscolhaCondominio;
  linha: LinhaCondominio;
  validaAte: string;
  url: string;
}): string {
  const { escolha: e, linha: l } = p;
  const unidade = porUnidade(l);
  return [
    `*Simulação de crédito para ${oCondominio(p.nome)}*`,
    "",
    `Valor: ${dinheiro(e.valor)}`,
    `Pagamento: *${parcelas(l)}*`,
    `Total das parcelas: *${dinheiro(l.total)}*`,
    ...(unidade ? [unidade] : []),
    `Primeira parcela: ${primeiraParcela(e.carencia)}`,
    `Juros: ${porcento(l.taxaAm)} ao mês`,
    `CET: ${porcento(l.taxaAa)} ao ano`,
    "",
    SEM_IOF,
    "",
    `Proposta válida até ${dia(p.validaAte)}. ${SUJEITA}`,
    `Veja os detalhes e simule outros valores: ${p.url}`,
  ].join("\n");
}

// ───────────────────────── ata ─────────────────────────

const FINALIDADE_NA_ATA: Record<string, string> = {
  "Obra / Reforma": "obra e reforma",
  "Fachada e pintura": "obra de fachada e pintura",
  Elevadores: "obra nos elevadores",
  "Impermeabilização / Telhado": "impermeabilização e telhado",
  "Energia solar": "instalação de energia solar",
  "Segurança e portaria": "segurança e portaria",
  "Individualização de água ou gás": "individualização de água ou gás",
  "Quitação de dívidas": "quitação de dívidas",
};

const LACUNA = "__________";

export const APOIO_DA_ATA =
  "É uma sugestão, já com o valor e as parcelas desta simulação. Confira a redação com a administradora e use depois que a Credios aprovar.";

export const PAUTA_DA_ATA = "Contratação de crédito mediante cessão de cotas condominiais.";

/** Sugestão de redação para a ata que aprova o crédito, com os números da simulação. */
export function textoDaAta(p: {
  nome: string;
  cnpj: string | null;
  finalidade: string | null;
  escolha: EscolhaCondominio;
  linha: LinhaCondominio;
}): string[] {
  const { escolha: e, linha: l } = p;
  const finalidade = (p.finalidade && FINALIDADE_NA_ATA[p.finalidade]) || LACUNA;
  const cnpj = p.cnpj ? maskCnpj(p.cnpj) : LACUNA;
  return [
    `Por ____ votos a favor, ____ contra e ____ abstenções, a assembleia aprovou que ${oCondominio(p.nome)}, CNPJ ${cnpj}, contrate crédito no valor de até ${dinheiro(e.valor)} (${reaisPorExtenso(e.valor)}), para ${finalidade}, mediante cessão de cotas condominiais.`,
    `O pagamento será feito em até ${l.meses} parcelas mensais de até ${dinheiro(l.parcela)} (${reaisPorExtenso(l.parcela)}) cada.`,
    "O síndico fica autorizado a assinar o contrato, a cessão das cotas e os demais documentos necessários, dentro desses limites.",
  ];
}

// ───────────────────────── passo a passo ─────────────────────────

/** Caminho do crédito em linguagem de cliente (PDF de uma página). */
export const PASSOS = {
  aprovacao: {
    titulo: "Para a Credios aprovar",
    apoio: "Com estes documentos a Credios faz a análise.",
    documentos: DOCS_APROVACAO,
  },
  assinatura: {
    titulo: "Para assinar o contrato",
    apoio: "Depois que a Credios aprovar. Com estes 2 documentos, assinamos e o dinheiro é liberado.",
    documentos: DOCS_ASSINATURA,
  },
} as const;
