import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div role="status" aria-label="Carregando a minha mesa">
      <div className="mb-4 flex min-h-8 items-center justify-between gap-3">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-8 w-56" />
      </div>
      <Skeleton className="mb-6 h-14 w-full rounded-xl" />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 min-[1280px]:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          {[3, 5].map((linhas, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-5 w-24" />
              <div className="divide-y divide-line-subtle overflow-hidden rounded-xl border border-line">
                {Array.from({ length: linhas }).map((_, j) => (
                  <Skeleton key={j} className="h-[60px] w-full rounded-none" />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      </div>
    </div>
  );
}
