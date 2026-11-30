/* eslint-disable react-hooks/set-state-in-effect */
// Effect faz fetch async + subscribe Realtime. setState chega via callback
// assíncrono — padrão "subscribe to external system", lint não distingue.
"use client";

import { Bell, Check } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatBrlShort } from "@/lib/formatters/currency";
import { tempoRelativo } from "@/lib/leads/tempo-relativo";
import { assinarCanalCrm } from "@/lib/realtime/canal-crm";
import { cn } from "@/lib/utils";

type LeadNovo = {
  id: string;
  nome: string;
  origem: string | null;
  consultorId: string | null;
  valorCreditoCentavos: number | null;
  createdAt: string;
  atribuidoEm: string | null;
  assignedToMe: boolean;
  unread: boolean;
};

type Perfil = "admin" | "gerente" | "consultor" | "marketing";

export function NotificationsBell() {
  const [leads, setLeads] = useState<LeadNovo[]>([]);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const seenIds = useRef<Set<string>>(new Set());
  // Timeout pra auto-mark-as-read após dropdown ficar aberto X segundos.
  const autoMarkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refetch = useCallback(async (): Promise<LeadNovo[]> => {
    const res = await fetch("/api/notifications/leads-novos", {
      cache: "no-store",
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data: LeadNovo[];
      perfil: Perfil;
      unreadCount: number;
    };
    setLeads(json.data ?? []);
    setPerfil(json.perfil);
    setUnreadCount(json.unreadCount ?? 0);
    seenIds.current = new Set((json.data ?? []).map((l) => l.id));
    return json.data ?? [];
  }, []);

  const markAsRead = useCallback(async () => {
    // Otimista: zera badge na UI, depois confirma no server.
    setUnreadCount(0);
    setLeads((prev) => prev.map((l) => ({ ...l, unread: false })));
    try {
      await fetch("/api/notifications/seen", { method: "POST" });
    } catch {
      // Falha não regrede o badge — refetch ajusta na próxima abertura.
    }
  }, []);

  useEffect(() => {
    void refetch();
    // Canal privado `crm:leads` (migration 0056): o payload traz só o id do
    // lead. O refetch passa pelas permissões da API — o toast só aparece se o
    // lead novo estiver na lista que este usuário pode ver.
    return assinarCanalCrm("crm:leads", async (evento, payload) => {
      if (evento !== "lead" || payload.op !== "INSERT") return;
      const id = typeof payload.id === "string" ? payload.id : null;
      if (!id || seenIds.current.has(id)) return;
      const visiveis = await refetch();
      const novo = visiveis.find((l) => l.id === id);
      if (novo) {
        toast("Novo lead chegou", { description: novo.nome });
      }
    });
  }, [refetch]);

  // Auto-mark-as-read 2.5s após abrir dropdown — UX comum (Twitter/YouTube):
  // user vê os badges destacados, depois eles silenciam.
  useEffect(() => {
    if (open && unreadCount > 0) {
      autoMarkTimer.current = setTimeout(() => {
        void markAsRead();
      }, 2500);
    }
    return () => {
      if (autoMarkTimer.current) clearTimeout(autoMarkTimer.current);
    };
  }, [open, unreadCount, markAsRead]);

  const total = leads.length;

  // Texto contextual no cabeçalho da lista
  const headerText =
    perfil === "consultor"
      ? unreadCount === 0
        ? total === 0
          ? "Nenhum lead novo para você"
          : `${total} lead${total === 1 ? "" : "s"} nas últimas 24 h`
        : `${unreadCount} novo${unreadCount === 1 ? "" : "s"} para você`
      : unreadCount === 0
        ? total === 0
          ? "Nenhum lead novo nas últimas 24 h"
          : `${total} lead${total === 1 ? "" : "s"} nas últimas 24 h`
        : `${unreadCount} novo${unreadCount === 1 ? "" : "s"} nas últimas 24 h`;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={
              unreadCount > 0
                ? `${unreadCount} lead${unreadCount === 1 ? "" : "s"} novo${unreadCount === 1 ? "" : "s"} não lido${unreadCount === 1 ? "" : "s"}`
                : "Notificações"
            }
            className="relative"
          >
            <Bell className="size-4" />
            {/* Ponto vermelho de 8 px, sem animação e sem número. */}
            {unreadCount > 0 && (
              <span
                aria-hidden
                className="absolute top-1.5 right-1.5 size-2 rounded-full bg-danger"
              />
            )}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <DropdownMenuLabel className="px-0 py-0">{headerText}</DropdownMenuLabel>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void markAsRead()}
              title="Marcar como lido"
            >
              <Check className="size-4" />
              Marcar como lido
            </Button>
          )}
        </div>
        <DropdownMenuSeparator />
        {total === 0 ? (
          <p className="py-6 text-center text-sm text-fg-secondary">Tudo em dia.</p>
        ) : (
          <ul className="max-h-80 overflow-y-auto py-1">
            {leads.map((l) => (
              <li key={l.id}>
                <Link
                  href={`/leads/${l.id}`}
                  className={cn(
                    "relative block rounded-md px-2 py-2 transition-colors hover:bg-hover",
                    l.unread && "bg-selected",
                  )}
                  onClick={() => setOpen(false)}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p
                      className={cn(
                        "truncate text-sm",
                        l.unread ? "font-semibold text-fg-primary" : "font-medium text-fg-secondary",
                      )}
                    >
                      {l.nome}
                    </p>
                    <span className="shrink-0 text-xs text-fg-tertiary">
                      {tempoRelativo(l.createdAt)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    {l.origem && <Badge variant="outline">{l.origem}</Badge>}
                    {l.assignedToMe && <Badge variant="info">Atribuído a você</Badge>}
                    {l.valorCreditoCentavos != null && (
                      <span className="text-xs tabular-nums text-fg-secondary">
                        {formatBrlShort(l.valorCreditoCentavos)}
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
