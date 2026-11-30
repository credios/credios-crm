import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div role="status" aria-label="Carregando os leads sem dono">
      <div className="mb-4 flex min-h-8 items-center gap-3">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-5 w-8" />
      </div>
      <Skeleton className="mb-3 h-8 w-80" />
      <div className="divide-y divide-line-subtle overflow-hidden rounded-xl border border-line">
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full rounded-none" />
        ))}
      </div>
    </div>
  );
}
