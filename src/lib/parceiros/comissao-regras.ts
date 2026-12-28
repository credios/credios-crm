// Regra de comissão do parceiro. Fonte única: o contrato, o portal, a conversa
// da Heloísa e o CRM calculam por aqui. Módulo puro.
//
// Tabela definida pelo owner em 28/12/2026. Vale para contrato novo; quem já
// assinou segue com o percentual do contrato (cláusula "valem os percentuais do
// contrato em vigor na data da indicação").

import {
  PRODUTOS_CONTRATO,
  type ProdutoContrato,
} from "@/lib/portal-parceiro/contrato/modelo";
import { calcularComissao } from "@/lib/validators/comissao";

export type FaixaComissao = {
  /** Até este valor, inclusive. null = sem teto (só a última faixa). */
  ateCentavos: number | null;
  bps: number;
};

export type RegraComissao =
  | { tipo: "fixa"; bps: number }
  /** O percentual da faixa vale para a operação INTEIRA, não só para o excedente. */
  | { tipo: "faixas"; faixas: FaixaComissao[] };

export type RegrasPorProduto = Partial<Record<ProdutoContrato, RegraComissao>>;

/** R$ 1.000.000,00 */
export const LIMITE_FAIXA_CGI_CENTAVOS = 100_000_000;

export const TABELA_VIGENTE: Record<ProdutoContrato, RegraComissao> = {
  CGI: {
    tipo: "faixas",
    faixas: [
      { ateCentavos: LIMITE_FAIXA_CGI_CENTAVOS, bps: 150 },
      { ateCentavos: null, bps: 200 },
    ],
  },
  CONDOMINIO: { tipo: "fixa", bps: 350 },
};

/** Percentual combinado com o parceiro (cadastro) ou, sem ele, a tabela vigente. */
export function regraDoParceiro(
  produto: ProdutoContrato,
  bpsDoCadastro: number | null | undefined,
): RegraComissao {
  return bpsDoCadastro == null ? TABELA_VIGENTE[produto] : { tipo: "fixa", bps: bpsDoCadastro };
}

const bpsValido = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10_000;

/** Lê uma regra gravada. null = ilegível: quem chama avisa, nunca supõe um padrão. */
export function lerRegra(v: unknown): RegraComissao | null {
  if (!v || typeof v !== "object") return null;
  const r = v as { tipo?: unknown; bps?: unknown; faixas?: unknown };
  if (r.tipo === "fixa") return bpsValido(r.bps) ? { tipo: "fixa", bps: r.bps } : null;
  if (r.tipo !== "faixas" || !Array.isArray(r.faixas) || r.faixas.length === 0) return null;
  const faixas: FaixaComissao[] = [];
  let anterior = 0;
  for (const [i, item] of r.faixas.entries()) {
    const f = item as { ateCentavos?: unknown; bps?: unknown } | null;
    const ultima = i === r.faixas.length - 1;
    if (!f || !bpsValido(f.bps)) return null;
    if (ultima) {
      if (f.ateCentavos !== null) return null;
      faixas.push({ ateCentavos: null, bps: f.bps });
    } else {
      if (!Number.isSafeInteger(f.ateCentavos) || (f.ateCentavos as number) <= anterior) return null;
      anterior = f.ateCentavos as number;
      faixas.push({ ateCentavos: anterior, bps: f.bps });
    }
  }
  return { tipo: "faixas", faixas };
}

/** Regras gravadas no contrato. null = nada gravado (contrato antigo). */
export function lerRegras(v: unknown): RegrasPorProduto | null {
  if (v == null || typeof v !== "object") return null;
  const out: RegrasPorProduto = {};
  for (const p of PRODUTOS_CONTRATO) {
    const r = lerRegra((v as Record<string, unknown>)[p]);
    if (r) out[p] = r;
  }
  return out;
}

export function bpsDaOperacao(regra: RegraComissao, baseCentavos: number): number {
  if (regra.tipo === "fixa") return regra.bps;
  const f = regra.faixas.find((x) => x.ateCentavos === null || baseCentavos <= x.ateCentavos);
  return f!.bps;
}

/** Comissão de uma operação. A base é o valor líquido definido no contrato. */
export function comissaoDaOperacao(
  regra: RegraComissao,
  baseCentavos: number,
): { bps: number; valorCentavos: number } {
  const bps = bpsDaOperacao(regra, baseCentavos);
  return { bps, valorCentavos: calcularComissao(baseCentavos, bps) };
}

/** 150 → "1,5%" · 200 → "2%" */
export function pctDaComissao(bps: number): string {
  return `${(bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

function reaisCurto(centavos: number): string {
  const reais = centavos / 100;
  if (reais >= 1_000_000 && reais % 100_000 === 0) {
    const mi = reais / 1_000_000;
    return `R$ ${mi.toLocaleString("pt-BR")} ${mi >= 2 ? "milhões" : "milhão"}`;
  }
  return `R$ ${reais.toLocaleString("pt-BR")}`;
}

/** "3,5%" · "1,5% até R$ 1 milhão e 2% acima disso" */
export function descreverRegra(regra: RegraComissao): string {
  if (regra.tipo === "fixa") return pctDaComissao(regra.bps);
  return regra.faixas
    .map((f) =>
      f.ateCentavos === null
        ? `${pctDaComissao(f.bps)} acima disso`
        : `${pctDaComissao(f.bps)} até ${reaisCurto(f.ateCentavos)}`,
    )
    .join(" e ");
}
