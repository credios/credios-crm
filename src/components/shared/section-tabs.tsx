"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

export type SecaoItem = {
  href: string;
  label: string;
  /** Caminhos que a deixam ativa (padrão: o próprio `href`). */
  matches?: string[];
  count?: number;
};

/**
 * Abas de seção no topo de uma área ("Leads": Pipeline · Sem dono · Em
 * negociação…). São links — cada seção continua sendo uma página com o
 * endereço de sempre. A aba ativa é a de prefixo mais longo que casa com o
 * caminho, então `/relatorios` não acende junto com `/relatorios/google-ads`.
 */
export function SectionTabs({
  itens,
  className,
}: {
  itens: SecaoItem[];
  className?: string;
}) {
  const pathname = usePathname();

  let ativo = -1;
  let melhor = -1;
  itens.forEach((item, i) => {
    for (const alvo of item.matches ?? [item.href]) {
      if (pathname === alvo || pathname.startsWith(`${alvo}/`)) {
        if (alvo.length > melhor) {
          melhor = alvo.length;
          ativo = i;
        }
      }
    }
  });

  return (
    <nav
      aria-label="Seções"
      className={cn(
        "flex gap-5 overflow-x-auto border-b border-line-subtle",
        className,
      )}
    >
      {itens.map((item, i) => {
        const isAtivo = i === ativo;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isAtivo ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex h-9 shrink-0 items-center gap-1.5 border-b-2 px-0.5 text-sm font-medium transition-colors",
              isAtivo
                ? "border-brand text-fg-primary"
                : "border-transparent text-fg-secondary hover:text-fg-primary",
            )}
          >
            {item.label}
            {item.count ? (
              <span className="rounded-full bg-muted px-1.5 text-2xs font-medium tabular-nums text-fg-secondary">
                {item.count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
