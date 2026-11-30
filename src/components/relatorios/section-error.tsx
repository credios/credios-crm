"use client";

import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Erro de uma seção de relatório: uma faixa de uma linha, com "Tentar de novo"
 * que refaz só a busca da página (sem pedir para recarregar à mão).
 */
export function SectionError({ title }: { title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Alert variant="danger" className="flex items-center gap-3 py-1.5">
      <AlertTriangle aria-hidden className="size-4 shrink-0" />
      <AlertTitle className="min-w-0 flex-1 font-normal sm:truncate">
        Não foi possível carregar: {title}.
      </AlertTitle>
      <Button
        variant="outline"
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
    </Alert>
  );
}
