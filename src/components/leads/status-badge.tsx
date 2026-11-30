"use client";

import { Check, ChevronDown, X } from "lucide-react";

import { useStatusConfig } from "@/components/shared/status-config-provider";
import { STATUS_LEAD_LABEL } from "@/lib/constants";
import {
  statusRotulo,
  statusVisual,
  type StatusFase,
} from "@/lib/status/visual";
import { cn } from "@/lib/utils";

const TAMANHO = 14;
const R = 5.25;
const C = 7;

/** Fatia de `fracao`/6 do círculo, a partir das 12 horas, no sentido horário. */
function caminhoFatia(fracao: number): string {
  const a = (fracao / 6) * 2 * Math.PI;
  const x = C + R * Math.sin(a);
  const y = C - R * Math.cos(a);
  const grande = a > Math.PI ? 1 : 0;
  return `M${C} ${C} L${C} ${C - R} A${R} ${R} 0 ${grande} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
}

/** Ícone de progresso do status (14 px). A forma diz a etapa; a cor só marca ganho. */
export function StatusIcon({
  fase,
  fracao = 0,
  className,
}: {
  fase: StatusFase;
  fracao?: number;
  className?: string;
}) {
  if (fase === "ganho") {
    return (
      <span
        aria-hidden
        className={cn("inline-flex size-3.5 items-center justify-center rounded-full bg-success text-white", className)}
      >
        <Check className="size-2.5" strokeWidth={3} />
      </span>
    );
  }
  if (fase === "encerrado") {
    return (
      <span
        aria-hidden
        className={cn("inline-flex size-3.5 items-center justify-center rounded-full bg-fg-faint-2 text-white", className)}
      >
        <X className="size-2.5" strokeWidth={3} />
      </span>
    );
  }
  return (
    <svg
      aria-hidden
      width={TAMANHO}
      height={TAMANHO}
      viewBox="0 0 14 14"
      className={cn("shrink-0", fase === "desconhecido" ? "text-fg-faint-2" : "text-brand", className)}
    >
      <circle
        cx={C}
        cy={C}
        r={R}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeDasharray={fase === "entrada" ? "2.2 2" : fase === "desconhecido" ? "0.5 2.4" : undefined}
        strokeLinecap={fase === "desconhecido" ? "round" : undefined}
      />
      {fase === "andamento" && fracao > 0 && (
        <path d={caminhoFatia(fracao)} fill="currentColor" />
      )}
    </svg>
  );
}

type Props = {
  status: string;
  /**
   * - `inline`: ícone + nome, sem caixa (tabela, coluna do kanban, fila, busca);
   * - `pill`: com caixa neutra (cartões, ficha em leitura);
   * - `control`: `pill` + seta, para o controle que abre o menu de status.
   */
  variant?: "inline" | "pill" | "control";
  className?: string;
};

/**
 * Status do funil: ícone de progresso + nome, sem cor própria (plano de design,
 * decisão D5). O nome vem da configuração do admin.
 */
export function StatusBadge({ status, variant = "inline", className }: Props) {
  const statuses = useStatusConfig();
  const visual = statusVisual(status, statuses);
  const nome = statusRotulo(status, statuses, STATUS_LEAD_LABEL);

  const corpo = (
    <>
      <StatusIcon fase={visual.fase} fracao={visual.fracao} />
      <span className="truncate">{nome}</span>
    </>
  );

  if (variant === "inline") {
    return (
      <span className={cn("inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap text-sm text-fg-primary", className)}>
        {corpo}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex h-[22px] min-w-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium",
        visual.fase === "ganho"
          ? "bg-success-bg text-success-fg"
          : visual.fase === "encerrado"
            ? "bg-muted text-fg-secondary"
            : "bg-muted text-fg-primary",
        variant === "control" && "border border-line-strong bg-raised pr-1.5 hover:bg-hover",
        className,
      )}
    >
      {corpo}
      {variant === "control" && <ChevronDown className="size-3 text-fg-tertiary" aria-hidden />}
    </span>
  );
}

/** @deprecated o status não tem mais cor própria; devolve a classe neutra. Sai com o kanban novo. */
export function statusBadgeColor(_status?: string): string {
  return "bg-muted text-fg-secondary border-line";
}
