import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type Props = {
  title: ReactNode;
  /** Número ao lado do título (total de itens da tela). */
  count?: number;
  /**
   * Uma linha de apoio. Só em Configurações e formulários: nas telas de
   * trabalho (mesa, leads, kanban, triagem, relatórios) o título basta.
   */
  description?: ReactNode;
  /** Ações à direita, na mesma linha: no máximo uma primária e duas contornadas. */
  actions?: ReactNode;
  /** Barra de seções da área (`LeadsSections`, `RelatoriosSections`). */
  tabs?: ReactNode;
  /** Antes do título: "Minha mesa /", "Leads /". */
  breadcrumb?: ReactNode;
  className?: string;
};

/**
 * Cabeçalho de página: título de 20 px sem ícone, contador, ações à direita e,
 * opcionalmente, a barra de seções colada embaixo. Um jeito só de fazer título
 * em todo o CRM (antes eram 4).
 */
export function PageHeader({
  title,
  count,
  description,
  actions,
  tabs,
  breadcrumb,
  className,
}: Props) {
  return (
    <header className={cn("mb-4", className)}>
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
        {/* min-w: no celular o título não some quando as ações cabem na mesma linha — se não cabem, elas descem. */}
        <div className="flex min-w-[min(100%,9rem)] flex-1 items-baseline gap-2">
          {breadcrumb}
          <h1 className="truncate text-xl font-semibold tracking-tight text-fg-primary">
            {title}
          </h1>
          {count != null && (
            <span className="text-sm tabular-nums text-fg-tertiary">{count}</span>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {description && <p className="mt-1 text-sm text-fg-secondary">{description}</p>}
      {tabs && <div className="mt-3">{tabs}</div>}
    </header>
  );
}
