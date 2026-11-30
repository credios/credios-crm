"use client";

import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";

/**
 * Erro de uma seção de relatório: uma linha, com "Tentar de novo" que refaz só
 * a busca da página (sem pedir para recarregar à mão).
 */
export function SectionError({ title }: { title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm"
    >
      <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden />
      <p className="min-w-0 flex-1">
        Não foi possível carregar <strong className="font-medium">{title}</strong>.
      </p>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        {pending ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <RefreshCw className="size-3.5" />
        )}
        Tentar de novo
      </Button>
    </div>
  );
}
