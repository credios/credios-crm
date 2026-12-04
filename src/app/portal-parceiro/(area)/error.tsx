"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

// Erro inesperado na área logada: mensagem em português, tentar de novo e um
// contato — em vez da tela genérica do Next.
export default function ErroPortal({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error("[portal-parceiro] erro:", error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
      <h1 className="text-xl font-semibold">Não conseguimos carregar esta página</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        Foi uma falha nossa, não do que você fez. Tente de novo em alguns segundos. Se continuar,
        escreva para{" "}
        <a href="mailto:parceiros@credios.com.br" className="text-primary hover:underline">
          parceiros@credios.com.br
        </a>
        {error.digest ? ` e informe o código ${error.digest}` : ""}.
      </p>
      <Button onClick={() => unstable_retry()} className="h-11 sm:h-9">
        Tentar de novo
      </Button>
    </div>
  );
}
