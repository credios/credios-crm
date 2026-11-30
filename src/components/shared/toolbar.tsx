"use client";

import { Check, ChevronDown, X } from "lucide-react";
import type { ReactNode } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Barra de ferramentas de uma tela (plano de design, 5.8): UMA linha de 32 px,
 * direto na página, sem moldura. À esquerda busca e filtros; à direita ações
 * secundárias. Filtro com valor vira chip; os ativos aparecem numa segunda
 * linha, removíveis, só quando há algum.
 */
export function Toolbar({
  children,
  right,
  className,
}: {
  children: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-center gap-2", className)}>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
      {right && <div className="flex items-center gap-1">{right}</div>}
    </div>
  );
}

/**
 * Botão de filtro: vazio ("Status ▾") ou com valor ("Status: 2 ▾"), este em
 * azul claro. O conteúdo do menu é livre (`OpcoesFiltro`, campos de valor…).
 */
export function FilterChip({
  label,
  resumo,
  children,
  align = "start",
  className,
  open,
  onOpenChange,
}: {
  label: string;
  /** Texto do valor escolhido; ausente = filtro sem valor. */
  resumo?: string | null;
  children: ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
  /** Controle opcional do menu (para fechar ao escolher numa lista de opção única). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const ativo = !!resumo;
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        className={cn(
          "inline-flex h-(--control-h) items-center gap-1 rounded-lg border px-2.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
          ativo
            ? "border-primary-soft-hover bg-selected text-primary-soft-fg"
            : "border-line-strong bg-raised text-fg-primary shadow-elev-sm hover:bg-hover",
          className
        )}
      >
        <span className="max-w-48 truncate">{ativo ? `${label}: ${resumo}` : label}</span>
        <ChevronDown className="size-3.5 opacity-60" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align={align} className="w-60 p-1">
        {children}
      </PopoverContent>
    </Popover>
  );
}

export type OpcaoFiltro = { valor: string; rotulo: string; grupo?: string };

/**
 * Lista de opções de um filtro. `multi` marca várias (caixa à esquerda);
 * sem `multi`, escolher uma troca a anterior. Escolher a opção ativa de novo
 * limpa o filtro (seleção única).
 */
export function OpcoesFiltro({
  opcoes,
  valor,
  onChange,
  multi,
}: {
  opcoes: OpcaoFiltro[];
  valor: string[];
  onChange: (valor: string[]) => void;
  multi?: boolean;
}) {
  function alternar(v: string) {
    if (multi) {
      onChange(valor.includes(v) ? valor.filter((x) => x !== v) : [...valor, v]);
    } else {
      onChange(valor.includes(v) ? [] : [v]);
    }
  }
  return (
    <ul role="listbox" aria-multiselectable={multi} className="max-h-72 overflow-y-auto">
      {opcoes.map((o, i) => {
        const marcado = valor.includes(o.valor);
        // Cabeçalho do grupo na primeira opção dele.
        const cabecalho = o.grupo && o.grupo !== opcoes[i - 1]?.grupo ? o.grupo : null;
        return (
          <li key={o.valor} role="presentation">
            {cabecalho && (
              <p className="px-2 pt-2 pb-1 text-2xs font-medium uppercase tracking-wider text-fg-tertiary">
                {cabecalho}
              </p>
            )}
            <button
              type="button"
              role="option"
              aria-selected={marcado}
              onClick={() => alternar(o.valor)}
              className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-hover"
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center border",
                  multi ? "rounded-sm" : "rounded-full",
                  marcado ? "border-primary bg-primary text-primary-foreground" : "border-line-strong"
                )}
              >
                {marcado && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className="truncate">{o.rotulo}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export type ChipAtivo = { chave: string; rotulo: string; onRemover: () => void };

/** Segunda linha: filtros ativos, removíveis, mais "Limpar tudo". Some quando não há nenhum. */
export function ChipsAtivos({
  chips,
  onLimpar,
}: {
  chips: ChipAtivo[];
  onLimpar: () => void;
}) {
  if (chips.length === 0) return null;
  return (
    <div className="-mt-1 mb-3 flex flex-wrap items-center gap-1.5">
      {chips.map((c) => (
        <span
          key={c.chave}
          className="inline-flex h-6 items-center gap-1 rounded-md bg-selected pl-2 pr-1 text-xs font-medium text-primary-soft-fg"
        >
          {c.rotulo}
          <button
            type="button"
            aria-label={`Remover filtro ${c.rotulo}`}
            onClick={c.onRemover}
            className="inline-flex size-4 items-center justify-center rounded-sm hover:bg-primary-soft-hover"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <button type="button" onClick={onLimpar} className="text-xs text-text-link hover:underline">
        Limpar tudo
      </button>
    </div>
  );
}
