import { Star } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { ehPerfilA, familiaPerfil, type PerfilLead } from "@/lib/leads/perfil";
import { cn } from "@/lib/utils";

const CRITERIO_FAMILIA = {
  AA: "imóvel residencial a partir de R$ 1,5 milhão e crédito a partir de R$ 700 mil",
  A: "imóvel residencial a partir de R$ 900 mil e crédito a partir de R$ 300 mil",
} as const;

/** O critério em uma frase, para o tooltip. Null = sem etiqueta. */
export function descreverPerfil(perfil: string | null | undefined): string | null {
  if (perfil === "B") {
    return "Perfil B: tem os valores de A ou AA, mas o score é menor que 600 ou o imóvel não é residencial. Terreno fica aqui até confirmar que é em condomínio.";
  }
  if (!ehPerfilA(perfil)) return null;
  const familia = familiaPerfil(perfil as PerfilLead) as "AA" | "A";
  const score = perfil.endsWith("1")
    ? "score de 700 ou mais"
    : perfil.endsWith("2")
      ? "score de 600 a 699"
      : "score ainda não consultado";
  return `Perfil ${perfil}: ${CRITERIO_FAMILIA[familia]}; ${score}.`;
}

/**
 * Etiqueta de qualidade do lead — o dourado marca valor, e só isso (plano de
 * design, 4.4): cheio no AA, claro no A; o B é neutro. Não renderiza nada para
 * os demais leads (nem "—").
 *
 * `compacto` ("AA1") é a forma de listas, kanban e fila; a forma longa
 * ("★ Perfil AA1") fica para o cabeçalho da ficha. O critério vai no tooltip.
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
  const criterio = descreverPerfil(perfil);
  if (!criterio || !perfil) return null;
  const aa = perfil.startsWith("AA");
  return (
    <Badge
      variant={perfil === "B" ? "outline" : aa ? "gold-solid" : "gold"}
      className={cn("font-semibold", className)}
      title={criterio}
    >
      {!compacto && perfil !== "B" && (
        <Star className={cn("size-3", aa && "fill-current")} aria-hidden />
      )}
      {compacto ? perfil : `Perfil ${perfil}`}
    </Badge>
  );
}
