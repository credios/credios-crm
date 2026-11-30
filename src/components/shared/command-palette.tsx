/* eslint-disable react-hooks/set-state-in-effect */
// O effect faz fetch async + clear ao limpar busca; setState chega via
// callback ou reset síncrono — padrão correto pra "subscribe" mas o lint
// não distingue.
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { Perfil } from "@/lib/auth/types";
import { STATUS_LEAD_LABEL } from "@/lib/constants";

import { ACOES, DESTINOS, type Destino } from "./nav-config";

type LeadHit = {
  id: string;
  nome: string;
  status: string;
  email: string | null;
  whatsapp: string | null;
};

type Props = {
  defaultOpen?: boolean;
  perfil: Perfil;
};

export function CommandPalette({ defaultOpen = false, perfil }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<LeadHit[]>([]);
  const [loading, setLoading] = useState(false);

  const destinos = useMemo(
    () => DESTINOS.filter((d) => d.perfis.includes(perfil)),
    [perfil],
  );
  const acoes = useMemo(
    () => ACOES.filter((a) => a.perfis.includes(perfil)),
    [perfil],
  );

  // Atalho global: Cmd/Ctrl + K + custom event do trigger inline.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    }
    function onOpenEvent() {
      setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener(
      "crm:command-palette:open",
      onOpenEvent as EventListener,
    );
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(
        "crm:command-palette:open",
        onOpenEvent as EventListener,
      );
    };
  }, []);

  // Debounce search
  useEffect(() => {
    if (!open) return;
    if (!query || query.trim().length < 2) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(async () => {
      const res = await fetch(
        `/api/leads?q=${encodeURIComponent(query.trim())}&pageSize=10`,
        { cache: "no-store" },
      );
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setHits([]);
        return;
      }
      const json = (await res.json()) as { data: LeadHit[] };
      setHits(json.data ?? []);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, open]);

  function fechar() {
    setOpen(false);
    setQuery("");
  }

  function irPara(href: string) {
    router.push(href);
    fechar();
  }

  const buscando = query.trim().length >= 2;
  // Aberta e vazia: só os destinos em destaque, para a lista não virar menu longo.
  const destinosVisiveis = buscando ? destinos : destinos.filter((d) => d.destaque);

  function itemDestino(d: Destino) {
    return (
      <CommandItem
        key={d.href}
        value={`${d.label} ${d.palavras ?? ""}`}
        onSelect={() => irPara(d.href)}
      >
        {d.label}
      </CommandItem>
    );
  }

  return (
    <CommandDialog
      title="Busca rápida"
      description="Busque leads ou vá para uma tela"
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <CommandInput
        placeholder={
          perfil === "marketing"
            ? "Buscar lead por nome ou ir para…"
            : "Buscar lead por nome, e-mail, CPF, telefone ou ir para…"
        }
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>{loading ? "Buscando…" : "Nada encontrado."}</CommandEmpty>

        {hits.length > 0 && (
          <CommandGroup heading="Leads">
            {hits.map((h) => (
              <CommandItem
                key={h.id}
                // O servidor já filtrou; o valor inclui o texto digitado para o
                // filtro do cmdk não esconder resultado achado por CPF ou telefone.
                value={`${h.nome} ${h.email ?? ""} ${h.whatsapp ?? ""} ${h.id} ${query}`}
                onSelect={() => irPara(`/leads/${h.id}`)}
              >
                <div className="flex w-full items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{h.nome}</p>
                    <p className="truncate text-xs text-fg-tertiary">
                      {h.email ?? h.whatsapp ?? ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-fg-secondary">
                    {STATUS_LEAD_LABEL[h.status] ?? h.status}
                  </span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {destinosVisiveis.length > 0 && (
          <CommandGroup heading="Ir para">{destinosVisiveis.map(itemDestino)}</CommandGroup>
        )}

        {!buscando && acoes.length > 0 && (
          <CommandGroup heading="Ações">{acoes.map(itemDestino)}</CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
