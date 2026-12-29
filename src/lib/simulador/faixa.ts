// ═══════════════════════════════════════════════════════════
// Proposta em FAIXA — motor de cálculo puro.
//
// Em vez de uma taxa única, a proposta apresenta um RANGE de taxas
// (min–max, definido pelo admin em /configuracoes/simulacao) e mostra,
// pra cada prazo, a faixa da 1ª PARCELA resultante, já com a estimativa
// dos seguros obrigatórios:
//   parcela do mês = amortização + juros + MIP (% do saldo devedor)
//                    + DFI (% do valor do imóvel)
// O MIP cai junto com o saldo, então a 1ª parcela é a maior — antes do
// IPCA, que a conta não projeta. O CET é a TIR do fluxo do cliente: recebe
// o líquido, paga as parcelas com seguros sobre o total financiado: líquido +
// IOF + avaliação e cartório (estimados em % do crédito, como no site).
//
// Conferência sem avaliação e cartório (R$ 300.000, imóvel de R$ 900.000, 240
// meses, Price, MIP 0,02% e DFI 0,01% ao mês):
//   1,09% a.m. → 3.651,21 sem seguros; 1ª 3.803,24, última 3.741,94;
//                CET 1,19% a.m.; renda mínima (30%) 12.677
//   1,59% a.m. → 5.045,70; 1ª 5.197,72, última 5.136,69; CET 1,70% a.m.
// Com seguros 0 e 0 o resultado é o da proposta de referência do mercado
// usada até 12/2026 (tests/proposta-faixa.test.ts).
// ═══════════════════════════════════════════════════════════

import { todayYmdBrt } from "@/lib/datetime/brt";

import type { Indexacao, SegurosConfig, SimulacaoFaixaConfig } from "./faixa-config";
import { calculateIRR, calculatePricePMT } from "./financial";
import { IOF_RATE } from "./simple-simulator";

export type Range = { min: number; max: number };

export type FaixaPrazoRow = {
  prazo: number;
  /** PRICE: 1ª parcela min–max, já com seguros. */
  price: Range;
  /** PRICE: última parcela min–max, com seguros e sem contar o IPCA. */
  priceUltima: Range;
  /** SAC: 1ª parcela min–max, já com seguros. */
  sacPrimeira: Range;
  /** SAC: última parcela min–max, com seguros e sem contar o IPCA. */
  sacUltima: Range;
  /** CET neste prazo pela Price, com seguros (% a.m. e % a.a.). */
  cetAm: Range;
  cetAa: Range;
  destaque: boolean;
};

export type PropostaFaixaInput = {
  clientName: string;
  clientCPF: string;
  /** Reais. */
  creditAmount: number;
  /** Reais. Sem valor (0 ou nulo) a conta sai sem o seguro do imóvel. */
  propertyValue: number | null;
  indexation: Indexacao;
  tipoPessoa?: string | null;
};

export type PropostaFaixaResult = {
  simulationId: string;
  generatedAt: string; // ISO date
  validUntil: string; // ISO date

  clientName: string;
  clientCPF: string;
  tipoPessoa: string;
  indexation: Indexacao;
  modalidadeLabel: string;

  creditAmount: number;
  /** 0 quando não informado. */
  propertyValue: number;
  ltv: number;
  iof: number;
  /** Avaliação e cartório. Ausentes em simulação de parceiro anterior a 29/12/2026. */
  despesas?: number;
  despesasPct?: number;
  totalTomado: number;
  /** Seguros na 1ª parcela (não dependem da taxa nem do prazo). */
  seguros: { mip: number; dfi: number; total: number };

  taxaAm: Range; // % a.m.
  taxaAa: Range; // % a.a. equivalente
  cetAm: Range; // % a.m. (TIR, prazo destaque PRICE)
  cetAa: Range; // % a.a.

  prazoMaximo: number;
  prazoDestaque: number;
  comprometimentoRendaPct: number;
  /** 1ª parcela mínima do prazo destaque (PRICE) / comprometimento. */
  rendaMinimaSugerida: number;
  /** Faixa da 1ª parcela do prazo destaque (PRICE) — o destaque da página. */
  parcelaDestaque: Range;

  linhas: FaixaPrazoRow[];
};

function anualiza(taxaAmPct: number): number {
  return (Math.pow(1 + taxaAmPct / 100, 12) - 1) * 100;
}

const anualizaFaixa = (r: Range): Range => ({ min: anualiza(r.min), max: anualiza(r.max) });

/**
 * Parcelas mês a mês com os seguros: o que o cliente paga, sem projetar o
 * IPCA. O MIP incide sobre o saldo devedor no início de cada mês; o DFI,
 * sobre o valor do imóvel. Com seguros zerados a Price é constante.
 */
