"use client";

import { FilterChip, Toolbar } from "@/components/shared/toolbar";
import { comParams, montarChipsRelatorio, PERIODO_ROTULO } from "@/lib/reports/filtros-chips";
import { PERIODO_PRESETS } from "@/lib/validators/report";

import {
  CampoValor,
  ChipLista,
  ChipPeriodo,
  ChipProduto,
  RodapeDosFiltros,
} from "./filtros-ui";
import { useFiltrosRelatorio } from "./transicao-filtros";

type Props = {
  consultores: { id: string; nome: string }[];
  origens: string[];
  ufs?: string[];
  /** Esconde filtro de consultor (tela em que o escopo é fixo). */
  hideConsultor?: boolean;
};

const OPCOES_PERIODO = PERIODO_PRESETS.map((p) => ({ valor: p, rotulo: PERIODO_ROTULO[p] }));

/**
 * Filtros de Relatórios (Operação): uma linha de chips — Período · Produto ·
 * Consultor · Origem · UF · "＋ Filtro" (valor mínimo e máximo). Sem cartão em
 * volta e sem rótulo em cima; o chip mostra o que está escolhido.
 */
export function ReportFilters({ consultores, origens, ufs = [], hideConsultor }: Props) {
  // `params` é otimista: reflete o filtro escolhido no mesmo frame, antes da
  // página nova chegar do servidor (ver transicao-filtros.tsx).
  const { query: params, pendente, navegar } = useFiltrosRelatorio();
  const chips = montarChipsRelatorio(params, { consultores });

  const valorMin = params.get("valorMinCentavos") ?? "";
  const valorMax = params.get("valorMaxCentavos") ?? "";

  return (
    <Toolbar>
      <ChipPeriodo
        params={params}
        navegar={navegar}
        opcoes={OPCOES_PERIODO}
        atual={chips.periodoPreset}
        resumo={chips.periodo}
      />
      <ChipProduto params={params} navegar={navegar} resumo={chips.produto} />
      {!hideConsultor && consultores.length > 0 && (
        <ChipLista
          label="Consultor"
          parametro="consultorIds"
          params={params}
          navegar={navegar}
          resumo={chips.consultor}
          opcoes={consultores.map((c) => ({ valor: c.id, rotulo: c.nome }))}
        />
      )}
      {origens.length > 0 && (
        <ChipLista
          label="Origem"
          parametro="origens"
          params={params}
          navegar={navegar}
          resumo={chips.origem}
          opcoes={origens.map((o) => ({ valor: o, rotulo: o }))}
        />
      )}
      {ufs.length > 0 && (
        <ChipLista
          label="UF"
          parametro="ufs"
          params={params}
          navegar={navegar}
          resumo={chips.uf}
          opcoes={ufs.map((u) => ({ valor: u, rotulo: u }))}
        />
      )}
      <FilterChip label={chips.valor ? "Valor" : "＋ Filtro"} resumo={chips.valor}>
        <p className="px-2 pt-1 pb-0.5 text-2xs font-medium uppercase tracking-wider text-fg-tertiary">
          Valor do crédito buscado
        </p>
        <div className="grid gap-1 px-1 pb-1">
          <CampoValor
            rotulo="Mínimo"
            centavos={valorMin}
            onCommit={(v) =>
              navegar(comParams(params, { valorMinCentavos: v ? String(v) : null }))
            }
          />
          <CampoValor
            rotulo="Máximo"
            centavos={valorMax}
            onCommit={(v) =>
              navegar(comParams(params, { valorMaxCentavos: v ? String(v) : null }))
            }
          />
        </div>
      </FilterChip>
      <RodapeDosFiltros
        pendente={pendente}
        filtrado={chips.filtrado}
        onLimpar={() => navegar(new URLSearchParams())}
      />
    </Toolbar>
  );
}
