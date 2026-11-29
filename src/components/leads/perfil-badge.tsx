import { Star } from "lucide-react";

import { cn } from "@/lib/utils";

export const PERFIL_CRITERIO: Record<"A1" | "A2", string> = {
  A1: "Imóvel de R$ 2 milhões ou mais, ou de R$ 1 milhão com pedido a partir de R$ 500 mil.",
  A2: "Imóvel de R$ 1 milhão ou mais, com pedido abaixo de R$ 500 mil.",
};

/**
 * Etiqueta de qualidade do lead (A1/A2). Não renderiza nada para os demais.
 * `compacto` tira a palavra "Perfil" onde a largura é curta (Kanban).
 */
export function PerfilBadge({
  perfil,
  compacto,
  className,
}: {
  perfil: string | null | undefined;
  compacto?: boolean;
  className?: string;
}) {
  if (perfil !== "A1" && perfil !== "A2") return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-bold leading-none",
        perfil === "A1"
          ? "border-amber-500 bg-amber-400 text-amber-950"
          : "border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
        className,
      )}
      title={`Perfil ${perfil}: ${PERFIL_CRITERIO[perfil]}`}
    >
      <Star className={cn("size-3", perfil === "A1" && "fill-current")} aria-hidden />
      {compacto ? perfil : `Perfil ${perfil}`}
    </span>
  );
}
