import { pctDelta } from "./comparativos";

/**
 * Variação de um número em relação ao período anterior, no formato do `Stat`
 * (plano de design, 5.6): seta e cor no texto, sem pílula.
 *
 *   variacaoStat(12.4)                    → { texto: "▲ 12,4%", tone: "success" }
 *   variacaoStat(-3)                      → { texto: "▼ 3,0%", tone: "danger" }
 *   variacaoStat(-3, { menorEMelhor: true, sufixo: " dias", casas: 0 })
 *                                         → { texto: "▼ 3 dias", tone: "success" }
 */

export type VariacaoStat = {
  texto: string;
  tone: "success" | "danger" | "neutral";
};

export function variacaoStat(
  valor: number | null | undefined,
  opts: {
    /** Texto depois do número ("%", " pts", " dias"). Padrão: "%". */
    sufixo?: string;
    /** Casas decimais. Padrão: 1. */
    casas?: number;
    /** Ciclo de venda, tempo de resposta: cair é melhorar. */
    menorEMelhor?: boolean;
  } = {},
): VariacaoStat | undefined {
  if (valor == null || !Number.isFinite(valor)) return undefined;
  const { sufixo = "%", casas = 1, menorEMelhor = false } = opts;

  const absoluto = Math.abs(valor);
  // Arredonda antes de decidir: "0,0%" não é alta nem queda.
  const arredondado = Number(absoluto.toFixed(casas));
  const numero = arredondado.toLocaleString("pt-BR", {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });

  if (arredondado === 0) return { texto: `${numero}${sufixo}`, tone: "neutral" };

  const subiu = valor > 0;
  const bom = menorEMelhor ? !subiu : subiu;
  return {
    texto: `${subiu ? "▲" : "▼"} ${numero}${sufixo}`,
    tone: bom ? "success" : "danger",
  };
}

/** Menos de 2% de variação conta como estável: não ganha seta nem cor. */
export const LIMITE_ESTAVEL = 2;

/**
 * Célula "Variação" do comparativo de períodos. Sem base para comparar — o
 * período anterior mal tinha leads (`isComparisonReliable`) ou a métrica era
 * zero — mostra "—": 2 leads contra 876 virava "▲ 43.700,0%".
 */
export function variacaoDoComparativo(
  atual: number,
  anterior: number,
  opts: { comparavel: boolean; menorEMelhor?: boolean },
): VariacaoStat {
  const delta = opts.comparavel ? pctDelta(atual, anterior) : null;
  if (delta == null) return { texto: "—", tone: "neutral" };
  if (Math.abs(delta) < LIMITE_ESTAVEL) return { texto: "estável", tone: "neutral" };
  return (
    variacaoStat(delta, { menorEMelhor: opts.menorEMelhor }) ?? { texto: "—", tone: "neutral" }
  );
}
