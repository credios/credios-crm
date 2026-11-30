import { redirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";

import { QualidadeDadosBanner } from "@/components/relatorios/qualidade-dados";

import { AtualizarRelatorios } from "@/components/relatorios/atualizar-relatorios";
import { ConversionFunnel } from "@/components/relatorios/charts/conversion-funnel";
import { LossReasonsChart } from "@/components/relatorios/charts/loss-reasons";
import { OrigemROITable } from "@/components/relatorios/charts/origem-roi";
import { PerformanceConsultoresTable } from "@/components/relatorios/charts/performance-consultores";
import { PerformanceUfTable } from "@/components/relatorios/charts/performance-uf";
import { PipelineStatusChart } from "@/components/relatorios/charts/pipeline-status";
import { TempoMedioChart } from "@/components/relatorios/charts/tempo-medio";
import { VolumePorDiaChart } from "@/components/relatorios/charts/volume-por-dia";
import { DistribuicaoCards } from "@/components/relatorios/distribuicao-cards";
import { MqlSqlFunil } from "@/components/relatorios/mql-sql-funil";
import { ReportFilters } from "@/components/relatorios/report-filters";
import {
  AreaRelatorio,
  TransicaoFiltros,
} from "@/components/relatorios/transicao-filtros";
import { renderSection } from "@/components/relatorios/render-section";
import { logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdminOrGerente } from "@/lib/auth/permissions";
import { formatBrlShort } from "@/lib/formatters/currency";
import {
  comparisonPeriod,
  isComparisonReliable,
  pctDelta,
  pointsDelta,
} from "@/lib/reports/comparativos";
import { periodFromFilters, type PeriodRange } from "@/lib/reports/period";
import {
  fetchConsultoresAtivos,
  fetchConversionRates,
  fetchDistribuicoes,
  fetchEsfriandoGlobal,
  fetchKpis,
  fetchLossReasons,
  fetchMqlSql,
  fetchMqlSqlPorOrigem,
  fetchOrigemROI,
  fetchOrigensDistintas,
  fetchPerformanceConsultores,
  fetchPerformancePorUf,
  fetchPipelineAtivoPorStatus,
  fetchRelatoriosAtualizadosEm,
  fetchSlaCompliance,
  fetchTempoMedioPorStatus,
  fetchUfsDistintas,
  fetchLeadsDadosAtipicos,
  fetchVolumePorDia,
} from "@/lib/reports/queries";
import {
  reportFiltersSchema,
  type ReportFilters as RFilters,
} from "@/lib/validators/report";
import { PageHeader } from "@/components/shared/page-header";
import { RelatoriosSections } from "@/components/shared/secoes";
import { Stat, StatGroup } from "@/components/shared/stat";
import { Skeleton } from "@/components/ui/skeleton";
import { variacaoStat } from "@/lib/reports/variacao";

// `force-dynamic` removido: a página já é dinâmica por usar cookies (auth)
// e searchParams. Sem ele, o Next aplica o `revalidate = 60` ao Data Cache
// dos fetches/queries cacheados (ver unstable_cache em queries.ts).
export const revalidate = 60;
// 90s — dá folga pras seções pesadas (Distribuições, Comparativo) terminarem
// quando o cache estiver frio. Suspenses individuais cortam em 25s próprio.
export const maxDuration = 90;

const ROTA = "/relatorios";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function RelatoriosPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");

  // Gate: consultor não acessa /relatorios.
  if (user.perfil === "consultor") {
    redirect("/sem-permissao");
  }

  const raw = await searchParams;
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") flat[k] = v;
    else if (Array.isArray(v) && v.length > 0) flat[k] = v[0]!;
  }
  const filters = reportFiltersSchema.parse(flat);
  const period = periodFromFilters(filters);
  const compPeriod = comparisonPeriod(period, "anterior_equivalente");
  // Cada seção é um Suspense com `key` dos filtros: trocar um filtro remonta
  // as seções, que mostram o próprio skeleton e aparecem conforme ficam
  // prontas — em vez da página inteira esperar a seção mais lenta.
  const chave = JSON.stringify(filters);

  const isMarketing = user.perfil === "marketing";
  // R$ liberado: admin e marketing (marketing atribui ticket fechado à campanha
  // de origem). gerente/consultor veem pipeline + R$ buscado, mas não o fechado.
  // Comissão continua exclusiva de admin (não aparece nesta tela).
  const canSeeLiberado = user.perfil === "admin" || isMarketing;
  const hideFinancial = !canSeeLiberado;
  const isAdminGerente = isAdminOrGerente(user);

  // Tier 1 vazio: só auth + parse de filtros (rápidos). Todo dado de banco
  // sobe em Suspense abaixo, inclusive os KPIs do topo e os filtros — antes,
  // se UMA das 5 queries de Tier 1 travasse, a página inteira ficava esperando
  // o maxDuration (60s) e voltava 504. Agora o layout aparece imediatamente.

  // Audit não-crítico (page view): após response (after de next/server).
  after(() =>
    logAction(null, user.id, "relatorio_acessado", "relatorio", null, {
      tipo: "gerencial",
      periodo: period.preset,
    }),
  );

  return (
    <TransicaoFiltros>
      <PageHeader
        title="Relatórios"
        tabs={<RelatoriosSections />}
        actions={
          <Suspense fallback={null}>
            <AtualizacaoSection />
          </Suspense>
        }
      />

      <Suspense fallback={<FiltersSkeleton />}>
        <FiltersSection />
      </Suspense>

      <AreaRelatorio>
        {isAdminGerente && (
          <Suspense key={`${chave}:1`} fallback={null}>
            <QualidadeDadosSection period={period} />
          </Suspense>
        )}

        <Suspense key={`${chave}:2`} fallback={<KpisSkeleton />}>
          <KpisSection
            filters={filters}
            period={period}
            compPeriod={compPeriod}
            canSeeLiberado={canSeeLiberado}
          />
        </Suspense>

        {/* === Tier 2 (streaming) — cada Suspense renderiza independente. ===
            Uma query lenta/falha numa seção não derruba a página inteira;
            enquanto resolve, o usuário vê o skeleton da seção e o resto da
            página já interativa. Os gráficos ficam em grade de 2 colunas; só
            tabela larga ocupa a linha inteira. */}

        <div className="grid gap-6 lg:grid-cols-2">
          <Suspense key={`${chave}:3`} fallback={<SectionSkeleton h={340} />}>
            <FunilSection filters={filters} period={period} />
          </Suspense>
          <Suspense key={`${chave}:5`} fallback={<SectionSkeleton h={340} />}>
            <VolumeSection filters={filters} period={period} />
          </Suspense>
        </div>

        <Suspense key={`${chave}:4`} fallback={<SectionSkeleton h={320} />}>
          <MqlSqlSection
            filters={filters}
            period={period}
            compPeriod={compPeriod}
          />
        </Suspense>

        <Suspense key={`${chave}:6`} fallback={<SectionSkeleton h={320} />}>
          <PipelinePerdasSection
            filters={filters}
            period={period}
            hideFinancial={hideFinancial}
          />
        </Suspense>

        <Suspense key={`${chave}:7`} fallback={<SectionSkeleton h={260} />}>
          <OrigemSection
            filters={filters}
            period={period}
            hideFinancial={hideFinancial}
          />
        </Suspense>

        <Suspense key={`${chave}:8`} fallback={<SectionSkeleton h={300} />}>
          <DistribuicoesSection filters={filters} period={period} />
        </Suspense>

        <Suspense key={`${chave}:9`} fallback={<SectionSkeleton h={280} />}>
          <ConsultoresUfSection
            filters={filters}
            period={period}
            hideFinancial={hideFinancial}
            comConsultores={isAdminGerente}
          />
        </Suspense>

        <Suspense key={`${chave}:10`} fallback={<SectionSkeleton h={320} />}>
          <SaudeOperacionalSection filters={filters} period={period} />
        </Suspense>
      </AreaRelatorio>
    </TransicaoFiltros>
  );
}

