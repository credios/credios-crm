"use client";

import { Toolbar } from "@/components/shared/toolbar";
import { montarChipsRelatorio, PERIODO_ROTULO, resumoSelecao } from "@/lib/reports/filtros-chips";
import { PERIODO_PRESETS } from "@/lib/validators/report";

import { ChipLista, ChipPeriodo, RodapeDosFiltros } from "./filtros-ui";
import { useFiltrosRelatorio } from "./transicao-filtros";

const OPCOES_PERIODO = PERIODO_PRESETS.map((p) => ({ valor: p, rotulo: PERIODO_ROTULO[p] }));

type Props = {
  origens: string[];
};

/**
 * Filtros de Meu desempenho: Período · Origem. O consultor é o da tela
 * (`consultor` na URL, escolhido em "Ver de"), por isso não há chip dele aqui.
 */
export function DesempenhoFilters({ origens }: Props) {
  const { query: params, pendente, navegar } = useFiltrosRelatorio();
  const chips = montarChipsRelatorio(params, { consultores: [] });
  const origensResumo = resumoSelecao(
    (params.get("origens") ?? "").split(",").filter(Boolean),
    (o) => o,
    "origens",
  );

  return (
    <Toolbar>
      <ChipPeriodo
        params={params}
        navegar={navegar}
        opcoes={OPCOES_PERIODO}
        atual={chips.periodoPreset}
        resumo={chips.periodo}
      />
      {origens.length > 0 && (
        <ChipLista
          label="Origem"
          parametro="origens"
          params={params}
          navegar={navegar}
          resumo={origensResumo}
          opcoes={origens.map((o) => ({ valor: o, rotulo: o }))}
        />
      )}
      <RodapeDosFiltros pendente={pendente} filtrado={false} onLimpar={() => undefined} />
    </Toolbar>
  );
}
