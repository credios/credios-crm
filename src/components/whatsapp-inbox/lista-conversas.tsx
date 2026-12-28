"use client";

import { Bot, Loader2, Search, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ConversaResumo, FiltroConversas, NumeroInbox } from "@/lib/whatsapp/inbox/tipos";

import { andamentoDoParceiro, iniciais, quandoCurto, tipoDeParceiro, type RotulosParceiro } from "./formatos";

const ROTULOS: { valor: FiltroConversas; rotulo: string }[] = [
  { valor: "todas", rotulo: "Todas" },
  { valor: "esperando", rotulo: "Esperando" },
  { valor: "nao_lidas", rotulo: "Não lidas" },
  { valor: "sem_cadastro", rotulo: "Sem cadastro" },
  { valor: "arquivadas", rotulo: "Arquivadas" },
];

const VAZIO: Record<FiltroConversas, string> = {
  todas: "Nenhuma conversa ainda.",
  esperando: "Nenhuma conversa esperando resposta.",
  nao_lidas: "Nenhuma conversa com mensagem não lida.",
  sem_cadastro: "Nenhuma conversa de número sem cadastro.",
  arquivadas: "Nenhuma conversa arquivada.",
};

function Previa({ c, rotuloNumero }: { c: ConversaResumo; rotuloNumero: string }) {
  const quem =
    c.ultimaAutor === "heloisa"
      ? "Heloísa: "
      : c.ultimaAutor === "equipe"
        ? "Equipe: "
        : c.ultimaAutor === "consultor"
          ? `${rotuloNumero}: `
          : c.ultimaAutor === "assistente"
            ? "Assistente: "
            : "";
  return (
    <span className="min-w-0 truncate">
      {quem}
      {c.ultimaPrevia || "Mensagem"}
    </span>
  );
}

