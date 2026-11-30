"use client";

import type { ReactNode } from "react";

type Entrada = {
  name?: string | number;
  value?: unknown;
  color?: string;
  fill?: string;
  dataKey?: unknown;
  payload?: Record<string, unknown>;
};

type Props = {
  // Injetados pelo Recharts ao clonar o elemento passado em `content`.
  active?: boolean;
  payload?: readonly Entrada[];
  label?: unknown;
  /** Título do tooltip (ex.: a data). Padrão: o `label` do eixo. */
  formatarTitulo?: (label: unknown, payload: readonly Entrada[]) => ReactNode;
  /** Valor de cada série. Padrão: o número em pt-BR. */
  formatarValor?: (valor: number, entrada: Entrada) => ReactNode;
  /** Nome de cada série. Padrão: `name` do Recharts. */
  formatarNome?: (entrada: Entrada) => ReactNode;
  /** Tira do tooltip as séries com valor zero (barras empilhadas). */
  ocultarZeros?: boolean;
  /** Acrescenta "Total" no fim (barras empilhadas). */
  mostrarTotal?: boolean;
};

const numero = new Intl.NumberFormat("pt-BR");

/**
 * Tooltip dos gráficos (plano de design, 5.20): opaco, borda, raio de 6 px,
 * sem desfoque. Título de 12 px/600 e, por série, um quadrado de cor, o nome e
 * o valor tabular à direita.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  formatarTitulo,
  formatarValor,
  formatarNome,
  ocultarZeros,
  mostrarTotal,
}: Props) {
  if (!active || !payload || payload.length === 0) return null;

  const itens = payload.filter((p) => {
    if (p.value == null) return false;
    if (ocultarZeros && Number(p.value) === 0) return false;
    return true;
  });
  if (itens.length === 0) return null;

  const titulo = formatarTitulo ? formatarTitulo(label, payload) : (label as ReactNode);
  const total = itens.reduce((s, p) => s + (Number(p.value) || 0), 0);

  return (
    <div className="min-w-40 rounded-md border border-line bg-popover px-3 py-2 text-xs text-popover-foreground shadow-elev-md">
      {titulo != null && titulo !== "" && (
        <p className="mb-1.5 font-semibold text-fg-primary">{titulo}</p>
      )}
      <ul className="space-y-1">
        {itens.map((p, i) => (
          <li key={`${String(p.name)}-${i}`} className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-[2px]"
              style={{ background: p.color ?? p.fill }}
            />
            <span className="text-fg-secondary">
              {formatarNome ? formatarNome(p) : p.name}
            </span>
            <span className="ml-auto pl-4 font-medium tabular-nums text-fg-primary">
              {formatarValor
                ? formatarValor(Number(p.value), p)
                : numero.format(Number(p.value))}
            </span>
          </li>
        ))}
      </ul>
      {mostrarTotal && itens.length > 1 && (
        <p className="mt-1.5 flex items-center justify-between border-t border-line-subtle pt-1.5">
          <span className="text-fg-secondary">Total</span>
          <span className="font-medium tabular-nums text-fg-primary">
            {formatarValor
              ? formatarValor(total, {} as Entrada)
              : numero.format(total)}
          </span>
        </p>
      )}
    </div>
  );
}
