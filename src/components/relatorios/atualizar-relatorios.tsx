"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { carimboDados } from "@/lib/reports/formatacao";

// Carimbo e botão do cabeçalho de /relatorios: os números se renovam sozinhos
// às 9h e às 18h (ver lib/reports/atualizacao.ts); aqui quem precisa de dado do
// minuto força o recálculo.

export function AtualizarRelatorios({ atualizadoEm }: { atualizadoEm: string }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [recarregando, startTransition] = useTransition();
  const pending = enviando || recarregando;

  async function atualizar() {
    setEnviando(true);
    try {
      const res = await fetch("/api/relatorios/atualizar", { method: "POST" });
      if (!res.ok) {
        toast.error("Não foi possível atualizar os relatórios. Tente de novo.");
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      toast.error("Não foi possível atualizar os relatórios. Verifique a conexão e tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-fg-tertiary" title="Os números se atualizam sozinhos às 9h e às 18h">
        {carimboDados(atualizadoEm)}
      </span>
      <Button variant="outline" size="sm" onClick={atualizar} disabled={pending}>
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
        {pending ? "Atualizando…" : "Atualizar"}
      </Button>
    </div>
  );
}
