// Conferência dos textos da Heloísa para parceiros. Todo texto que sai é do
// código, então ela roda aqui, nos testes, e não na conversa: nenhum texto fixo
// pode citar percentual fora da tabela, prometer aprovação, dizer que é pessoa
// ou falar de banco no crédito para condomínio.

import { pctDaComissao, TABELA_VIGENTE } from "@/lib/parceiros/comissao-regras";
import { TIPOS_IMOVEL_PARCEIRO } from "@/lib/portal-parceiro/prequal";
import { semAcento } from "@/lib/whatsapp/parceiros/intencao";

/** "1,5%", "2%", "3,5%": os únicos percentuais de comissão que existem. */
export const PERCENTUAIS_DA_TABELA: readonly string[] = Object.values(TABELA_VIGENTE)
  .flatMap((r) => (r.tipo === "fixa" ? [r.bps] : r.faixas.map((f) => f.bps)))
  .map(pctDaComissao);

/** Quanto do imóvel vira crédito, por tipo. */
const PERCENTUAIS_DO_IMOVEL = TIPOS_IMOVEL_PARCEIRO.filter((t) => t.ltv > 0).map((t) => `${Math.round(t.ltv * 100)}%`);

/**
 * Crédito para condomínio é da própria Credios. "Fundo de reserva" é do
 * condomínio e pode; "extrato bancário" é documento e pode.
 */
const RE_CONDOMINIO =
  /\b(bancos?|(?<!extratos? )bancari[oa]s?|financeiras?|financiador(a|es|as)?|investidor(a|es|as)?|securitizadoras?|fundos?(?! de reserva)|instituic(ao|oes)|cooperativas?|melhor(es)? (propostas?|ofertas?|condic(ao|oes)|opc(ao|oes))|intermedia(mos|r))\b/;

const REGRAS: Record<string, RegExp> = {
  travessao: /[—–]/,
  fundo: /\b(fidcs?|musashi)\b/,
  // "Garantia de imóvel" é o nome do produto: só o resto conta.
  promessa:
    /\b(garantimos|garanto|garantid[oa]s?|garantia de aprovac\w+|asseguro|sem risco|cem por cento|aprovac(ao|oes) (cert[ao]s?|imediatas?|facil|rapida|na hora)|(vai ser|sera|sai|e) aprovad[oa]s?|aprovamos|nunca reprovamos|com certeza|(menor(es)?|melhor(es)?) (taxas?|juros)|(taxas?|juros) (de|a partir de|entre) \d)/,
  pessoa:
    /(?<!nao )\bsou (uma? )?(pessoa|human[oa]|mulher|atendente|consultora?|funcionari[oa]|especialista)\b|\bnao sou (uma? |nenhuma? )?(robo|bot|ia|inteligencia artificial|maquina|assistente virtual)\b/,
  isencao: /\bisen(to|ta|cao)\b/,
  cargo: /\b(fundador|ceo|socio)\b/,
};

export function violacoes(texto: string, o: { condominio?: boolean } = {}): string[] {
  const t = semAcento(texto);
  const v = Object.entries(REGRAS).filter(([, re]) => re.test(t)).map(([nome]) => nome);
  // Com os dois produtos na mesma mensagem, a regra vale por parágrafo.
  const trechos = texto.split(/\n+/).map(semAcento);
  if (trechos.some((x) => (o.condominio || /\b(condomini|sindic|assembleia)/.test(x)) && RE_CONDOMINIO.test(x))) v.push("condominio");
  const citados = (texto.match(/\d+(?:[.,]\d+)?\s*(?:%|por cento)/gi) ?? []).map((p) => p.replace(/\s*(?:%|por cento)/i, "%").replace(".", ","));
  if (citados.some((p) => ![...PERCENTUAIS_DA_TABELA, ...PERCENTUAIS_DO_IMOVEL].includes(p))) v.push("percentual");
  return v;
}
