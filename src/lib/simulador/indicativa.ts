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

/** Legenda do PDF no WhatsApp — o que o cliente lê junto do arquivo. */
export function legendaSimulacao(primeiroNome: string): string {
  return [
    `📄 ${primeiroNome ? `${primeiroNome}, preparei` : "Preparei"} uma *simulação indicativa* do seu crédito com garantia de imóvel, com a faixa de parcelas para cada prazo.`,
    "Ela serve para você ter noção dos prazos e das parcelas — os valores reais dependem da análise de crédito.",
  ].join("\n\n");
}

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
