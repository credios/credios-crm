/**
 * Skeletons compartilhados: placeholders enquanto a página carrega.
 *
 * Seguem a geometria final do plano de design (3.0): linha de tabela de 36 px,
 * cabeçalho de tabela de 32 px, controle de 32 px, grupo de números de 92 px,
 * cartão do kanban de 84 px, ficha com painel de 344 px. Assim a página não
 * "pula" quando o conteúdo chega.
 *
 *  - `animate-pulse` vem do `Skeleton` (único, discreto);
 *  - só formas: nenhum texto nem ícone;
 *  - quem usa envolve com `role="status"` e `aria-label` (loading.tsx).
 */

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// ============================================================================
// Bloco genérico
// ============================================================================

export function SkeletonBlock({
  className,
  ...rest
}: React.ComponentProps<"div">) {
  return <Skeleton className={cn("h-4 w-full", className)} {...rest} />;
}

/** Cabeçalho de página: título de 32 px e, às vezes, as abas de seção (36 px). */
function SkeletonCabecalho({ abas = false }: { abas?: boolean }) {
  return (
    <div className="mb-4 space-y-3">
      <Skeleton className="h-8 w-40" />
      {abas && <Skeleton className="h-9 w-full max-w-md" />}
    </div>
  );
}

/** Barra de ferramentas: controles de 32 px. */
function SkeletonFiltros({ n = 4 }: { n?: number }) {
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {Array.from({ length: n }).map((_, i) => (
        <Skeleton key={i} className="h-8 w-28" />
      ))}
    </div>
  );
}

// ============================================================================
// Lista de leads (tabela no computador, cartões no celular)
// ============================================================================

export function SkeletonLeadList({ rows = 12 }: { rows?: number }) {
  return (
    <div>
      <SkeletonCabecalho abas />
      <SkeletonFiltros n={4} />

      {/* Tabela: cabeçalho de 32 px e linhas de 36 px */}
      <div className="hidden overflow-hidden rounded-xl border border-line bg-card md:block">
        <div className="flex h-8 items-center border-b border-line bg-sunken px-3">
          <Skeleton className="h-3 w-24" />
        </div>
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex h-9 items-center gap-4 border-b border-line-subtle px-3 last:border-b-0"
          >
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </div>

      {/* Cartões do celular */}
      <ul className="space-y-2 md:hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <li key={i} className="space-y-2 rounded-xl border border-line bg-card p-3">
            <div className="flex items-start justify-between gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-5 w-16" />
            </div>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-40" />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ============================================================================
// Ficha do lead: cabeçalho + painel de dados (344 px) + abas
// ============================================================================

export function SkeletonLeadDetail() {
  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-8 w-32" />
        <Skeleton className="ml-auto h-8 w-28" />
      </div>
      <Skeleton className="mb-6 h-14 w-full" />
      <div className="grid gap-8 lg:grid-cols-[344px_minmax(0,1fr)]">
        <div className="space-y-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <SkeletonSecao key={i} campos={5} />
          ))}
        </div>
        <div className="space-y-4">
          <Skeleton className="h-9 w-full" />
          <SkeletonTimeline items={5} />
        </div>
      </div>
    </div>
  );
}

/** Seção de dados do painel: título e linhas de 28 px (rótulo e valor). */
function SkeletonSecao({ campos = 4 }: { campos?: number }) {
  return (
    <div className="space-y-2">
      <Skeleton className="h-4 w-28" />
      {Array.from({ length: campos }).map((_, i) => (
        <div key={i} className="flex h-7 items-center gap-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-4 flex-1" />
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// Histórico (timeline)
// ============================================================================

export function SkeletonTimeline({ items = 5 }: { items?: number }) {
  return (
    <ul className="space-y-4">
      {Array.from({ length: items }).map((_, i) => (
        <li key={i} className="flex gap-3">
          <Skeleton className="mt-1 size-3 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-4 w-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ============================================================================
// Bancos do lead
// ============================================================================

export function SkeletonLeadBancos() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-4 w-44" />
      {Array.from({ length: 2 }).map((_, i) => (
        <div
          key={i}
          className="flex h-9 items-center justify-between gap-3 border-t border-line-subtle"
        >
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-5 w-24" />
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// Relatórios: filtros, grupo de números (92 px) e gráficos
// ============================================================================

export function SkeletonRelatorios() {
  return (
    <div>
      <SkeletonCabecalho abas />
      <SkeletonFiltros n={5} />

      {/* Números: um grupo só, de 92 px */}
      <Skeleton className="mb-6 h-[92px] w-full rounded-xl" />

      {/* Gráficos, em duas colunas */}
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-3 rounded-xl border border-line bg-card p-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-[260px] w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// Kanban: colunas de 222 a 272 px e cartões de 84 px
// ============================================================================

export function SkeletonKanban({
  columns = 6,
  cardsPerColumn = 4,
}: {
  columns?: number;
  cardsPerColumn?: number;
}) {
  return (
    <div>
      <SkeletonCabecalho abas />
      <SkeletonFiltros n={4} />
      <div className="overflow-x-auto pb-2">
        <div className="flex min-h-[60vh] gap-3">
          {Array.from({ length: columns }).map((_, c) => (
            <div key={c} className="w-[248px] shrink-0 rounded-lg bg-sunken p-1.5">
              <div className="flex h-8 items-center px-1.5">
                <Skeleton className="h-4 w-24" />
              </div>
              <div className="space-y-1.5">
                {Array.from({ length: cardsPerColumn }).map((_, i) => (
                  <Skeleton key={i} className="h-[84px] w-full rounded-lg" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
