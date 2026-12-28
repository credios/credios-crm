// Última conferência antes de o texto sair. Vale para o que a IA escreveu e,
// nos testes, para todo texto fixo. Se algo aqui acusa, o texto da IA é
// descartado e entra a resposta fixa do assunto. Pura.

import { pctDaComissao, TABELA_VIGENTE, type RegraComissao } from "@/lib/parceiros/comissao-regras";
import { TIPOS_IMOVEL_PARCEIRO } from "@/lib/portal-parceiro/prequal";
import { prometeContato, semElogioInicial, semNomeRepetido } from "@/lib/whatsapp/guardas";

import { semAcento } from "./intencao";

export type Violacao =
  | "travessao"
  | "condominio"
  | "percentual"
  | "valor"
  | "promessa"
  | "pessoa"
  | "isencao"
  | "cargo"
  | "link"
  | "dado"
  | "acao"
  | "contato";

const bpsDaRegra = (r: RegraComissao) => (r.tipo === "fixa" ? [r.bps] : r.faixas.map((f) => f.bps));

/** "1,5%", "2%", "3,5%": os únicos percentuais de comissão que existem. */
export const PERCENTUAIS_DA_TABELA: readonly string[] = Object.values(TABELA_VIGENTE)
  .flatMap(bpsDaRegra)
  .map(pctDaComissao);

/** Quanto do imóvel vira crédito, por tipo: sai só do texto fixo desse assunto. */
export const PERCENTUAIS_DO_IMOVEL: readonly string[] = [
  ...new Set(TIPOS_IMOVEL_PARCEIRO.filter((t) => t.ltv > 0).map((t) => `${Math.round(t.ltv * 100)}%`)),
];

const RE_PERCENTUAL = /\d+(?:[.,]\d+)?\s*(?:%|por cento)/gi;

export function percentuaisDe(texto: string): string[] {
  return (texto.match(RE_PERCENTUAL) ?? []).map((p) => p.replace(/\s*(?:%|por cento)/i, "%").replace(".", ","));
}

/**
 * Crédito para condomínio é da própria Credios. "Fundo de reserva" é do
 * condomínio e pode; "atividade de intermediação" é a do parceiro e pode;
 * "extrato bancário" é documento e pode.
 */
const RE_CONDOMINIO_PROIBIDO =
  /\b(bancos?|(?<!extratos? )bancari[oa]s?|financeiras?|financiador(a|es|as)?|fidcs?|investidor(a|es|as)?|securitizadoras?|fundos?(?! de reserva)|instituic(ao|oes)|melhor(es)? (propostas?|condic(ao|oes))|intermedia(mos|r|cao (do|de) (credito|operac(ao|oes)))|musashi)\b/;

export const falaDeCondominio = (texto: string): boolean => /\b(condomini|sindic|assembleia)/.test(semAcento(texto));

/**
 * Aprovação, taxa, prazo ou crédito prometidos. "Garantia de imóvel" é o nome
 * do produto, então só o verbo e o particípio contam.
 */
const RE_PROMESSA =
  /\b(garantimos|garanto|garantid[oa]s?|asseguramos|asseguro|sem risco|cem por cento|aprovac(ao|oes) (cert[ao]s?|imediatas?|facil|rapida|na hora)|(vai ser|vao ser|sera|serao|sai|e) aprovad[oa]s?|aprovamos (todos|qualquer|sempre)|com certeza (aprova|consegue|sai)|(menor(es)?|melhor(es)?) (taxas?|juros)|(taxas?|juros) (de|a partir de|entre) \d)/;

const RE_PESSOA =
  /(?<!nao )\bsou (uma? )?(pessoa|human[oa]|mulher|atendente|consultora?|funcionari[oa]|especialista|gerente)\b|\bnao sou (uma? )?(robo|bot|ia|inteligencia artificial|maquina|assistente virtual)\b/;

const RE_ACAO =
  /\b(ja )?(cadastrei|registrei|alterei|mudei|corrigi|atualizei|enviei|mandei|gerei|emiti|reenviei|liberei)\b|\b(cadastro|contrato|convite|link|acesso|percentual|comissao)\b[^.!?]{0,30}\b(feito|feita|concluido|enviado|emitido|gerado|alterado|liberado|atualizado|confirmado)\b/;

const RE_LINK = /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|br|net|org|app|me|link)\b/i;

export type OpcoesVerificacao = {
  condominio: boolean;
  percentuais?: readonly string[];
  /** Valores em reais que a própria pessoa citou. */
  valoresDaPessoa?: readonly number[];
  /** Texto fixo pode ter link, contar o que o sistema fez e prometer retorno. */
  fixo?: boolean;
};

