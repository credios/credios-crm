"use client";

import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  aplicarMudancas,
  DIRECAO_PADRAO,
  lerOrdenacao,
  ORDENACAO_LISTA,
  proximaOrdenacao,
  type Ordenacao,
} from "@/lib/leads/filtros-lista";
import { SORT_LEAD_KEYS, type SortLeadKey } from "@/lib/leads/sort-options";

const LABEL: Record<SortLeadKey, string> = {
  criado_em: "Criação",
  atualizado_em: "Última atualização",
  ultimo_contato: "Último contato",
  nome: "Nome",
  valor_credito: "Valor buscado",
  status: "Status",
  origem: "Origem",
};

type SortPickerProps = {
  /** Ordenação quando a URL não traz `sortBy`/`sortDir`. */
  padrao?: Ordenacao;
};

/**
 * "Ordenar: Último contato ▾" — só no kanban. Na lista a ordenação é o clique
 * no cabeçalho da coluna (plano de design, C13).
 */
export function SortPicker({ padrao = ORDENACAO_LISTA }: SortPickerProps = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();

  const { sortBy, sortDir } = lerOrdenacao(params, padrao);

  function ir(proximo: Ordenacao) {
    const next = aplicarMudancas(params, { sortBy: proximo.sortBy, sortDir: proximo.sortDir });
    startTransition(() => router.replace(`${pathname}?${next.toString()}`));
  }

  const IconeDirecao = sortDir === "asc" ? ArrowUpNarrowWide : ArrowDownWideNarrow;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost">
            Ordenar: {LABEL[sortBy].toLowerCase()}
            <ChevronDown className="size-3.5 opacity-60" aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="min-w-[200px]">
        <DropdownMenuLabel>Ordenar por</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={sortBy}
          onValueChange={(v) => {
            const chave = (v ?? "criado_em") as SortLeadKey;
            // Trocar de critério usa a direção natural dele (recente primeiro, A a Z).
            ir({ sortBy: chave, sortDir: chave === sortBy ? sortDir : DIRECAO_PADRAO[chave] });
          }}
        >
          {SORT_LEAD_KEYS.map((k) => (
            <DropdownMenuRadioItem key={k} value={k}>
              {LABEL[k]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => ir(proximaOrdenacao({ sortBy, sortDir }, sortBy))}>
          <IconeDirecao className="size-3.5" aria-hidden />
          Direção: {sortDir === "asc" ? "crescente" : "decrescente"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
