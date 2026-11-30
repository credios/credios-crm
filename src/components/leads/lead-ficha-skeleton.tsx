import { Skeleton } from "@/components/ui/skeleton";

// Esqueletos da ficha com a geometria final (plano de design, 5.17): faixa 1 de
// 52 px, destaques, "Próximo passo" de 52 px, painel de 344 px e abas.

export function CabecalhoSkeleton() {
  return (
    <div aria-hidden>
      <div className="flex h-[52px] items-center gap-3 border-b border-line-subtle">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-6 w-36" />
        <div className="ml-auto hidden gap-2 md:flex">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-36" />
          <Skeleton className="size-8" />
        </div>
      </div>
      <div className="hidden gap-10 py-3 md:flex">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-4 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProximoPassoSkeleton() {
  return <Skeleton aria-hidden className="h-[52px] w-full rounded-lg" />;
}

export function CorpoSkeleton() {
  return (
    <div aria-hidden className="space-y-4">
      <ProximoPassoSkeleton />
      <div className="grid gap-6 min-[1100px]:grid-cols-[344px_minmax(0,1fr)]">
        <div className="hidden space-y-5 min-[1100px]:block">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-28" />
              {Array.from({ length: 3 }).map((_, j) => (
                <Skeleton key={j} className="h-5 w-full" />
              ))}
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <Skeleton className="h-9 w-80" />
          <Skeleton className="h-[96px] w-full rounded-lg" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="size-6 shrink-0 rounded-full" />
              <div className="flex-1 space-y-1.5 pt-0.5">
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-3 w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function FichaSkeleton() {
  return (
    <div role="status" aria-label="Carregando lead">
      <CabecalhoSkeleton />
      <CorpoSkeleton />
    </div>
  );
}

/** Bloco de uma aba (Conversa, Crédito, Documentos) enquanto carrega. */
export function AbaSkeleton() {
  return (
    <div aria-hidden className="space-y-3">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}
