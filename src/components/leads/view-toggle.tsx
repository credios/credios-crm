"use client";

import { KanbanSquare, List } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";

type Props = {
  current: "lista" | "kanban";
  className?: string;
};

const ITEM =
  "inline-flex h-[calc(var(--control-h)-6px)] items-center gap-1 rounded-md px-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/60";

/**
 * Alternador Lista | Kanban. São dois links entre `/leads` e `/leads/kanban` e
 * levam junto os mesmos filtros da URL (menos a página: cada visão pagina de
 * um jeito). Não existe no celular, onde só há a lista.
 */
export function ViewToggle({ current, className }: Props) {
  const params = useSearchParams();
  const resto = new URLSearchParams(params.toString());
  resto.delete("page");
  const qs = resto.toString();
  const sufixo = qs ? `?${qs}` : "";

  return (
    <div
      role="group"
      aria-label="Visão dos leads"
      className={cn(
        "inline-flex h-(--control-h) items-center rounded-lg border border-line-strong bg-muted p-0.5",
        className,
      )}
    >
      <Link
        href={`/leads${sufixo}`}
        aria-current={current === "lista" ? "page" : undefined}
        className={cn(
          ITEM,
          current === "lista"
            ? "bg-raised text-fg-primary shadow-elev-sm"
            : "text-fg-secondary hover:text-fg-primary",
        )}
      >
        <List className="size-4" aria-hidden /> Lista
      </Link>
      <Link
        href={`/leads/kanban${sufixo}`}
        aria-current={current === "kanban" ? "page" : undefined}
        className={cn(
          ITEM,
          current === "kanban"
            ? "bg-raised text-fg-primary shadow-elev-sm"
            : "text-fg-secondary hover:text-fg-primary",
        )}
      >
        <KanbanSquare className="size-4" aria-hidden /> Kanban
      </Link>
    </div>
  );
}
