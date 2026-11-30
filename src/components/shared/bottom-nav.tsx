"use client";

import { Flame, Menu, Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

type Item = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  /** Caminhos que deixam o item ativo. */
  matches?: string[];
  /** Em vez de link, dispara um evento (busca rápida, menu lateral). */
  evento?: string;
};

// Mesa · Leads · Buscar · Parceiros · Menu. O kanban não entra: arrastar entre
// colunas não funciona bem no celular, e "Leads" já lembra a visão usada.
const ITEMS: Item[] = [
  { href: "/minha-mesa", label: "Mesa", icon: Flame },
  {
    href: "/leads",
    label: "Leads",
    icon: Users,
    matches: ["/leads", "/admin/leads-novos", "/negociacoes", "/duplicidades"],
  },
  { href: "#buscar", label: "Buscar", icon: Search, evento: "crm:command-palette:open" },
  { href: "/parceiros", label: "Parceiros", icon: UserPlus },
  { href: "#menu", label: "Menu", icon: Menu, evento: "crm:mobile-nav:open" },
];

export function BottomNav() {
  const pathname = usePathname();

  // Na ficha do lead a barra de ações (WhatsApp · Ligar · Contato · Status)
  // ocupa o lugar da navegação: uma barra só (plano de design, 2.4.4).
  const naFicha =
    /^\/leads\/[^/]+$/.test(pathname) && pathname !== "/leads/novo" && pathname !== "/leads/kanban";
  if (naFicha) return null;

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-stretch justify-around border-t border-line bg-surface-page pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label="Navegação principal"
    >
      {ITEMS.map((item) => {
        const Icon = item.icon;
        const classes =
          "flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-2xs font-medium transition-colors";

        if (item.evento) {
          return (
            <button
              key={item.href}
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(item.evento!))}
              className={cn(classes, "text-fg-secondary active:text-fg-primary")}
            >
              <Icon className="size-5" />
              {item.label}
            </button>
          );
        }

        const alvos = item.matches ?? [item.href];
        const ativo = alvos.some((a) => pathname === a || pathname.startsWith(`${a}/`));
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(classes, ativo ? "text-brand" : "text-fg-secondary")}
            aria-current={ativo ? "page" : undefined}
          >
            <Icon className="size-5" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