export function parcelasComSeguros(p: {
  sistema: "price" | "sac";
  principal: number;
  taxaAmPct: number;
  prazo: number;
  valorImovel: number;
  seguros: SegurosConfig;
}): number[] {
  const r = p.taxaAmPct / 100;
  const mip = p.seguros.mipPctMes / 100;
  const dfi = p.valorImovel * (p.seguros.dfiPctMes / 100);
  const pmt = calculatePricePMT(p.principal, p.taxaAmPct, p.prazo);
  const amortizacaoSac = p.principal / p.prazo;
  const parcelas: number[] = [];
  let saldo = p.principal;
  for (let mes = 0; mes < p.prazo; mes++) {
    const juros = saldo * r;
    const base = p.sistema === "price" ? pmt : amortizacaoSac + juros;
    parcelas.push(base + saldo * mip + dfi);
    saldo -= base - juros;
  }
  return parcelas;
}

/** CET (% a.m.): TIR de quem recebe o líquido e paga as parcelas. */
function cetAm(creditAmount: number, parcelas: number[], taxaAmPct: number): number {
  try {
    const irr = calculateIRR([-creditAmount, ...parcelas], taxaAmPct / 100);
    if (irr > 0 && irr < 50) return irr;
  } catch {
    /* fallback abaixo */
  }
  return taxaAmPct;
}

function somaDias(ymd: string, dias: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function buildProposta(
  input: PropostaFaixaInput,
  config: SimulacaoFaixaConfig,
  opts: { simulationId: string; generatedAt?: Date },
): PropostaFaixaResult {
  // Data de Brasília: o servidor roda em UTC e à noite já marcaria o dia seguinte.
  const geradaEm = todayYmdBrt(opts.generatedAt);

  const faixa = input.indexation === "pos" ? config.pos : config.pre;
  const taxaAm: Range = { min: faixa.taxaMinAm, max: faixa.taxaMaxAm };

  const valorImovel = input.propertyValue && input.propertyValue > 0 ? input.propertyValue : 0;
  const iof = input.creditAmount * IOF_RATE;
  const despesas = input.creditAmount * (config.despesasPct / 100);
  const totalTomado = input.creditAmount + iof + despesas;
  const ltv = valorImovel > 0 ? (input.creditAmount / valorImovel) * 100 : 0;

  const mip = totalTomado * (config.seguros.mipPctMes / 100);
  const dfi = valorImovel * (config.seguros.dfiPctMes / 100);

  const linhas: FaixaPrazoRow[] = config.prazos.map((prazo) => {
    const calcula = (sistema: "price" | "sac", taxaAmPct: number) =>
      parcelasComSeguros({
        sistema,
        principal: totalTomado,
        taxaAmPct,
        prazo,
        valorImovel,
        seguros: config.seguros,
      });
    const price = { min: calcula("price", taxaAm.min), max: calcula("price", taxaAm.max) };
    const sac = { min: calcula("sac", taxaAm.min), max: calcula("sac", taxaAm.max) };
    const primeira = (f: { min: number[]; max: number[] }): Range => ({ min: f.min[0]!, max: f.max[0]! });
    const ultima = (f: { min: number[]; max: number[] }): Range => ({
      min: f.min[prazo - 1]!,
      max: f.max[prazo - 1]!,
    });
    const cet: Range = {
      min: cetAm(input.creditAmount, price.min, taxaAm.min),
      max: cetAm(input.creditAmount, price.max, taxaAm.max),
    };
    return {
      prazo,
      price: primeira(price),
      priceUltima: ultima(price),
      sacPrimeira: primeira(sac),
      sacUltima: ultima(sac),
      cetAm: cet,
      cetAa: anualizaFaixa(cet),
      destaque: prazo === config.prazoDestaque,
    };
  });

  const destaque = linhas.find((l) => l.destaque) ?? linhas[linhas.length - 1]!;

  return {
    simulationId: opts.simulationId,
    generatedAt: geradaEm,
    validUntil: somaDias(geradaEm, config.validadeDias),

    clientName: input.clientName,
    clientCPF: input.clientCPF,
    tipoPessoa: input.tipoPessoa || "Pessoa Física",
    indexation: input.indexation,
    modalidadeLabel: input.indexation === "pos" ? "Pós-fixada (IPCA + taxa)" : "Pré-fixada",

    creditAmount: input.creditAmount,
    propertyValue: valorImovel,
    ltv,
    iof,
    despesas,
    despesasPct: config.despesasPct,
    totalTomado,
    seguros: { mip, dfi, total: mip + dfi },

    taxaAm,
    taxaAa: anualizaFaixa(taxaAm),
    cetAm: destaque.cetAm,
    cetAa: destaque.cetAa,

    prazoMaximo: config.prazos[config.prazos.length - 1]!,
    prazoDestaque: destaque.prazo,
    comprometimentoRendaPct: config.comprometimentoRendaPct,
    rendaMinimaSugerida: destaque.price.min / (config.comprometimentoRendaPct / 100),
    parcelaDestaque: destaque.price,

    linhas,
  };
}
