import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type Props = {
  title: string;
  description?: string;
  /** Ícone de 20 px, em círculo neutro (só no tamanho `page`). */
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
  /**
   * - `page`: tela inteira sem dados, centralizado;
   * - `section`: uma linha dentro de um bloco ("Nenhum documento recebido. Copiar link");
   * - `inline`: 12 px, corpo de tabela ou coluna do kanban.
   */
  size?: "page" | "section" | "inline";
  /** @deprecated ilustração saiu do plano (D6); aceito só para não quebrar telas antigas. */
  illustration?: ReactNode;
};

/**
 * Estado vazio. Sem ilustração, sem serifa e sem borda tracejada: ícone pequeno,
 * título, uma frase e uma ação. Uma tela mostra UM estado vazio; número zerado
 * mostra "0".
 */
export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
  size = "page",
}: Props) {
  if (size === "inline") {
    return (
      <p className={cn("px-3 py-6 text-center text-xs text-fg-tertiary", className)}>{title}</p>
    );
  }

  if (size === "section") {
    return (
      <p className={cn("text-sm text-fg-secondary", className)}>
        {title}
        {description ? ` ${description}` : ""}
        {action ? <span className="ml-1">{action}</span> : null}
      </p>
    );
  }

  return (
    <div
      className={cn(
        "mx-auto flex max-w-sm flex-col items-center gap-3 px-6 py-12 text-center",
        className
      )}
    >
      {icon && (
        <div
          aria-hidden
          className="flex size-10 items-center justify-center rounded-full bg-muted text-fg-tertiary [&_svg]:size-5"
        >
          {icon}
        </div>
      )}
      <div className="space-y-1">
        <h3 className="text-sm font-semibold tracking-tight text-fg-primary">{title}</h3>
        {description && <p className="text-sm text-fg-secondary">{description}</p>}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
