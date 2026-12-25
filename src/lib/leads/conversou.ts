// O cliente CONVERSOU com a Heloísa, ou só respondeu "ok"? Decide a primeira
// mensagem do consultor (owner, 25/12/2026): quem conversou não ouve as mesmas
// perguntas de novo. Puro — testável. A consulta está em `conversa-heloisa.ts`.
//
// Contam FATOS que o cliente contou, não quantidade de mensagens: dez "ok" não
// são conversa, e três respostas boas são. Medido em 70 clientes de 90 dias:
// 40 conversaram, 30 não, e nenhum ficou no meio do caminho.

import { formatBrlFromCents } from "@/lib/formatters/currency";
import { formatProperName } from "@/lib/formatters/proper-name";

export type FatosDaConversa = {
  /** Respondeu à Heloísa pelo menos uma vez. */
  respondeu: boolean;
  /** Confirmou (ou corrigiu) os valores da simulação. */
  confirmouValores: boolean;
  objetivo: string | null;
  titularidade: string | null;
  imovelRegularizado: string | null;
  pendencia: string | null;
  urgencia: string | null;
  avaliouSimulacao: boolean;
  estadoCivilInformado: boolean;
  mandouDocumento: boolean;
};

export function conversouComHeloisa(f: FatosDaConversa): boolean {
  if (!f.respondeu) return false;
  const fatos = [
    f.objetivo,
    f.titularidade,
    f.imovelRegularizado,
    f.pendencia,
    f.urgencia,
    f.avaliouSimulacao,
    f.estadoCivilInformado,
    f.mandouDocumento,
  ].filter(Boolean).length;
  return fatos >= 2 || (f.confirmouValores && fatos >= 1);
}

export type DadosDoResumo = {
  valorCreditoCentavos: number | null;
  /** O que ele disse na conversa (texto livre gravado pela IA). */
  objetivo: string | null;
  /** O que marcou no formulário (lista fechada). */
  objetivoCadastro: string | null;
  tipoImovel: string | null;
  situacaoImovel: string | null;
  cidade: string | null;
  urgencia: string | null;
};

const OBJETIVO_CADASTRO: Record<string, string> = {
  "quitar dívidas": "quitar dívidas",
  "capital de giro": "capital de giro",
  "reforma / construção": "reforma ou construção",
  reforma: "reforma",
  investir: "investir",
  investimento: "investir",
};

// Assunto delicado não volta para o cliente numa mensagem pronta.
const DELICADO =
  /cliente|negativ|serasa|score|nome sujo|restri|protest|process|judicial|penhora|leil[aã]o|fal[eê]nc|invent[aá]rio|div[oó]rcio|doen[cç]a|tratamento|sa[uú]de|agiota|\bn[aã]o\b|\?|\d/i;

/** "quitar dívidas" — só se for curto e puder ser repetido ao cliente. */
function objetivoFalado(d: DadosDoResumo): string | null {
  const dito = (d.objetivo ?? "")
    .trim()
    .replace(/^(para|pra)\s+/i, "")
    .replace(/[.;:!]+$/, "");
  if (dito.length >= 5 && dito.length <= 45 && !DELICADO.test(dito) && !/[.;:\n]/.test(dito)) {
    return dito.charAt(0).toLowerCase() + dito.slice(1);
  }
  return OBJETIVO_CADASTRO[(d.objetivoCadastro ?? "").trim().toLowerCase()] ?? null;
}

const IMOVEIS: Record<string, { nome: string; a: boolean }> = {
  casa: { nome: "casa", a: true },
  "casa de rua": { nome: "casa", a: true },
  "casa de condomínio": { nome: "casa em condomínio", a: true },
  apartamento: { nome: "apartamento", a: false },
  "sala comercial": { nome: "sala comercial", a: true },
  loja: { nome: "loja", a: true },
  galpão: { nome: "galpão", a: false },
  comercial: { nome: "imóvel comercial", a: false },
  terreno: { nome: "terreno", a: false },
};

/** "um apartamento quitado em Joinville" */
function imovelFalado(d: DadosDoResumo): string {
  const t = IMOVEIS[(d.tipoImovel ?? "").trim().toLowerCase()] ?? { nome: "imóvel", a: false };
  const sit = (d.situacaoImovel ?? "").trim().toLowerCase();
  const situacao = sit === "quitado" || sit === "financiado" ? ` ${sit.slice(0, -1)}${t.a ? "a" : "o"}` : "";
  const cidade = d.cidade?.trim() ? ` em ${formatProperName(d.cidade)}` : "";
  return `${t.a ? "uma" : "um"} ${t.nome}${situacao}${cidade}`;
}

const PRAZO: Record<string, string> = {
  ate_30_dias: "para os próximos 30 dias",
  "1_3_meses": "para daqui a um a três meses",
};

/**
 * {{resumo_conversa}}: o que o cliente já contou, em uma frase. Só listas
 * fechadas, valores do cadastro e um objetivo curto: nada de renda, dívida,
 * pendência do imóvel ou situação do nome.
 */
export function resumoDaConversa(d: DadosDoResumo): string {
  const objetivo = objetivoFalado(d);
  const valor = d.valorCreditoCentavos ? ` de ${formatBrlFromCents(d.valorCreditoCentavos).replace(/,00$/, "")}` : "";
  const prazo = PRAZO[d.urgencia ?? ""];
  return [
    `crédito${valor}${objetivo ? ` para ${objetivo}` : ""}`,
    `com ${imovelFalado(d)} como garantia`,
    prazo ? `${prazo}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** {{proximo_passo}}: com reunião marcada, a mensagem já puxa a conversa antes dela. */
export function proximoPassoDaConversa(reuniao: { rotulo: string } | null): string {
  return reuniao
    ? `Nossa reunião está marcada para ${reuniao.rotulo}. Se quiser tirar alguma dúvida antes, é só me chamar por aqui: assim a gente já chega adiantado.`
    : "Ficou alguma dúvida que eu já possa responder? Se preferir falar por telefone, me diga o melhor horário e eu te ligo.";
}

/** Usada quando nenhuma mensagem ativa do playbook leva {{resumo_conversa}}. */
export const MENSAGEM_JA_CONVERSOU = `{{saudacao}}, {{primeiro_nome}}! Aqui é {{primeiro_nome_consultor}}, da Credios. Li a sua conversa com a Heloísa e vou continuar o seu atendimento a partir daqui, então não precisa repetir nada.

O que já anotei: {{resumo_conversa}}.

{{proximo_passo}}`;

/** Mensagem do playbook feita para quem já conversou com a Heloísa. */
export const ehMensagemDeQuemConversou = (conteudo: string) => conteudo.includes("{{resumo_conversa}}");
