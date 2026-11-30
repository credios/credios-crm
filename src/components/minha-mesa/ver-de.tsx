"use client";

import { Check, ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Props = {
  /** Consultores que podem ser vistos (admin e gerente veem todos). */
  consultores: { id: string; nome: string }[];
  /** Quem está sendo visto agora. */
  currentId: string;
  /** Quem está logado — escolher a si mesmo volta para a própria mesa. */
  selfId: string;
};

/** "Ver de: Nome ▾" — admin e gerente espiam a mesa de um consultor, só para leitura. */
export function VerDe({ consultores, currentId, selfId }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();

  const atual = consultores.find((c) => c.id === currentId);

  function escolher(id: string) {
    const next = new URLSearchParams(params.toString());
    if (id === selfId) next.delete("consultor");
    else next.set("consultor", id);
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname));
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" aria-label="Escolher de quem ver a mesa">
            <span className="text-fg-secondary">Ver de:</span>
            <span>
              {atual?.nome ?? "—"}
              {currentId === selfId && <span className="text-fg-tertiary"> (você)</span>}
            </span>
            <ChevronDown className="size-3.5 opacity-60" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>Mesa de</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {consultores.map((c) => (
          <DropdownMenuItem key={c.id} onClick={() => escolher(c.id)}>
            <span className="flex-1 truncate">
              {c.nome}
              {c.id === selfId && <span className="text-fg-tertiary"> (você)</span>}
            </span>
            {c.id === currentId && <Check className="size-3.5 text-fg-secondary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
