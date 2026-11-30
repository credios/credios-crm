"use client";

import { FilterChip } from "@/components/shared/toolbar";
import { comParams } from "@/lib/reports/filtros-chips";

import { OpcoesUnica } from "./filtros-ui";
import { useFiltrosRelatorio } from "./transicao-filtros";

type Props = {
  /** Lista de consultores que podem ser visualizados (admin/gerente vê todos). */
  consultores: { id: string; nome: string }[];
  /** ID atualmente visualizado. Default: o próprio user. */
  currentId: string;
  /** ID do user logado (pra marcar "você" no item correspondente). */
  selfId: string;
};

/**
 * "Ver de: Nome": troca de quem são os números da tela (`?consultor=`). Quem
 * escolhe a si mesmo volta ao endereço sem o parâmetro. Serve a Meu desempenho
 * e à Minha mesa.
 */
export function ConsultorPicker({ consultores, currentId, selfId }: Props) {
  const { query: params, pendente, navegar } = useFiltrosRelatorio();
  // Enquanto a tela nova carrega, o chip já mostra a escolha (o servidor ainda
  // não devolveu `currentId`).
  const atualId = pendente ? (params.get("consultor") ?? selfId) : currentId;

  const nomeDe = (id: string) => {
    const nome = consultores.find((c) => c.id === id)?.nome ?? "—";
    return id === selfId ? `${nome} (você)` : nome;
  };

  return (
    <FilterChip label="Ver de" resumo={nomeDe(atualId)} align="end">
      <OpcoesUnica
        opcoes={consultores.map((c) => ({ valor: c.id, rotulo: nomeDe(c.id) }))}
        valor={atualId}
        onEscolher={(id) =>
          navegar(comParams(params, { consultor: id === selfId ? null : id }))
        }
      />
    </FilterChip>
  );
}
