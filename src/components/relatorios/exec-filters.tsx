"use client";

import { FilterChip, Toolbar } from "@/components/shared/toolbar";
import {
  COMPARACAO_PADRAO,
  comParams,
  montarChipsExecutivo,
  PERIODO_ROTULO,
  PERIODOS_EXECUTIVO,
} from "@/lib/reports/filtros-chips";
import { COMPARACAO_LABEL, COMPARACAO_MODES } from "@/lib/validators/report";

import { ChipPeriodo, ChipProduto, OpcoesUnica, RodapeDosFiltros } from "./filtros-ui";
import { useFiltrosRelatorio } from "./transicao-filtros";

const OPCOES_PERIODO = PERIODOS_EXECUTIVO.map((p) => ({ valor: p, rotulo: PERIODO_ROTULO[p] }));
const OPCOES_COMPARACAO = COMPARACAO_MODES.map((m) => ({ valor: m, rotulo: COMPARACAO_LABEL[m] }));

/** Filtros do Painel executivo: Período · Comparar com · Produto. */
export function ExecFilters() {
  const { query: params, pendente, navegar } = useFiltrosRelatorio();
  const chips = montarChipsExecutivo(params);

  return (
    <Toolbar>
      <ChipPeriodo
        params={params}
        navegar={navegar}
        opcoes={OPCOES_PERIODO}
        atual={chips.periodoPreset}
        resumo={chips.periodo}
      />
      <FilterChip label="Comparar com" resumo={chips.comparar}>
        <OpcoesUnica
          opcoes={OPCOES_COMPARACAO}
          valor={chips.compararModo}
          onEscolher={(v) =>
            navegar(comParams(params, { comparar: v === COMPARACAO_PADRAO ? null : v }))
          }
        />
      </FilterChip>
      <ChipProduto params={params} navegar={navegar} resumo={chips.produto} />
      <RodapeDosFiltros pendente={pendente} filtrado={false} onLimpar={() => undefined} />
    </Toolbar>
  );
}
