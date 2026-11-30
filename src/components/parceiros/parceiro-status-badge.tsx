import { Badge } from "@/components/ui/badge";
import { significadoDoStatusParceiro } from "@/lib/parceiros/filtros";
import {
  PARCEIRO_STATUS_LABEL,
  type ParceiroStatus,
} from "@/lib/parceiros/constants";

/** Status do parceiro: um matiz por significado (novo, andamento, ativo, perdido). */
export function ParceiroStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const label = PARCEIRO_STATUS_LABEL[status as ParceiroStatus] ?? status;
  return (
    <Badge variant={significadoDoStatusParceiro(status)} className={className}>
      {label}
    </Badge>
  );
}
