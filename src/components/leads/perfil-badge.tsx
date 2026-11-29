import { cn } from "@/lib/utils";

/** Selo do Perfil A (A1/A2). Não renderiza nada para os demais. */
export function PerfilBadge({
  perfil,
  validado,
  className,
}: {
  perfil: string | null | undefined;
  validado?: boolean;
  className?: string;
}) {
  if (perfil !== "A1" && perfil !== "A2") return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] font-semibold leading-none",
        perfil === "A1"
          ? "bg-amber-500 text-white"
          : "border border-amber-500/60 text-amber-700 dark:text-amber-400",
        className,
      )}
      title={
        perfil === "A1"
          ? "Perfil A1: imóvel ≥ R$ 2 mi, ou ≥ R$ 1 mi com pedido ≥ R$ 500 mil"
          : "Perfil A2: imóvel ≥ R$ 1 mi"
      }
    >
      {perfil}
      {validado ? " ✓" : ""}
    </span>
  );
}
