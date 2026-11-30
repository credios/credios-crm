"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import { CONFIG_GRUPOS, itemConfigAtivo } from "./nav-itens";

/**
 * Navegação interna de Configurações: coluna de 200 px no computador, lista
 * rolável na horizontal abaixo de 768 px. Itens com o desenho dos da sidebar;
 * rótulo de grupo em 11 px, caixa alta.
 */
export function ConfiguracoesNav({ pathname: forcado }: { pathname?: string }) {
  const atual = usePathname();
  // `forcado` só serve às pré-visualizações (fixtures); em produção vale o endereço.
  const pathname = forcado ?? atual;

  return (
    <nav
      aria-label="Configurações"
      className={cn(
        "-mx-4 flex gap-1 overflow-x-auto px-4 pb-1",
        "md:sticky md:top-16 md:mx-0 md:block md:w-[200px] md:shrink-0 md:self-start md:overflow-visible md:px-0 md:pb-0",
      )}
    >
      {CONFIG_GRUPOS.map((grupo, i) => (
        <div
          key={grupo.rotulo}
          className={cn("flex shrink-0 gap-1 md:block md:space-y-0.5", i > 0 && "md:mt-4")}
        >
          <p className="hidden px-2 pb-1 text-2xs font-medium uppercase tracking-wider text-fg-tertiary md:block">
            {grupo.rotulo}
          </p>
          {grupo.itens.map((item) => {
            const ativo = itemConfigAtivo(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={ativo ? "page" : undefined}
                className={cn(
                  "flex h-8 shrink-0 items-center rounded-md px-2.5 text-sm whitespace-nowrap transition-colors md:h-[30px] md:px-2",
                  ativo
                    ? "bg-active font-medium text-fg-primary"
                    : "text-fg-secondary hover:bg-hover hover:text-fg-primary",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/**
 * Moldura de Configurações: navegação à esquerda e a subpágina ao lado. Os
 * layouts de `configuracoes/` e `audit/` usam esta mesma moldura.
 */
export function ConfiguracoesShell({
  children,
  pathname,
}: {
  children: React.ReactNode;
  pathname?: string;
}) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:gap-8">
      <ConfiguracoesNav pathname={pathname} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Largura de formulário (760 px) dentro da área da subpágina. */
export function AreaFormulario({ children }: { children: React.ReactNode }) {
  return <div className="max-w-[47.5rem]">{children}</div>;
}
