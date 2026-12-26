import { redirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";

import { ReceitaMensalExec } from "@/components/relatorios/charts/receita-mensal-exec";
import { ComparativoPeriodos } from "@/components/relatorios/comparativo-periodos";
import { DistribuicaoCards } from "@/components/relatorios/distribuicao-cards";
import { ExecFilters } from "@/components/relatorios/exec-filters";
import { Sparkline } from "@/components/relatorios/sparkline";
import { renderSection } from "@/components/relatorios/render-section";
import {
  AreaRelatorio,
  TransicaoFiltros,
} from "@/components/relatorios/transicao-filtros";
import { PercentisTempo } from "@/components/relatorios/percentis-tempo";
import { PipelineEmReais } from "@/components/relatorios/pipeline-em-reais";
import { ProjecaoMesCard } from "@/components/relatorios/projecao-mes";
import { TopOrigens } from "@/components/relatorios/top-origens";
import { logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { formatBrlShort } from "@/lib/formatters/currency";
import type { Produto } from "@/lib/produtos";
import {
  comparisonPeriod,
  isComparisonReliable,
  pctDelta,
  pointsDelta,
} from "@/lib/reports/comparativos";
import { periodFromFilters, type PeriodRange } from "@/lib/reports/period";
import {
  fetchComparativoPeriodos,
  fetchDistribuicoes,
  fetchKpis,
  fetchPipelineEmReais,
  fetchProjecaoMes,
  fetchReceitaMensal,
  fetchSalesMetrics,
  fetchSparkRevenue,
  fetchTempoPercentis,
  fetchTopOrigensDetalhadas,
} from "@/lib/reports/queries";
import {
  COMPARACAO_LABEL,
  reportFiltersSchema,
  type ComparacaoMode,
  type ReportFilters as RFilters,
} from "@/lib/validators/report";
import { PageHeader } from "@/components/shared/page-header";
import { RelatoriosSections } from "@/components/shared/secoes";
import { Stat, StatGroup } from "@/components/shared/stat";
import { Skeleton } from "@/components/ui/skeleton";
import { variacaoStat } from "@/lib/reports/variacao";

// `force-dynamic` removido: dynamic naturalmente via cookies + searchParams.
export const revalidate = 60;
// 90s — ver comentário equivalente em /relatorios.
export const maxDuration = 90;

const ROTA = "/admin/painel-executivo";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PainelExecutivoPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  const raw = await searchParams;
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") flat[k] = v;
    else if (Array.isArray(v) && v.length > 0) flat[k] = v[0]!;
  }
  const filters = reportFiltersSchema.parse({
    ...flat,
    periodo: flat.periodo ?? "mes_atual",
  });
  const period = periodFromFilters(filters);
  const compMode: ComparacaoMode = filters.comparar;
  const compPeriod = comparisonPeriod(period, compMode);
  // Cada seção é um Suspense com `key` dos filtros: trocar um filtro remonta
  // as seções, que mostram o próprio skeleton e aparecem conforme ficam
  // prontas — em vez da página inteira esperar a seção mais lenta.
  const chave = JSON.stringify(filters);

  // Tier 1 vazio: só auth + parse de filtros (rápidos). TUDO que vem do banco
  // sobe em Suspense abaixo, inclusive os KPIs do topo. Antes, 5 queries
  // paralelas mas cada uma com 5+ sub-queries seriais somavam >60s e
  // estouravam maxDuration → 504 GATEWAY_TIMEOUT na página inteira.

  after(() =>
    logAction(null, user.id, "relatorio_acessado", "relatorio", null, {
      tipo: "executivo",
      periodo: period.preset,
      comparar: compMode,
    }),
  );

  return (
    <TransicaoFiltros>
      <PageHeader title="Painel executivo" tabs={<RelatoriosSections />} />

      <ExecFilters />

      <AreaRelatorio>
        {/* Números estratégicos — Suspense próprio pra não travar o resto da
            página caso alguma das queries internas demore. */}
        <Suspense key={`${chave}:1`} fallback={<KpisSkeleton />}>
          <KpisSection
            filters={filters}
            period={period}
            compPeriod={compPeriod}
          />
        </Suspense>

        {/* === Tier 2 (streaming) — cada seção pesada em Suspense isolado. === */}

        <div className="grid gap-6 lg:grid-cols-2">
          <Suspense key={`${chave}:2`} fallback={<SectionSkeleton h={420} />}>
            <ReceitaMensalSection filters={filters} />
          </Suspense>
          <Suspense key={`${chave}:3`} fallback={<SectionSkeleton h={420} />}>
            <ProjecaoSection produto={filters.produto} />
          </Suspense>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Suspense key={`${chave}:8`} fallback={<SectionSkeleton h={280} />}>
            <PipelineSection produto={filters.produto} />
          </Suspense>
          <Suspense key={`${chave}:4`} fallback={<SectionSkeleton h={280} />}>
            <PercentisSection period={period} produto={filters.produto} />
          </Suspense>
        </div>

        {compMode !== "sem" && compPeriod && (
          <Suspense key={`${chave}:5`} fallback={<SectionSkeleton h={280} />}>
            <ComparativoSection
              filters={filters}
              period={period}
              compPeriod={compPeriod}
              compMode={compMode}
            />
          </Suspense>
        )}

        <Suspense key={`${chave}:6`} fallback={<SectionSkeleton h={300} />}>
          <DistribuicoesSection filters={filters} period={period} />
        </Suspense>

        <Suspense key={`${chave}:7`} fallback={<SectionSkeleton h={300} />}>
          <TopOrigensSection period={period} produto={filters.produto} />
        </Suspense>
      </AreaRelatorio>
    </TransicaoFiltros>
  );
}

