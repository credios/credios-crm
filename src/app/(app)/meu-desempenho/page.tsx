import { redirect } from "next/navigation";
import { after } from "next/server";

import { ConversionFunnel } from "@/components/relatorios/charts/conversion-funnel";
import { OrigemROITable } from "@/components/relatorios/charts/origem-roi";
import { VolumePorDiaChart } from "@/components/relatorios/charts/volume-por-dia";
import { ConsultorPicker } from "@/components/relatorios/consultor-picker";
import { DesempenhoFilters } from "@/components/relatorios/desempenho-filters";
import { DisciplinaFollowupCard } from "@/components/relatorios/disciplina-followup";
import { HistoricoFechamentos } from "@/components/relatorios/historico-fechamentos";
import { PipelinePorEtapa } from "@/components/relatorios/pipeline-por-etapa";
import { SaudeCards } from "@/components/relatorios/saude-cards";
import {
  AreaRelatorio,
  TransicaoFiltros,
} from "@/components/relatorios/transicao-filtros";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Stat, StatGroup } from "@/components/shared/stat";
import { logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin, isAdminOrGerente } from "@/lib/auth/permissions";
import { disciplinaFollowup } from "@/lib/cadencia/metricas";
import { formatBrlShort } from "@/lib/formatters/currency";
import { listLeadsAtivosByConsultor } from "@/lib/leads/list-leads-by-consultor";
import {
  comparisonPeriod,
  isComparisonReliable,
  pctDelta,
  pointsDelta,
} from "@/lib/reports/comparativos";
import { agruparPorEtapa } from "@/lib/reports/etapas";
import { periodFromFilters } from "@/lib/reports/period";
import {
  fetchConsultoresAtivos,
  fetchConversionRates,
  fetchHistoricoFechamentos,
  fetchKpisConsultor,
  fetchOrigemROI,
  fetchOrigensDistintas,
  fetchSaudePipeline,
  fetchVolumePorDia,
} from "@/lib/reports/queries";
import { variacaoStat } from "@/lib/reports/variacao";
import { listAllStatuses } from "@/lib/status/queries";
import { reportFiltersSchema } from "@/lib/validators/report";