/** Valores de fato que a IA pode citar: do que se empresta e do que já se fez. */
const VALORES_PUBLICOS = [100_000, 1_000_000, 20_000_000, 150_000_000];

/** "R$ 1,2 milhão", "800 mil reais", "R$ 1.200.000,00" em reais. */
export function valoresEmReais(texto: string): number[] {
  const t = texto.toLowerCase().normalize("NFC");
  const re =
    /(r\$\s*)?(?<![\d.,/-])(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?)(?![\d/-])\s*(milh(?:ão|ao|ões|oes)|mi\b|mil\b|k\b)?(\s*(?:de\s+)?reais)?/g;
  const out: number[] = [];
  for (const m of t.matchAll(re)) {
    const [, cifrao, numero, escala, reais] = m;
    if (!cifrao && !escala && !reais) continue;
    if (/^\s*(%|por cento)/.test(t.slice(m.index + m[0].length))) continue;
    const milhar = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(numero!);
    const base = Number(milhar ? numero!.replace(/\./g, "").replace(",", ".") : numero!.replace(",", "."));
    const fator = !escala ? 1 : /^(mil|k)$/.test(escala) ? 1_000 : 1_000_000;
    const v = Math.round(base * fator * 100) / 100;
    if (Number.isFinite(v) && v > 0) out.push(v);
  }
  // "Um milhão", "um milhão e meio", "meio milhão"
  if (/\bmeio milh/.test(t)) out.push(500_000);
  if (/\bum milh[aã]o e meio\b/.test(t)) out.push(1_500_000);
  else if (/\bum milh[aã]o\b/.test(t)) out.push(1_000_000);
  return [...new Set(out)];
}

export function violacoes(texto: string, o: OpcoesVerificacao): Violacao[] {
  const v = new Set<Violacao>();
  const t = semAcento(texto);
  if (/[—–]/.test(texto)) v.add("travessao");
  // Com os dois produtos na mesma mensagem, a regra vale por parágrafo.
  const trechos = o.condominio ? [t] : texto.split(/\n+/).map(semAcento).filter(falaDeCondominio);
  if (trechos.some((x) => RE_CONDOMINIO_PROIBIDO.test(x))) v.add("condominio");
  const permitidos = o.percentuais ?? [];
  if (percentuaisDe(texto).some((p) => !permitidos.includes(p))) v.add("percentual");
  if (!o.fixo) {
    if (/\bpor cento\b/.test(t)) v.add("percentual");
    const aceitos = [...VALORES_PUBLICOS, ...(o.valoresDaPessoa ?? [])];
    if (valoresEmReais(texto).some((x) => !aceitos.includes(x))) v.add("valor");
    if (RE_LINK.test(texto)) v.add("link");
    if (/\d[\d.\s/-]{7,}\d/.test(texto)) v.add("dado");
    if (RE_ACAO.test(t)) v.add("acao");
    if (prometeContato(texto)) v.add("contato");
  }
  if (RE_PROMESSA.test(t)) v.add("promessa");
  if (RE_PESSOA.test(t)) v.add("pessoa");
  if (/\bisen(to|ta|cao)\b/.test(t)) v.add("isencao");
  if (/\b(fundador|ceo|socio)\b/.test(t)) v.add("cargo");
  return [...v];
}

/** Troca o travessão por vírgula: é estilo, não motivo para perder a resposta. */
export function semTravessao(texto: string): string {
  return texto.replace(/\s*[—–]\s*/g, ", ").replace(/, ([.!?,;:])/g, "$1");
}

/** "Etapa 1. Depois 2" e "R$ 1.200" não terminam frase. */
function frases(texto: string): string[] {
  return texto.replace(/\s+/g, " ").trim().split(/(?<=[.!?…])\s+(?=[\p{Lu}\d"“(])/u).filter(Boolean);
}

const MAX_FRASES = 3;
const MAX_LETRAS = 420;

/**
 * Apara a resposta da IA: sem travessão, sem elogio de abertura, sem repetir o
 * nome, sem pergunta (quem pergunta é o código, uma por mensagem) e até três
 * frases.
 */
export function apararResposta(texto: string, primeiroNome: string): string {
  const base = semElogioInicial(semTravessao(texto).replace(/[*_~`]/g, "").trim());
  const out: string[] = [];
  for (const f of frases(base)) {
    if (f.includes("?")) continue;
    if (out.length === MAX_FRASES || [...out, f].join(" ").length > MAX_LETRAS) break;
    out.push(f);
  }
  const t = out.join(" ").trim();
  return primeiroNome ? semNomeRepetido(t, primeiroNome, primeiroNome) : t;
}
