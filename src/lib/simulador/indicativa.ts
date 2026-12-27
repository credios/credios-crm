// Regras puras da SIMULAÇÃO INDICATIVA que a Heloísa envia pelo WhatsApp
// (decisão do owner, 26/11/2026: vai pra todo cliente que responde). Sem
// banco nem rede — testado em tests/simulacao-indicativa.test.ts.

import { suspeitosPendentes, type ValoresSuspeitos } from "@/lib/leads/valores-suspeitos";

import type { PropostaFaixaResult } from "./faixa";
import { taxaAPartirDe } from "./faixa-config";
import {
  entreReais,
  faixaPct,
  faixaReais,
  faixaTaxa,
  linhaDestaque,
  maisIpca,
  reais,
  rotuloParcela,
} from "./faixa-texto";
import { LTV_MAX } from "./validator";

export type LeadSimulavel = {
  valorCreditoCentavos: number | null;
  valorImovelCentavos: number | null;
  /** Flag do webhook pra valores fora do comum (imóvel > R$ 30M etc.). */
  valoresSuspeitos?: unknown;
  /** Preenchido quando o cliente ou a equipe corrige (ou a equipe confirma). */
  valoresRevisadoEm?: Date | null;
};

/**
 * Dá pra montar uma simulação que faça sentido? Precisa dos dois valores e
 * do LTV dentro da política — a mesma trava do botão do consultor (acima de
 * 60% o CRM não gera proposta). Valores marcados como suspeitos não geram
 * enquanto ninguém corrige ou confirma: um PDF com imóvel de R$ 20 milhões só
 * confunde. Resolvido o alerta, a simulação volta (owner, 26/12/2026).
 */
export function elegivelSimulacaoIndicativa(l: LeadSimulavel): boolean {
  const credito = l.valorCreditoCentavos ?? 0;
  const imovel = l.valorImovelCentavos ?? 0;
  if (credito <= 0 || imovel <= 0) return false;
  if (l.valoresSuspeitos && !l.valoresRevisadoEm) return false;
  return credito / imovel <= LTV_MAX;
}

/**
 * A simulação só está parada porque o imóvel ou o crédito parece digitado
 * errado? No roteiro a Heloísa confirma esses dois valores com o cliente: se
 * ele corrigir, o PDF sai ali mesmo. Renda e saldo ela não confirma nessa hora.
 */
export function simulacaoEsperaCorrecao(
  l: LeadSimulavel & { rendaMensalCentavos: number | null; saldoDevedorCentavos: number | null },
): boolean {
  if (!l.valoresSuspeitos || l.valoresRevisadoEm) return false;
  if ((l.valorCreditoCentavos ?? 0) <= 0 || (l.valorImovelCentavos ?? 0) <= 0) return false;
  const campos = suspeitosPendentes(l.valoresSuspeitos as ValoresSuspeitos, l)?.campos;
  return !!campos && !campos.renda && !campos.saldo;
}

/**
 * Legenda do PDF no WhatsApp: o que o cliente lê junto do arquivo. No máximo
 * duas frases, sempre dizendo que os valores são indicativos. Com
 * `comPergunta` (logo depois da confirmação dos valores) termina perguntando
 * se faz sentido: é o passo 3 do atendimento. `atualizada` = reenvio com
 * outro valor.
 */
export function legendaSimulacao(
  primeiroNome: string,
  opts: { comPergunta?: boolean; atualizada?: boolean } = {},
): string {
  const oQueE = opts.atualizada
    ? "atualizei a sua simulação com o novo valor"
    : "preparei uma simulação do seu crédito com garantia de imóvel";
  const abertura = primeiroNome
    ? `${primeiroNome}, ${oQueE}`
    : `${oQueE[0]!.toUpperCase()}${oQueE.slice(1)}`;
  return opts.comPergunta
    ? `${abertura}. Os valores são indicativos, para você ter uma noção das parcelas e dos prazos: faz sentido para você?`
    : `${abertura}. Os valores são indicativos, para você ter uma noção das parcelas e dos prazos, e podem mudar depois da análise de crédito.`;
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

/**
 * Resumo gravado na timeline junto da legenda. É também o que a Heloísa lê
 * no histórico: por isso traz os MESMOS números do PDF, prazo a prazo, para
 * ela responder "e em 120 meses?" sem inventar. O PDF mostra as duas pontas em
 * colunas ("na menor taxa" e "na maior taxa"); aqui viram "de X a Y".
 */
export function resumoSimulacao(sim: PropostaFaixaResult, nomeArquivo: string): string {
  const idx = maisIpca(sim.indexation);
  const d = linhaDestaque(sim);
  const imovel = sim.propertyValue > 0 ? ` com imóvel de ${reais(sim.propertyValue)}` : "";
  const partes = [
    `simulação ${sim.simulationId} de ${reais(sim.creditAmount)}${imovel}`,
    `taxa ${taxaAPartirDe(sim.taxaAm.min, sim.indexation)} (faixa de ${faixaTaxa(sim.taxaAm)} a.m.${idx})`,
    `${rotuloParcela(sim)}, pela Price: ${sim.linhas
      .map((l) => `${faixaReais(l.price)} em ${l.prazo} meses`)
      .join(", ")}`,
    `CET estimado em ${d.prazo} meses: ${faixaPct(d.cetAm)} a.m.${idx} (${faixaPct(d.cetAa)} a.a.)`,
    `CET ao mês${idx} nos outros prazos, só se ele perguntar: ${sim.linhas
      .filter((l) => l.prazo !== d.prazo)
      .map((l) => `${faixaPct(l.cetAm)} em ${l.prazo} meses`)
      .join(", ")}`,
    `fora do PDF, só se o cliente perguntar: pela SAC a parcela diminui com o tempo, e a 1ª fica ${sim.linhas
      .map((l) => `${faixaReais(l.sacPrimeira)} em ${l.prazo} meses`)
      .join(", ")}`,
  ];
  return `[PDF anexado: ${nomeArquivo} — ${partes.join("; ")}]`;
}
