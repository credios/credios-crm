import { formatBrlFromCents, formatBrlInteiro, formatBrlShort } from "@/lib/formatters/currency";
import { cn } from "@/lib/utils";

/**
 * Valor em reais (plano de design, 4.7). Algarismos tabulares e sem quebra.
 *
 * - `curto` (padrão): "R$ 500 mil", "R$ 1,2 mi" — listas, kanban, estatísticas;
 * - `inteiro`: "R$ 500.000" — ficha, formulário, diálogo (sem centavos quando são zero);
 * - `exato`: "R$ 1.234,56" — comissão e parcela.
 *
 * O valor curto leva o inteiro na dica (`title`), para não perder precisão.
 */
export function Money({
  centavos,
  variant = "curto",
  className,
}: {
  centavos: number | null | undefined;
  variant?: "curto" | "inteiro" | "exato";
  className?: string;
}) {
  if (centavos == null) return <span className={cn("text-fg-faint-2", className)}>—</span>;
  const texto =
    variant === "curto"
      ? formatBrlShort(centavos)
      : variant === "inteiro"
        ? formatBrlInteiro(centavos)
        : formatBrlFromCents(centavos);
  return (
    <span
      className={cn("whitespace-nowrap tabular-nums", className)}
      title={variant === "curto" ? formatBrlInteiro(centavos) : undefined}
    >
      {texto}
    </span>
  );
}