function Item({
  c,
  ativa,
  agora,
  rotuloNumero,
  rotulosParceiro,
  onAbrir,
}: {
  c: ConversaResumo;
  ativa: boolean;
  agora: Date;
  rotuloNumero: string;
  rotulosParceiro: RotulosParceiro;
  onAbrir: (chave: string) => void;
}) {
  const naoLida = c.naoLidas > 0;
  return (
    <li>
      <button
        type="button"
        onClick={() => onAbrir(c.chave)}
        aria-current={ativa ? "true" : undefined}
        className={cn(
          "flex w-full items-center gap-3 border-b border-line-subtle px-3 py-2.5 text-left transition-colors",
          ativa ? "bg-selected" : "hover:bg-hover",
        )}
      >
        {c.leadId || c.parceiro?.parceiroId ? (
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-fg-secondary"
          >
            {iniciais(c.nome)}
          </span>
        ) : (
          // Número sem cadastro: avatar vazado (como contato que não está na agenda).
          <span
            title="Sem cadastro no CRM"
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-fg-tertiary"
          >
            <UserRound aria-hidden className="size-4" />
            <span className="sr-only">Sem cadastro</span>
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className={cn("min-w-0 flex-1 truncate text-sm text-fg-primary", naoLida && "font-medium")}>
              {c.nome}
            </span>
            <span
              className={cn(
                "shrink-0 text-2xs tabular-nums",
                naoLida ? "font-medium text-brand" : "text-fg-tertiary",
              )}
            >
              {quandoCurto(c.ultimaEm, agora)}
            </span>
          </span>
          <span className="flex min-w-0 items-center gap-2 text-xs text-fg-secondary">
            <Previa c={c} rotuloNumero={rotuloNumero} />
            <span className="ml-auto flex shrink-0 items-center gap-1">
              {c.assistente ? (
                <Bot aria-label="Assistente ligado" className="size-3.5 text-brand">
                  <title>Assistente ligado nesta conversa</title>
                </Bot>
              ) : null}
              {c.esperando ? (
                <span className="rounded-sm bg-warning-bg px-1 text-2xs font-medium text-warning-fg">
                  Esperando
                </span>
              ) : null}
              {naoLida ? (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-2xs font-medium tabular-nums text-primary-foreground">
                  {c.naoLidas > 99 ? "99+" : c.naoLidas}
                </span>
              ) : null}
            </span>
          </span>
          {c.parceiro ? (
            <span className="truncate text-2xs text-fg-tertiary">
              {tipoDeParceiro(c.parceiro)} · {andamentoDoParceiro(c.parceiro, rotulosParceiro)}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

/** Coluna da esquerda: busca, filtros e a lista de conversas. */
export function ListaConversas({
  numeros,
  numero,
  conversas,
  filtro,
  busca,
  esperando,
  selecionada,
  rotulosParceiro,
  carregando,
  carregandoMais,
  erro,
  temMais,
  agora,
  onNumero,
  onFiltro,
  onBusca,
  onAbrir,
  onMais,
}: {
  numeros: NumeroInbox[];
  numero: NumeroInbox;
  conversas: ConversaResumo[];
  filtro: FiltroConversas;
  busca: string;
  /** Esperando resposta por número. */
  esperando: Record<string, number>;
  selecionada: string | null;
  rotulosParceiro: RotulosParceiro;
  carregando: boolean;
  carregandoMais: boolean;
  erro: string | null;
  temMais: boolean;
  agora: Date;
  onNumero: (n: NumeroInbox) => void;
  onFiltro: (f: FiltroConversas) => void;
  onBusca: (q: string) => void;
  onAbrir: (chave: string) => void;
  onMais: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-2 border-b border-line-subtle p-3">
        {numeros.length > 1 ? (
          // Números da caixa: o da Heloísa (Credios) e os acompanhados (só leitura).
          <div role="tablist" aria-label="Número da Credios" className="flex rounded-lg bg-muted p-0.5">
            {numeros.map((n) => {
              const ativo = n.id === numero.id;
              const nEsperando = esperando[n.id] ?? 0;
              return (
                <button
                  key={n.id}
                  type="button"
                  role="tab"
                  aria-selected={ativo}
                  onClick={() => onNumero(n)}
                  title={
                    n.id === "principal"
                      ? "WhatsApp da Credios (Heloísa)"
                      : `WhatsApp de ${n.rotulo}${n.somenteLeitura ? " (só leitura)" : ""}`
                  }
                  className={cn(
                    "flex h-7 min-w-0 flex-1 items-center justify-center gap-1 rounded-md px-2 text-xs transition-colors",
                    ativo ? "bg-background font-medium text-fg-primary shadow-xs" : "text-fg-secondary hover:text-fg-primary",
                  )}
                >
                  <span className="truncate">{n.rotulo}</span>
                  {nEsperando > 0 ? (
                    <span className="rounded-full bg-warning-bg px-1.5 text-2xs font-medium tabular-nums text-warning-fg">
                      {nEsperando}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-tertiary" />
          <Input
            type="search"
            data-busca
            value={busca}
            onChange={(e) => onBusca(e.target.value)}
            placeholder="Buscar nome ou telefone"
            aria-label="Buscar conversa por nome ou telefone"
            className="pl-8"
          />
        </div>
        <div role="group" aria-label="Filtrar conversas" className="-mx-1 flex gap-1 overflow-x-auto px-1">
          {/* "Esperando" = esperando resposta: última mensagem é do cliente (7 dias). */}
          {ROTULOS.map((f) => (
            <button
              key={f.valor}
              type="button"
              aria-pressed={filtro === f.valor}
              title={f.valor === "esperando" ? "Última mensagem é do cliente e ninguém respondeu" : undefined}
              onClick={() => onFiltro(f.valor)}
              className={cn(
                "flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs transition-colors",
                filtro === f.valor
                  ? "bg-selected font-medium text-fg-primary"
                  : "text-fg-secondary hover:bg-hover hover:text-fg-primary",
              )}
            >
              {f.rotulo}
              {f.valor === "esperando" && (esperando[numero.id] ?? 0) > 0 ? (
                <span className="rounded-full bg-warning-bg px-1.5 text-2xs font-medium tabular-nums text-warning-fg">
                  {esperando[numero.id]}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        {carregando && conversas.length === 0 ? (
          <div className="flex justify-center p-6">
            <Loader2 aria-label="Carregando" className="size-5 animate-spin text-fg-tertiary" />
          </div>
        ) : erro && conversas.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-danger-fg">{erro}</p>
        ) : conversas.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-fg-tertiary">
            {busca.trim() ? "Nenhuma conversa encontrada." : VAZIO[filtro]}
          </p>
        ) : (
          <ul aria-busy={carregando}>
            {conversas.map((c) => (
              <Item
                key={c.chave}
                c={c}
                ativa={c.chave === selecionada}
                agora={agora}
                rotuloNumero={numero.rotulo}
                rotulosParceiro={rotulosParceiro}
                onAbrir={onAbrir}
              />
            ))}
          </ul>
        )}
        {temMais ? (
          <div className="flex justify-center p-3">
            <Button variant="ghost" size="sm" onClick={onMais} disabled={carregandoMais}>
              {carregandoMais ? <Loader2 aria-hidden className="animate-spin" /> : null}
              Carregar mais
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
