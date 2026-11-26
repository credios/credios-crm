// Regras puras da SIMULAÇÃO INDICATIVA que a Heloísa envia pelo WhatsApp
// (decisão do owner, 26/11/2026: vai pra todo cliente que responde). Sem
// banco nem rede — testado em tests/simulacao-indicativa.test.ts.

import type { PropostaFaixaResult } from "./faixa";
import { LTV_MAX } from "./validator";

export type LeadSimulavel = {
  valorCreditoCentavos: number | null;
  valorImovelCentavos: number | null;
  /** Flag do webhook pra valores fora do comum (imóvel > R$ 30M etc.). */
  valoresSuspeitos?: unknown;
};

/**
 * Dá pra montar uma simulação que faça sentido? Precisa dos dois valores e
 * do LTV dentro da política — a mesma trava do botão do consultor (acima de
 * 60% o CRM não gera proposta). Valores marcados como suspeitos não geram:
 * um PDF com imóvel de R$ 20 milhões só confunde.
 */
export function elegivelSimulacaoIndicativa(l: LeadSimulavel): boolean {
  const credito = l.valorCreditoCentavos ?? 0;
  const imovel = l.valorImovelCentavos ?? 0;
  if (credito <= 0 || imovel <= 0) return false;
  if (l.valoresSuspeitos) return false;
  return credito / imovel <= LTV_MAX;
}

/**
 * Legenda do PDF no WhatsApp — o que o cliente lê junto do arquivo. Com
 * `comPergunta` (logo depois da confirmação dos valores) termina perguntando
 * se faz sentido: é o passo 3 do atendimento. `atualizada` = reenvio com
 * outro valor.
 */
export function legendaSimulacao(
  primeiroNome: string,
  opts: { comPergunta?: boolean; atualizada?: boolean } = {},
): string {
  const abertura = opts.atualizada
    ? `📄 Pronto${primeiroNome ? `, ${primeiroNome}` : ""}! Atualizei a sua *simulação indicativa* com o novo valor.`
    : `📄 ${primeiroNome ? `${primeiroNome}, preparei` : "Preparei"} uma *simulação indicativa* do seu crédito com garantia de imóvel, com a faixa de parcelas para cada prazo.`;
  return [
    abertura,
    "Ela serve para você ter noção dos prazos e das parcelas — os valores reais dependem da análise de crédito.",
    ...(opts.comPergunta ? ["Dá uma olhada: as parcelas e os prazos fazem sentido pra você?"] : []),
  ].join("\n\n");
}

/** Mudou o bastante pra valer uma simulação nova? (> 2% no crédito ou no imóvel) */
export function valoresMudaram(
  enviada: { credito: number; imovel: number },
  atual: { credito: number; imovel: number },
): boolean {
  const dif = (a: number, b: number) => (a > 0 ? Math.abs(b - a) / a : b > 0 ? 1 : 0);
  return dif(enviada.credito, atual.credito) > 0.02 || dif(enviada.imovel, atual.imovel) > 0.02;
}

/** No máximo 3 versões por lead (a primeira + 2 atualizações). */
export const MAX_SIMULACOES_POR_LEAD = 3;

const brl = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v).replace(/\s/g, " ");
const pct = (v: number) => `${v.toFixed(2).replace(".", ",")}%`;

/**
 * Resumo gravado na timeline junto da legenda. É também o que a Heloísa lê
 * no histórico: assim ela cita os MESMOS números do PDF quando o cliente
 * pergunta de parcela.
 */
export function resumoSimulacao(sim: PropostaFaixaResult, nomeArquivo: string): string {
  const idx = sim.indexation === "pos" ? " + IPCA" : "";
  const prazos = sim.linhas.map((l) => l.prazo);
  return `[PDF anexado: ${nomeArquivo} — simulação ${sim.simulationId} de ${brl(sim.creditAmount)}: parcela estimada de ${brl(sim.parcelaDestaque.min)} a ${brl(sim.parcelaDestaque.max)} em ${sim.prazoDestaque} meses (Price); taxa estimada de ${pct(sim.taxaAm.min)} a ${pct(sim.taxaAm.max)} a.m.${idx}; prazos de ${Math.min(...prazos)} a ${Math.max(...prazos)} meses]`;
}
