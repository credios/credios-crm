"use client";

import { MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { abrirMudarHorario, abrirRegistroDaReuniao, type ReuniaoMarcada } from "@/lib/reunioes/evento";

/** Reunião marcada, no trilho da Minha mesa: já aconteceu ou mudou de hora. */
export function MenuReuniao({ reuniao }: { reuniao: ReuniaoMarcada }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0"
            aria-label={`Opções da reunião com ${reuniao.leadNome}`}
          />
        }
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={() => abrirRegistroDaReuniao({ ...reuniao, antecipada: true })}>
          Já aconteceu
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => abrirMudarHorario(reuniao)}>Mudar horário</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
