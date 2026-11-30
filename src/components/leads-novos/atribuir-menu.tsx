"use client";

import { ChevronDown, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type Consultor = { id: string; nome: string };

type Props = {
  consultores: Consultor[];
  /** Um clique no nome atribui. */
  onEscolher: (consultor: Consultor) => void;
  rotulo?: string;
  variant?: "tonal" | "outline";
  carregando?: boolean;
  disabled?: boolean;
  align?: "start" | "end";
  /** Lado em que o menu abre (a barra de lote fica embaixo da tela: abre para cima). */
  side?: "top" | "bottom";
};

/**
 * "Atribuir ▾": o menu lista os consultores e um clique no nome atribui. Toma o
 * lugar do diálogo de 4 cliques que a triagem tinha (abrir, abrir o seletor,
 * escolher, confirmar).
 */
export function AtribuirMenu({
  consultores,
  onEscolher,
  rotulo = "Atribuir",
  variant = "tonal",
  carregando,
  disabled,
  align = "end",
  side = "bottom",
}: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled || carregando}
        render={
          <Button variant={variant} size="sm">
            {carregando && <Loader2 className="animate-spin" />}
            {rotulo}
            <ChevronDown className="opacity-60" />
          </Button>
        }
      />
      <DropdownMenuContent align={align} side={side} className="w-52">
        <DropdownMenuLabel>Atribuir a</DropdownMenuLabel>
        {consultores.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-fg-tertiary">Nenhum consultor ativo.</p>
        ) : (
          consultores.map((c) => (
            <DropdownMenuItem key={c.id} onClick={() => onEscolher(c)}>
              {c.nome}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
