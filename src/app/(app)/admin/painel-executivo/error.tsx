"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { useEffect } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

export default function PainelExecutivoError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[/admin/painel-executivo] error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center">
      <EmptyState
        icon={<AlertTriangle />}
        title="Não foi possível carregar o painel executivo"
        description="Algo deu errado ao montar a visão estratégica. Tente de novo em alguns segundos. Se continuar, avise quem cuida do sistema."
        action={
          <Button onClick={reset} variant="outline" size="sm">
            <RotateCw className="size-3.5" />
            Tentar de novo
          </Button>
        }
      />
      {error.digest && (
        <p className="text-xs text-fg-tertiary">Código do erro: {error.digest}</p>
      )}
    </div>
  );
}