// ============================================================================
// Server Components de seção — cada um faz seu próprio fetch.
// Falhas isoladas via Suspense; a página nunca derruba inteira.
// ============================================================================

function SectionSkeleton({ h }: { h: number }) {
  return <Skeleton className="rounded-xl" style={{ height: h }} aria-hidden />;
}

function KpisSkeleton() {
  return <Skeleton className="h-[92px] rounded-xl" aria-hidden />;
}

async function KpisSection({
  filters,
  period,
  compPeriod,
}: {
  filters: RFilters;
  period: PeriodRange;
  compPeriod: PeriodRange | null;
}) {
  return renderSection(ROTA, "Números do painel", async () => {
    // Tudo que os 4 números do topo precisam, em paralelo. Com fetchKpis
    // e fetchSalesMetrics paralelizadas internamente, esta seção
    // termina rápido mesmo em pico.
    const [kpisCurr, kpisPrev, salesCurr, salesPrev, spark] = await Promise.all([
      fetchKpis(filters, period),
      compPeriod ? fetchKpis(filters, compPeriod) : Promise.resolve(null),
      fetchSalesMetrics(filters, period),
      compPeriod
        ? fetchSalesMetrics(filters, compPeriod)
        : Promise.resolve(null),
      fetchSparkRevenue(6, filters.produto),
    ]);

    // Esconde a variação quando a janela de comparação não tem volume
    // suficiente pra ser confiável (períodos longos caem antes da operação
    // existir).
    const comparavel = isComparisonReliable(kpisPrev?.leadsNovosCount);
    const contra = compPeriod ? `vs ${compPeriod.label.toLowerCase()}` : undefined;

    return (
      <StatGroup>
        <Stat
          label="Receita realizada"
          value={formatBrlShort(kpisCurr.fechadosComissaoCentavos)}
          delta={
            comparavel && kpisPrev
              ? variacaoStat(
                  pctDelta(
                    kpisCurr.fechadosComissaoCentavos,
                    kpisPrev.fechadosComissaoCentavos,
                  ),
                )
              : undefined
          }
          hint={<HintComTendencia texto={contra} spark={spark.comissao} />}
        />
        <Stat
          label="Volume liberado"
          value={formatBrlShort(kpisCurr.fechadosValorLiberadoCentavos)}
          delta={
            comparavel && kpisPrev
              ? variacaoStat(
                  pctDelta(
                    kpisCurr.fechadosValorLiberadoCentavos,
                    kpisPrev.fechadosValorLiberadoCentavos,
                  ),
                )
              : undefined
          }
          hint={<HintComTendencia texto={contra} spark={spark.liberado} />}
        />
        <Stat
          label="Ticket médio"
          value={
            salesCurr.avgDealSizeCentavos > 0
              ? formatBrlShort(salesCurr.avgDealSizeCentavos)
              : "—"
          }
          delta={
            comparavel && salesPrev
              ? variacaoStat(
                  pctDelta(salesCurr.avgDealSizeCentavos, salesPrev.avgDealSizeCentavos),
                )
              : undefined
          }
          hint={<HintComTendencia texto={contra} spark={spark.ticketMedio} />}
        />
        <Stat
          label="Ciclo de venda"
          value={
            salesCurr.avgSalesCycleDays != null
              ? `${salesCurr.avgSalesCycleDays.toFixed(0)} dias`
              : "—"
          }
          delta={
            comparavel &&
            salesPrev &&
            salesPrev.avgSalesCycleDays &&
            salesCurr.avgSalesCycleDays
              ? // Ciclo menor é melhor: a queda aparece em verde.
                variacaoStat(
                  pointsDelta(salesCurr.avgSalesCycleDays, salesPrev.avgSalesCycleDays),
                  { sufixo: " dias", casas: 0, menorEMelhor: true },
                )
              : undefined
          }
          hint={<HintComTendencia texto="menor é melhor" spark={spark.cicloMedio} />}
        />
      </StatGroup>
    );
  });
}

