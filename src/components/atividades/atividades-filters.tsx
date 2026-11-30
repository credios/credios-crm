"use client";

import { FilterChip, Toolbar } from "@/components/shared/toolbar";
import { CampoData, OpcoesUnica, RodapeDosFiltros } from "@/components/relatorios/filtros-ui";
import { useFiltrosRelatorio } from "@/components/relatorios/transicao-filtros";
import {
  PERIODO_LABELS,
  resumoPeriodoAtividades,
  type AtividadesFilters as Filters,
  type AtividadesPeriodo,
} from "@/lib/atividades/filters";
import { ATIVIDADE_TIPO_LABEL, ATIVIDADE_TIPOS } from "@/lib/atividades/types";
import { comParams } from "@/lib/reports/filtros-chips";

type Props = {
  consultores: { id: string; nome: string }[];
  filters: Filters;
};

const PERIODO_VALUES: AtividadesPeriodo[] = ["hoje", "ontem", "semana", "30d", "mes", "personalizado"];

const TODOS = "__todos__";

/** Filtros de Atividades: Período · Consultor · Tipo. Abre em "Últimos 7 dias". */
export function AtividadesFilters({ consultores, filters }: Props) {
  const { query: params, pendente, navegar } = useFiltrosRelatorio();

  // Lê da URL (otimista); cai nos filtros que o servidor resolveu.
  const periodo = (params.get("periodo") as AtividadesPeriodo | null) ?? filters.periodo;
  const dataDe = params.get("dataDe") ?? filters.dataDe ?? "";
  const dataAte = params.get("dataAte") ?? filters.dataAte ?? "";
  const consultorId = params.get("consultorId");
  const tipo = params.get("tipo");

  const consultor = consultorId ? consultores.find((c) => c.id === consultorId) : undefined;
  const tipoNome =
    tipo && tipo !== "__all__"
      ? ATIVIDADE_TIPO_LABEL[tipo as keyof typeof ATIVIDADE_TIPO_LABEL] ?? null
      : null;

  const filtrado = periodo !== "semana" || !!consultor || !!tipoNome;

  return (
    <Toolbar>
      <FilterChip label="Período" resumo={resumoPeriodoAtividades(periodo, dataDe, dataAte)}>
        <OpcoesUnica
          opcoes={PERIODO_VALUES.map((p) => ({ valor: p, rotulo: PERIODO_LABELS[p] }))}
          valor={periodo}
          manterAberto={["personalizado"]}
          onEscolher={(v) => {
            if (v === "personalizado") {
              // Começa em hoje, para a tela já ter um intervalo válido.
              const hoje = new Date().toISOString().slice(0, 10);
              navegar(comParams(params, { periodo: v, dataDe: dataDe || hoje, dataAte: dataAte || hoje }));
            } else {
              navegar(comParams(params, { periodo: v === "semana" ? null : v, dataDe: null, dataAte: null }));
            }
          }}
        />
        {periodo === "personalizado" && (
          <div className="mt-1 grid grid-cols-2 gap-2 border-t border-line-subtle px-1 pb-1">
            <CampoData
              rotulo="De"
              valor={dataDe}
              max={dataAte || undefined}
              onChange={(v) => navegar(comParams(params, { dataDe: v || null }))}
            />
            <CampoData
              rotulo="Até"
              valor={dataAte}
              min={dataDe || undefined}
              onChange={(v) => navegar(comParams(params, { dataAte: v || null }))}
            />
          </div>
        )}
      </FilterChip>

      <FilterChip label="Consultor" resumo={consultor?.nome ?? null}>
        <OpcoesUnica
          opcoes={[
            { valor: TODOS, rotulo: "Todos os consultores" },
            ...consultores.map((c) => ({ valor: c.id, rotulo: c.nome })),
          ]}
          valor={consultorId ?? TODOS}
          onEscolher={(v) => navegar(comParams(params, { consultorId: v === TODOS ? null : v }))}
        />
      </FilterChip>

      <FilterChip label="Tipo" resumo={tipoNome}>
        <OpcoesUnica
          opcoes={[
            { valor: TODOS, rotulo: "Todos os tipos" },
            ...ATIVIDADE_TIPOS.map((t) => ({ valor: t, rotulo: ATIVIDADE_TIPO_LABEL[t] })),
          ]}
          valor={tipoNome ? (tipo as string) : TODOS}
          onEscolher={(v) => navegar(comParams(params, { tipo: v === TODOS ? null : v }))}
        />
      </FilterChip>

      <RodapeDosFiltros
        pendente={pendente}
        filtrado={filtrado}
        onLimpar={() => navegar(new URLSearchParams())}
      />
    </Toolbar>
  );
}
