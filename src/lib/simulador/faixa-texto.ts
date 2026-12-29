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

type Seguros = { mip: number; dfi: number };
type NaConta = { seguros: Seguros; despesasPct?: number };

const lista = (itens: string[]) =>
  itens.length < 2 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;

/** O que entrou na conta e o que ficou fora: o admin pode zerar cada seguro. */
function segurosNaConta(s: Seguros): "todos" | "vida" | "imovel" | "nenhum" {
  if (s.mip > 0 && s.dfi > 0) return "todos";
  return s.mip > 0 ? "vida" : s.dfi > 0 ? "imovel" : "nenhum";
}

/** "2% do crédito para avaliação do imóvel e cartório"; null quando ficou fora da conta. */
export function despesasNaConta(sim: { despesasPct?: number }): string | null {
  if (!sim.despesasPct) return null;
  const quanto = sim.despesasPct.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  return `${quanto}% do crédito para avaliação do imóvel e cartório`;
}

/** "juros, IOF e a estimativa dos seguros obrigatórios" (só o que entrou na conta). */
export function oQueAParcelaInclui(sim: NaConta): string {
  const seguro = {
    todos: "a estimativa dos seguros obrigatórios",
    vida: "a estimativa do seguro de morte e invalidez",
    imovel: "a estimativa do seguro do imóvel",
    nenhum: null,
  }[segurosNaConta(sim.seguros)];
  return lista(["juros", "IOF", seguro, despesasNaConta(sim)].filter((x): x is string => !!x));
}

/** Seguro que ficou fora da conta, para listar entre os custos à parte. */
function segurosAParte(sim: NaConta): string | null {
  return {
    todos: null,
    vida: "seguro do imóvel",
    imovel: "seguro de morte e invalidez",
    nenhum: "seguros obrigatórios",
  }[segurosNaConta(sim.seguros)];
}

/**
 * "Não estão nesta conta: ..."; null quando nada ficou fora. Não é "pago à parte":
 * a avaliação o banco paga e inclui no contrato (owner, 29/12/2026).
 */
export function foraDaConta(sim: NaConta, outros: string[] = []): string | null {
  const fora = [
    segurosAParte(sim),
    ...(despesasNaConta(sim) ? [] : ["avaliação do imóvel", "cartório"]),
    ...outros,
  ].filter((x): x is string => !!x);
  return fora.length ? `${fora.length > 1 ? "Não estão" : "Não está"} nesta conta: ${lista(fora)}.` : null;
}

/** As frases que fecham a conta no PDF: avaliação e cartório somados e o que ficou fora. */
export function notaDaConta(sim: NaConta, outros: string[] = []): string {
  const somadas = despesasNaConta(sim);
  return [somadas && `A conta já inclui ${somadas}.`, foraDaConta(sim, outros)].filter(Boolean).join(" ");
}

/** Rótulo da parcela: só diz "já com seguros" quando os dois entraram na conta. */
export function rotuloParcela(sim: { seguros: Seguros }): string {
  return {
    todos: "1ª parcela estimada, já com seguros",
    vida: "1ª parcela estimada, já com o seguro de vida",
    imovel: "1ª parcela estimada, já com o seguro do imóvel",
    nenhum: "1ª parcela estimada",
  }[segurosNaConta(sim.seguros)];
}

/** O que o CET soma, em poucas palavras, para ficar ao lado do número. */
export function oQueOCetInclui(sim: NaConta): string {
  const seguro = { todos: "seguros", vida: "seguro", imovel: "seguro", nenhum: null }[segurosNaConta(sim.seguros)];
  return lista(["juros", "IOF", seguro, sim.despesasPct ? "despesas" : null].filter((x): x is string => !!x));
}