/** Linha de apoio do número: com o que se compara e a linha dos últimos meses. */
function HintComTendencia({
  texto,
  spark,
}: {
  texto?: string;
  spark?: { valor: number }[];
}) {
  return (
    <>
      <span className="min-w-0 truncate">{texto}</span>
      {spark && spark.length >= 2 && (
        <Sparkline points={spark} width={56} height={18} className="ml-auto shrink-0" />
      )}
    </>
  );
}

async function ReceitaMensalSection({ filters }: { filters: RFilters }) {
  return renderSection(ROTA, "Receita mensal", async () => {
    const rows = await fetchReceitaMensal(filters);
    return <ReceitaMensalExec rows={rows} />;
  });
}

async function PipelineSection({ produto }: { produto?: Produto }) {
  return renderSection(ROTA, "Pipeline em R$", async () => {
    const rows = await fetchPipelineEmReais(produto);
    return <PipelineEmReais rows={rows} />;
  });
}

async function ProjecaoSection({ produto }: { produto?: Produto }) {
  return renderSection(ROTA, "Projeção do mês", async () => {
    const proj = await fetchProjecaoMes(produto);
    return <ProjecaoMesCard proj={proj} />;
  });
}

async function PercentisSection({
  period,
  produto,
}: {
  period: PeriodRange;
  produto?: Produto;
}) {
  return renderSection(ROTA, "Percentis de tempo", async () => {
    const rows = await fetchTempoPercentis(period, produto);
    return <PercentisTempo rows={rows} />;
  });
}

async function ComparativoSection({
  filters,
  period,
  compPeriod,
  compMode,
}: {
  filters: RFilters;
  period: PeriodRange;
  compPeriod: PeriodRange;
  compMode: ComparacaoMode;
}) {
  return renderSection(ROTA, "Comparativo de períodos", async () => {
    // fetchKpis já roda nos números do topo com os mesmos argumentos: sai do cache.
    const [rows, kpisPrev] = await Promise.all([
      fetchComparativoPeriodos(filters, period, compPeriod),
      fetchKpis(filters, compPeriod),
    ]);
    if (rows.length === 0) return null;
    return (
      <ComparativoPeriodos
        rows={rows}
        comparisonLabel={COMPARACAO_LABEL[compMode]}
        comparavel={isComparisonReliable(kpisPrev.leadsNovosCount)}
      />
    );
  });
}

async function DistribuicoesSection({
  filters,
  period,
}: {
  filters: RFilters;
  period: PeriodRange;
}) {
  return renderSection(ROTA, "Distribuições", async () => {
    const distrib = await fetchDistribuicoes(filters, period);
    return <DistribuicaoCards data={distrib} />;
  });
}

async function TopOrigensSection({
  period,
  produto,
}: {
  period: PeriodRange;
  produto?: Produto;
}) {
  return renderSection(ROTA, "Top origens", async () => {
    const rows = await fetchTopOrigensDetalhadas(period, 10, produto);
    return <TopOrigens rows={rows} />;
  });
}
