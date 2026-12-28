import { Badge } from "@/components/ui/badge";
import type { EtiquetaIa } from "@/lib/piloto/regras";
import { cn } from "@/lib/utils";

/**
 * "IA": o cliente escolheu ser atendido pela Heloísa. Azul enquanto ela conduz;
 * só o contorno quando o caso já é do consultor. O detalhe vai no tooltip.
 */
export function IaBadge({ etiqueta, className }: { etiqueta: EtiquetaIa | null | undefined; className?: string }) {
  if (!etiqueta) return null;
  return (
    <Badge variant={etiqueta.ativo ? "info" : "outline"} className={cn("font-semibold", className)} title={etiqueta.texto}>
      <span aria-hidden>IA</span>
      <span className="sr-only">{etiqueta.texto}</span>
    </Badge>
  );
}
