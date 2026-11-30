"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";

/**
 * Falha ao carregar uma seção da ficha (plano de design, 5.19): diz o que não
 * carregou e refaz só a página atual, sem recarregar o navegador.
 */
export function SecaoErro({ o_que }: { o_que: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <p role="alert" className="text-sm text-fg-secondary">
      Não foi possível carregar {o_que}.{" "}
      <Button
        variant="link"
        className="h-auto p-0"
        disabled={pending}
        aria-busy={pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        {pending ? "Tentando…" : "Tentar de novo"}
      </Button>
    </p>
  );
}
