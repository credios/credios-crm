import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Seção: a alternativa ao cartão (plano de design, 5.5). Título de 14 px, ação à
 * direita e conteúdo direto na página, separado da seção anterior por 24 px e um
 * fio. Cartão é para o que se move, se repete ou flutua; o resto é seção.
 */
export function Section({
  title,
  action,
  children,
  className,
  bare,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Sem o fio e o espaço de cima (primeira seção da página). */
  bare?: boolean;
}) {
  return (
    <section
      className={cn(!bare && "mt-6 border-t border-line-subtle pt-6", className)}
    >
      {(title || action) && (
        <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
          {title && (
            <h2 className="text-sm font-semibold tracking-tight text-fg-primary">{title}</h2>
          )}
          {action && <div className="flex items-center gap-1">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
