import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Grupo de números (plano de design, 5.6): UM contêiner com as estatísticas
 * separadas por fio vertical. Substitui os 8 desenhos de "cartão de número".
 *
 *   <StatGroup>
 *     <Stat label="Leads novos" value="38" hint="entradas no período" />
 *     <Stat label="SLA pendente" value="2" tone="danger" href="/leads?sla=atrasado" />
 *   </StatGroup>
 */
export function StatGroup({
  children,
  size = "default",
  className,
}: {
  children: ReactNode;
  size?: "default" | "sm";
  className?: string;
}) {
  return (
    <div
      data-size={size}
      className={cn(
        "group/stats grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-card lg:auto-cols-fr lg:grid-flow-col",
        "[&>*]:border-line-subtle [&>*:not(:nth-child(2n+1))]:border-l lg:[&>*:not(:first-child)]:border-l [&>*:nth-child(n+3)]:border-t lg:[&>*:nth-child(n+3)]:border-t-0",
        className
      )}
    >
      {children}
    </div>
  );
}

type StatProps = {
  /** Texto, ou um elemento quando o rótulo leva uma dica (`<Dica>`). */
  label: ReactNode;
  value: ReactNode;
  /** Linha de apoio: "entradas no período", "R$ 0 liberado". */
  hint?: ReactNode;
  /** Variação: "▼ 17,4%". Cor pelo sinal em `delta.tone`. */
  delta?: { texto: string; tone: "success" | "danger" | "neutral" };
  /** Atenção: só um ponto de 6 px antes do rótulo e o valor na cor. O contêiner não muda. */
  tone?: "danger" | "warning";
  /** A estatística inteira vira link. */
  href?: string;
  className?: string;
};

const TOM_TEXTO = {
  danger: "text-danger-fg",
  warning: "text-warning-fg",
} as const;

const TOM_PONTO = {
  danger: "bg-danger",
  warning: "bg-warning",
} as const;

export function Stat({ label, value, hint, delta, tone, href, className }: StatProps) {
  const conteudo = (
    <div
      className={cn(
        "flex flex-col gap-0.5 px-4 py-3 group-data-[size=sm]/stats:px-4 group-data-[size=sm]/stats:py-2",
        className
      )}
    >
      <span className="flex items-center gap-1.5 text-xs text-fg-secondary">
        {tone && (
          <span aria-hidden className={cn("size-1.5 rounded-full", TOM_PONTO[tone])} />
        )}
        {label}
      </span>
      <span
        className={cn(
          "text-2xl leading-8 font-semibold tracking-tight tabular-nums text-fg-primary group-data-[size=sm]/stats:text-base group-data-[size=sm]/stats:leading-6",
          tone && TOM_TEXTO[tone]
        )}
      >
        {value}
      </span>
      {(hint || delta) && (
        <span className="flex items-center gap-1.5 text-xs text-fg-tertiary group-data-[size=sm]/stats:hidden">
          {delta && (
            <span
              className={cn(
                "shrink-0 font-medium whitespace-nowrap tabular-nums",
                delta.tone === "success" && "text-success-fg",
                delta.tone === "danger" && "text-danger-fg"
              )}
            >
              {delta.texto}
            </span>
          )}
          {hint}
        </span>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block transition-colors hover:bg-hover">
        {conteudo}
      </Link>
    );
  }
  return conteudo;
}
