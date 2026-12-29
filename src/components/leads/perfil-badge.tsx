import { Star } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const PERFIL_CRITERIO: Record<"A1" | "A2", string> = {
  A1: "Imóvel de R$ 2 milhões ou mais, ou de R$ 1 milhão com crédito a partir de R$ 500 mil.",
  A2: "Imóvel de R$ 1 milhão ou mais, com crédito abaixo de R$ 500 mil.",
};

/**
 * Etiqueta de qualidade do lead (A1/A2) — o dourado marca valor, e só isso
 * (plano de design, 4.4). Não renderiza nada para os demais leads (nem "—").
 *
 * `compacto` ("A1") é a forma de listas, kanban e fila; a forma longa
 * ("★ Perfil A1") fica para o cabeçalho da ficha. O critério vai no tooltip.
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
    <Badge
      variant={perfil === "A1" ? "gold-solid" : "gold"}
      className={cn("font-semibold", className)}
      title={`Perfil ${perfil}: ${PERFIL_CRITERIO[perfil]}`}
    >
      {!compacto && <Star className={cn("size-3", perfil === "A1" && "fill-current")} aria-hidden />}
      {compacto ? perfil : `Perfil ${perfil}`}
    </Badge>
  );
}
