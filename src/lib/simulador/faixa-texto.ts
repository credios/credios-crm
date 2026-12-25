// Como os números da simulação de CGI aparecem para o cliente. Módulo puro:
// o PDF da Heloísa, a proposta do consultor, o diálogo e o histórico da
// conversa usam estas funções, então o cliente nunca vê dois arredondamentos
// do mesmo número.

import type { PropostaFaixaResult, Range } from "./faixa";
import { type Indexacao, pctTaxa } from "./faixa-config";

/** "R$ 3.803": sem centavos, porque é estimativa. */
export const reais = (v: number) =>
  `R$ ${Math.round(v).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;

/** "R$ 3.803 a R$ 5.198" (um valor só quando as pontas são iguais). */
export function faixaReais(r: Range): string {
  const a = reais(r.min);
  const b = reais(r.max);
  return a === b ? a : `${a} a ${b}`;
}

/** "entre R$ 4.825 e R$ 6.376", para usar no meio de uma frase. */
export function entreReais(r: Range): string {
  const a = reais(r.min);
  const b = reais(r.max);
  return a === b ? `em ${a}` : `entre ${a} e ${b}`;
}

/** "15,3%" */
export const pct = (v: number, dec = 2) =>
  `${v.toLocaleString("pt-BR", { minimumFractionDigits: dec, maximumFractionDigits: dec })}%`;

/** "1,19% a 1,70%" */
export function faixaPct(r: Range, dec = 2): string {
  const a = pct(r.min, dec);
  const b = pct(r.max, dec);
  return a === b ? a : `${a} a ${b}`;
}

/** "1,09% a 1,59%", com todas as casas que o admin configurou. */
export function faixaTaxa(r: Range): string {
  const a = pctTaxa(r.min);
  const b = pctTaxa(r.max);
  return a === b ? a : `${a} a ${b}`;
}

export const maisIpca = (indexacao: Indexacao) => (indexacao === "pos" ? " + IPCA" : "");

/** 240 → "20 anos"; prazo que não fecha em anos inteiros → null. */
export function prazoEmAnos(meses: number): string | null {
  if (meses % 12 !== 0) return null;
  const anos = meses / 12;
  return anos === 1 ? "1 ano" : `${anos} anos`;
}

/** "2026-12-25" → "25/12/2026" */
export function dataBr(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? "";
}

/** A linha do prazo em destaque (sempre existe: a config garante o prazo). */
export function linhaDestaque(sim: PropostaFaixaResult) {
  return sim.linhas.find((l) => l.destaque) ?? sim.linhas[sim.linhas.length - 1]!;
}

/** "juros, IOF e a estimativa dos seguros obrigatórios" (sem seguros quando zerados). */
export function oQueAParcelaInclui(sim: Pick<PropostaFaixaResult, "seguros">): string {
  return sim.seguros.total > 0
    ? "juros, IOF e a estimativa dos seguros obrigatórios"
    : "juros e IOF";
}

/** Rótulo da parcela: só diz "já com seguros" quando eles entraram na conta. */
export function rotuloParcela(sim: Pick<PropostaFaixaResult, "seguros">): string {
  return sim.seguros.total > 0
    ? "1ª parcela estimada, já com seguros"
    : "1ª parcela estimada";
}
