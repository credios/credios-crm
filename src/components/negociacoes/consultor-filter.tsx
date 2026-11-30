"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { FilterChip, OpcoesFiltro } from "@/components/shared/toolbar";

type Props = {
  consultores: { id: string; nome: string }[];
  /** "todos" | "meus" | <consultorId> */
  value: string;
};

/**
 * Filtro de consultor das negociações (admin e gerente): "Consultor ▾", que vira
 * "Consultor: Rodrigo" quando há um escolhido. "Todos os consultores" é o padrão
 * e some da URL.
 */
export function ConsultorFilter({ consultores, value }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [aberto, setAberto] = useState(false);

  function escolher(v: string) {
    const next = new URLSearchParams(params.toString());
    if (!v || v === "todos") next.delete("consultor");
    else next.set("consultor", v);
    const qs = next.toString();
    setAberto(false);
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname));
  }

  const opcoes = [
    { valor: "todos", rotulo: "Todos os consultores" },
    { valor: "meus", rotulo: "Minhas negociações" },
    ...consultores.map((c) => ({ valor: c.id, rotulo: c.nome })),
  ];
  const resumo =
    value === "todos" ? null : (opcoes.find((o) => o.valor === value)?.rotulo ?? null);

  return (
    <FilterChip label="Consultor" resumo={resumo} align="end" open={aberto} onOpenChange={setAberto}>
      <OpcoesFiltro
        opcoes={opcoes}
        valor={[value]}
        onChange={(v) => escolher(v[0] ?? "todos")}
      />
    </FilterChip>
  );
}
