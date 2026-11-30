import { cn } from "@/lib/utils";

/**
 * Barra fina com o percentual ao lado, para célula de tabela. Uma cor só
 * (azul): a barra mede, não julga — quem passa de 50% ou fica abaixo de 25%
 * não muda de cor.
 */
export function BarraPercentual({
  pct,
  largura = "5rem",
  className,
}: {
  /** 0 a 100. */
  pct: number;
  largura?: string;
  className?: string;
}) {
  const valor = Math.min(100, Math.max(0, Math.round(pct)));
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <span
        className="h-1.5 shrink-0 overflow-hidden rounded-full bg-muted"
        style={{ width: largura }}
        role="progressbar"
        aria-valuenow={valor}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className="block h-full rounded-full bg-brand" style={{ width: `${valor}%` }} />
      </span>
      <span className="w-9 text-right text-sm tabular-nums">{valor}%</span>
    </span>
  );
}
