import { Check } from "lucide-react";

import {
  ETAPAS_FUNIL,
  etapaEncerrada,
  metaDaEtapa,
  type Etapa,
} from "@/lib/portal-parceiro/status";
import { cn } from "@/lib/utils";

const TOM: Record<string, string> = {
  info: "border-transparent bg-primary-soft text-primary-soft-fg",
  alerta: "border-warning-border bg-warning-bg text-warning-fg",
  sucesso: "border-success-border bg-success-bg text-success-fg",
  neutro: "border-border bg-muted text-muted-foreground",
};

type Props = { etapa: Etapa; produto: string };

export function EtapaBadge({ etapa, produto }: Props) {
  const meta = metaDaEtapa(etapa, produto);
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TOM[meta.tom],
      )}
    >
      {meta.label}
    </span>
  );
}

/** Progresso no caminho feliz. Em etapa de encerramento sem liberação, some. */
export function EtapaProgresso({ etapa, produto }: Props) {
  if (etapaEncerrada(etapa) && etapa !== "liberada") return null;
  const atual = ETAPAS_FUNIL.indexOf(etapa);
  return (
    <ol className="flex flex-col gap-x-2 gap-y-3 sm:flex-row sm:flex-wrap">
      {ETAPAS_FUNIL.map((e, i) => {
        const feito = i < atual || etapa === "liberada";
        const ativo = i === atual && etapa !== "liberada";
        return (
          <li key={e} aria-current={ativo ? "step" : undefined} className="flex items-center gap-2 text-xs">
            <span
              className={cn(
                "flex size-5 items-center justify-center rounded-full border text-xs font-semibold",
                feito && "border-success-border bg-success-bg text-success-fg",
                ativo && "border-primary bg-primary text-primary-foreground",
                !feito && !ativo && "border-border text-muted-foreground",
              )}
            >
              {feito ? <Check className="size-3" aria-hidden /> : i + 1}
            </span>
            <span className={cn(ativo ? "font-medium" : "text-muted-foreground")}>
              {metaDaEtapa(e, produto).label}
              {feito && <span className="sr-only"> (concluída)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