// ============================================================================
// Server Components de seção — cada um faz seu próprio fetch e renderiza.
// Mantidos no mesmo arquivo pra coesão (são pequenos e específicos da page).
// ============================================================================

function SectionSkeleton({ h }: { h: number }) {
  return <Skeleton className="rounded-xl" style={{ height: h }} aria-hidden />;
}

function FiltersSkeleton() {
  return <Skeleton className="mb-3 h-8 w-96 max-w-full rounded-lg" aria-hidden />;
}

async function AtualizacaoSection() {
  return <AtualizarRelatorios atualizadoEm={await fetchRelatoriosAtualizadosEm()} />;
}

async function FiltersSection() {
  return renderSection(ROTA, "Filtros", async () => {
    // 3 listas pequenas em paralelo (cacheadas via unstable_cache nas queries).
    const [consultores, origens, ufs] = await Promise.all([
      fetchConsultoresAtivos(),
      fetchOrigensDistintas(),
      fetchUfsDistintas(),
    ]);
    return (
      <ReportFilters consultores={consultores} origens={origens} ufs={ufs} />
    );
  });
}

function KpisSkeleton() {
  return <Skeleton className="h-[92px] rounded-xl" aria-hidden />;
}

async function KpisSection({
  filters,
  period,
  compPeriod,
  canSeeLiberado,
}: {
  filters: RFilters;
  period: PeriodRange;
  compPeriod: PeriodRange | null;
  canSeeLiberado: boolean;
}) {
  return renderSection(ROTA, "KPIs principais", async () => {
    const [kpisCurr, kpisPrev] = await Promise.all([
      fetchKpis(filters, period),
      compPeriod ? fetchKpis(filters, compPeriod) : Promise.resolve(null),
    ]);
    const conversaoPct = (kpisCurr.conversaoRolling90d.taxa * 100).toLocaleString("pt-BR", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    // Só mostra variação se a janela de comparação tem volume suficiente.
    // Em períodos longos (90d, ano…) a janela anterior cai antes da operação
    // existir (~1-2 leads) e o % explodia (ex.: +17300%). Ver isComparisonReliable.
    const comparavel = isComparisonReliable(kpisPrev?.leadsNovosCount);
    return (
      <StatGroup>
        <Stat
          label="Leads novos"
          value={kpisCurr.leadsNovosCount.toLocaleString("pt-BR")}
          hint="entradas no período"
          delta={
            comparavel && kpisPrev
              ? variacaoStat(pctDelta(kpisCurr.leadsNovosCount, kpisPrev.leadsNovosCount))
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
            canSeeLiberado
              ? `${formatBrlShort(kpisCurr.fechadosValorLiberadoCentavos)} liberados`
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
          value={`${conversaoPct}%`}
          hint="de novo a fechado, últimos 90 dias"
        />
      </StatGroup>
    );
  });
}

async function FunilSection({
  filters,
  period,
}: {
  filters: RFilters;
  period: PeriodRange;
}) {
  return renderSection(ROTA, "Funil de conversão", async () => {
    const stages = await fetchConversionRates(filters, period);
    return <ConversionFunnel stages={stages} />;
  });
}

async function MqlSqlSection({
  filters,
  period,
  compPeriod,
}: {
  filters: RFilters;
  period: PeriodRange;
  compPeriod: PeriodRange | null;
}) {
  return renderSection(ROTA, "Funil de qualificação", async () => {
    const [resumo, resumoPrev, porOrigem] = await Promise.all([
      fetchMqlSql(filters, period),
      compPeriod ? fetchMqlSql(filters, compPeriod) : Promise.resolve(null),
      fetchMqlSqlPorOrigem(filters, period),
    ]);
    return (
      <MqlSqlFunil
        resumo={resumo}
        resumoPrev={resumoPrev}
        porOrigem={porOrigem}
      />
    );
  });
}

async function VolumeSection({
  filters,
  period,
}: {
  filters: RFilters;
  period: PeriodRange;
}) {
  return renderSection(ROTA, "Leads por dia", async () => {
    const rows = await fetchVolumePorDia(filters, period);
    return (
      <VolumePorDiaChart
        rows={rows}
        initialCanal={filters.canal ?? undefined}
        initialExcluirDesq={filters.excluirDesq ?? false}
      />
    );
  });
}

async function PipelinePerdasSection({
  filters,
  period,
  hideFinancial,
}: {
  filters: RFilters;
  period: PeriodRange;
  hideFinancial: boolean;
}) {
  return renderSection(ROTA, "Pipeline e motivos de perda", async () => {
    const [pipeline, lossReasons] = await Promise.all([
      fetchPipelineAtivoPorStatus(filters),
      fetchLossReasons(filters, period),
    ]);
    return (
      <div className="grid gap-6 lg:grid-cols-2">
        <PipelineStatusChart rows={pipeline} hideValue={hideFinancial} />
        <LossReasonsChart rows={lossReasons} />
      </div>
    );
  });
}

async function OrigemSection({
  filters,
  period,
  hideFinancial,
}: {
  filters: RFilters;
  period: PeriodRange;
  hideFinancial: boolean;
}) {
  return renderSection(ROTA, "Desempenho por origem", async () => {
    const origemRoi = await fetchOrigemROI(filters, period);
    return <OrigemROITable rows={origemRoi} hideValor={hideFinancial} />;
  });
}

async function DistribuicoesSection({
  filters,
  period,
}: {
  filters: RFilters;
  period: PeriodRange;
}) {
  return renderSection(ROTA, "Perfil dos leads", async () => {
    const distrib = await fetchDistribuicoes(filters, period);
    return <DistribuicaoCards data={distrib} />;
  });
}

async function ConsultoresUfSection({
  filters,
  period,
  hideFinancial,
  comConsultores,
}: {
  filters: RFilters;
  period: PeriodRange;
  hideFinancial: boolean;
  /** Admin e gerente veem o desempenho por consultor; o marketing não. */
  comConsultores: boolean;
}) {
  return renderSection(ROTA, "Desempenho por consultor e estado", async () => {
    const [consultores, perfUf] = await Promise.all([
      comConsultores
        ? fetchPerformanceConsultores(filters, period)
        : Promise.resolve([]),
      fetchPerformancePorUf(filters, period),
    ]);
    const comTabelaConsultores = comConsultores && consultores.length > 0;
    return (
      <div className="grid gap-6 lg:grid-cols-2">
        {comTabelaConsultores && <PerformanceConsultoresTable rows={consultores} />}
        <div className={comTabelaConsultores ? undefined : "lg:col-span-2"}>
          <PerformanceUfTable rows={perfUf} hideValor={hideFinancial} />
        </div>
      </div>
    );
  });
}

async function SaudeOperacionalSection({
  filters,
  period,
}: {
  filters: RFilters;
  period: PeriodRange;
}) {
  return renderSection(ROTA, "Saúde operacional", async () => {
    // fetchKpis aqui é o MESMO chamado por KpisSection — React.cache
    // (em queries.ts) deduplica dentro do mesmo render request.
    const [slaComp, esfriandoGlobal, tempoMedio, kpis] = await Promise.all([
      fetchSlaCompliance(filters, period),
      fetchEsfriandoGlobal(filters.produto),
      fetchTempoMedioPorStatus(filters, period),
      fetchKpis(filters, period),
    ]);
    const conversaoTaxa = kpis.conversaoRolling90d.taxa;
    const conversaoPct = (conversaoTaxa * 100).toLocaleString("pt-BR", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    const funilSaudavel =
      conversaoTaxa >= 0.15 ? "Sim" : conversaoTaxa >= 0.05 ? "Atenção" : "Crítico";

    return (
      <div className="space-y-6">
        <StatGroup>
          <Stat
            label="1º contato em até 30 min"
            value={`${(slaComp.rate * 100).toFixed(0)}%`}
            delta={
              slaComp.totalAtribuidos > 0
                ? variacaoStat(pointsDelta(slaComp.rate * 100, 80), { sufixo: " pts", casas: 0 })
                : undefined
            }
            hint={
              slaComp.totalAtribuidos > 0
                ? `da meta de 80% · média de ${slaComp.avgPrimeiroContatoMin?.toFixed(0) ?? "—"} min`
                : "nenhum lead atribuído no período"
            }
          />
          <Stat
            label="Sem contato há 5 dias"
            value={esfriandoGlobal.count.toLocaleString("pt-BR")}
            hint="leads ativos sem contato registrado"
          />
          <Stat
            label="Funil saudável?"
            value={funilSaudavel}
            tone={
              funilSaudavel === "Crítico"
                ? "danger"
                : funilSaudavel === "Atenção"
                  ? "warning"
                  : undefined
            }
            hint={`conversão de ${conversaoPct}% · meta de 15% ou mais`}
          />
        </StatGroup>

        <TempoMedioChart rows={tempoMedio} />
      </div>
    );
  });
}

async function QualidadeDadosSection({ period }: { period: PeriodRange }) {
  // Qualidade de dados nunca derruba a página — falhou, some.
  const items = await fetchLeadsDadosAtipicos(period).catch(
    () => [] as Awaited<ReturnType<typeof fetchLeadsDadosAtipicos>>,
  );
  if (items.length === 0) return null;
  return <QualidadeDadosBanner items={items} />;
}
