/* eslint-disable react-hooks/set-state-in-effect */
// O effect lê a última visão de Leads do localStorage depois da hidratação
// (o servidor não tem acesso); padrão correto, o lint não distingue.
"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import type { Perfil } from "@/lib/auth/types";
import type { ContadoresNav } from "@/lib/nav/contadores";
import { cn } from "@/lib/utils";

import { entradasDoMenu, itemAtivo } from "./nav-config";

type Props = {
  perfil: Perfil;
  /** Chave do módulo de parceiros do usuário (admin e gerente têm sempre). */
  moduloParceiros?: boolean;
  contadores?: ContadoresNav;
  /** Quando renderizada dentro do Sheet mobile, callback para fechar ao clicar. */
  onNavigate?: () => void;
  className?: string;
};

const CHAVE_VISAO = "crm:leads-visao";

/**
 * Menu lateral. Itens de 30 px, sem rótulos de grupo (são poucos): o que recua
 * (ícone e texto secundários) e o que está ativo (fundo + texto principal +
 * ícone na cor da marca). "Leads" abre na última visão que a pessoa usou
 * (lista ou kanban), lembrada só neste navegador.
 */
export function Sidebar({ perfil, moduloParceiros, contadores, onNavigate, className }: Props) {
  const pathname = usePathname();
  const [visaoLeads, setVisaoLeads] = useState<"lista" | "kanban">("lista");

  useEffect(() => {
    try {
      if (pathname === "/leads/kanban") localStorage.setItem(CHAVE_VISAO, "kanban");
      else if (pathname === "/leads") localStorage.setItem(CHAVE_VISAO, "lista");
      setVisaoLeads(localStorage.getItem(CHAVE_VISAO) === "kanban" ? "kanban" : "lista");
    } catch {
      // Sem localStorage (janela privada, bloqueio): fica na lista.
    }
  }, [pathname]);

  const entradas = entradasDoMenu(perfil, { moduloParceiros });

  return (
    <nav
      aria-label="Principal"
      className={cn("flex flex-col gap-0.5 overflow-y-auto px-2 py-2", className)}
    >
      {entradas.map((entrada, i) => {
        if ("divider" in entrada) {
          return <div key={`d${i}`} role="separator" className="my-2 h-px bg-line-subtle" />;
        }
        const Icon = entrada.icon;
        const ativo = itemAtivo(pathname, entrada);
        const href =
          entrada.href === "/leads" && visaoLeads === "kanban" ? "/leads/kanban" : entrada.href;
        const n = entrada.contador ? contadores?.[entrada.contador] : 0;
        const w = entrada.alertaWhatsapp ? (contadores?.whatsapp ?? 0) : 0;
        return (
          <Link
            key={entrada.href}
            href={href}
            onClick={onNavigate}
            aria-current={ativo ? "page" : undefined}
            className={cn(
              "flex h-[30px] items-center gap-2 rounded-md px-2 text-sm transition-colors",
              ativo
                ? "bg-active font-medium text-fg-primary"
                : "text-fg-secondary hover:bg-hover hover:text-fg-primary",
            )}
          >
            <Icon
              aria-hidden
              className={cn("size-4 shrink-0", ativo ? "text-brand" : "text-fg-tertiary")}
            />
            <span className="truncate">{entrada.label}</span>
            {w || n ? (
              <span className="ml-auto flex items-center gap-1">
                {w ? (
                  <span
                    className="flex items-center gap-0.5 rounded-full bg-warning-bg px-1.5 text-2xs font-medium tabular-nums text-warning-fg"
                    title={`${w} ${w === 1 ? "conversa" : "conversas"} no WhatsApp esperando resposta`}
                  >
                    <MessageCircle aria-hidden className="size-3" />
                    {w}
                  </span>
                ) : null}
                {n ? (
                  <span
                    className="rounded-full bg-muted px-1.5 text-2xs font-medium tabular-nums text-fg-secondary"
                    title={`${n} sem dono`}
                  >
                    {n}
                  </span>
                ) : null}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