export const dynamic = "force-dynamic";
export const revalidate = 60;

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function MeuDesempenhoPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");

  const raw = await searchParams;
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") flat[k] = v;
    else if (Array.isArray(v) && v.length > 0) flat[k] = v[0]!;
  }

  // Resolve consultor visualizado: admin/gerente podem ver outro, demais sempre veem o próprio.
  const podeVerOutros = isAdminOrGerente(user);
  const requestedId = flat.consultor;
  const consultorVisualizadoId =
    podeVerOutros && requestedId ? requestedId : user.id;

  // Filtros sempre escopados pelo consultor visualizado — server-side, não confiando em UI.
  const filters = reportFiltersSchema.parse({
    ...flat,
    // Força consultorIds = [consultorVisualizadoId]
    consultorIds: consultorVisualizadoId,
    // Reseta single legacy pra não duplicar no normalize.
    consultorId: undefined,
  });
  const period = periodFromFilters(filters);
  const compPeriod = comparisonPeriod(period, "anterior_equivalente");

  const consultores = podeVerOutros ? await fetchConsultoresAtivos() : [];
  const consultorVisualizado =
    consultores.find((c) => c.id === consultorVisualizadoId) ??
    (consultorVisualizadoId === user.id
      ? { id: user.id, nome: user.nome }
      : { id: consultorVisualizadoId, nome: "Consultor" });

  const canSeeFinancial = isAdmin(user);
  const hideValor = !canSeeFinancial;

  const [
    kpisCurr,
    kpisPrev,
    conversionRates,
    volume,
    origemRoi,
    saude,
    historico,
    disciplina,
    origens,
    leadsAtivos,
    statuses,
  ] = await Promise.all([
    // Métrica correta pra "meu desempenho": conta leads ATRIBUÍDOS no período,
    // não criados. Um lead criado no mês passado mas atribuído essa semana
    // pertence ao desempenho desta semana.
    fetchKpisConsultor(consultorVisualizadoId, period),
    compPeriod
      ? fetchKpisConsultor(consultorVisualizadoId, compPeriod)
      : Promise.resolve(null),
    fetchConversionRates(filters, period),
    fetchVolumePorDia(filters, period),
    fetchOrigemROI(filters, period),
    fetchSaudePipeline(consultorVisualizadoId),
    canSeeFinancial
      ? fetchHistoricoFechamentos(consultorVisualizadoId, period)
      : Promise.resolve([]),
    disciplinaFollowup(consultorVisualizadoId),
    fetchOrigensDistintas(),
    // "Pipeline ativo por etapa" veio da antiga tela Consultores (só admin).
    canSeeFinancial
      ? listLeadsAtivosByConsultor(consultorVisualizadoId)
      : Promise.resolve([]),
    canSeeFinancial ? listAllStatuses().catch(() => []) : Promise.resolve([]),
  ]);

  // Taxa local ao período: fechados / atribuídos no MESMO período (não rolling).
  const taxaCurr = kpisCurr.conversaoPeriodo.taxa;
  const taxaPrev = kpisPrev?.conversaoPeriodo.taxa ?? 0;

  // Esconde a variação quando a janela de comparação não tem volume suficiente
  // pra ser confiável (períodos longos caem antes da operação existir e o %
  // explode — ex.: +17300%). Ver isComparisonReliable.
  const comparavel = isComparisonReliable(kpisPrev?.atribuidosCount);

  // Audit não-crítico via after — não bloqueia render e não é cortado em serverless.
  after(() =>
    logAction(
      null,
      user.id,
      "relatorio_acessado",
      "relatorio",
      null,
      {
        tipo: "meu_desempenho",
        consultor_visualizado: consultorVisualizadoId,
        periodo: period.preset,
      },
    ),
  );

  const semMovimento =
    kpisCurr.atribuidosCount === 0 &&
    kpisCurr.pipelineCount === 0 &&
    historico.length === 0;

  return (
    <TransicaoFiltros>
      <PageHeader
        title={
          consultorVisualizadoId === user.id
            ? "Meu desempenho"
            : `Desempenho de ${consultorVisualizado.nome}`
        }
        actions={
          podeVerOutros && consultores.length > 0 ? (
            <ConsultorPicker
              consultores={consultores}
              currentId={consultorVisualizadoId}
              selfId={user.id}
            />
          ) : undefined
        }
      />

      <DesempenhoFilters origens={origens} />

      <AreaRelatorio>
        {/* Os quatro números, com variação contra o período anterior */}
        <StatGroup>
          <Stat
            label="Atribuídos"
            value={kpisCurr.atribuidosCount.toLocaleString("pt-BR")}
            hint="atribuídos no período"
            delta={
              comparavel && kpisPrev
                ? variacaoStat(pctDelta(kpisCurr.atribuidosCount, kpisPrev.atribuidosCount))
                : undefined
            }
          />
          <Stat
            label="Pipeline ativo"
            value={kpisCurr.pipelineCount.toLocaleString("pt-BR")}
            hint={`${formatBrlShort(kpisCurr.pipelineValorCentavos)} buscados`}
          />
          <Stat
            label="Fechamentos"
            value={kpisCurr.fechadosCount.toLocaleString("pt-BR")}
            hint={
              canSeeFinancial
                ? `${formatBrlShort(kpisCurr.fechadosValorLiberadoCentavos)} liberados · ${formatBrlShort(kpisCurr.fechadosComissaoCentavos)} de comissão`
                : "no período"
            }
            delta={
              comparavel && kpisPrev
                ? variacaoStat(pctDelta(kpisCurr.fechadosCount, kpisPrev.fechadosCount))
                : undefined
            }
          />
          <Stat
            label="Conversão"
            value={`${(taxaCurr * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`}
            hint="de atribuídos a fechados no período"
            delta={
              comparavel
                ? variacaoStat(pointsDelta(taxaCurr * 100, taxaPrev * 100), { sufixo: " pts" })
                : undefined
            }
          />
        </StatGroup>

        {/* Saúde da carteira: o número e o "Ver lista" contam os mesmos leads */}
        <SaudeCards
          semContato={saude.esfriando}
          primeiroContatoAtrasado={saude.slaAtrasado}
          aguardandoAcao={saude.aguardandoAcao}
          consultorId={consultorVisualizadoId}
        />

        {/* Disciplina de follow-up (playbook executável) */}
        <DisciplinaFollowupCard data={disciplina} />

        {semMovimento ? (
          <EmptyState
            title="Sem atividade neste período"
            description={
              consultorVisualizadoId === user.id
                ? "Você ainda não recebeu leads no período selecionado."
                : `${consultorVisualizado.nome} não recebeu leads no período selecionado.`
            }
          />
        ) : (
          <>
            <div className="grid gap-6 lg:grid-cols-2">
              <ConversionFunnel stages={conversionRates} />
              <VolumePorDiaChart rows={volume} />
            </div>

            <OrigemROITable rows={origemRoi} hideValor={hideValor} />

            {/* Histórico de fechamentos (só admin vê valores) */}
            {historico.length > 0 && (
              <HistoricoFechamentos rows={historico} hideValor={hideValor} />
            )}

            {/* Carteira por etapa: só o admin, vendo a si ou a outra pessoa */}
            {canSeeFinancial && (
              <PipelinePorEtapa
                etapas={agruparPorEtapa(leadsAtivos, statuses)}
                consultorId={consultorVisualizadoId}
              />
            )}
          </>
        )}
      </AreaRelatorio>
    </TransicaoFiltros>
  );
}
