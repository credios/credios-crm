"use client";

import { ChevronDown, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Money } from "@/components/shared/money";
import { Button } from "@/components/ui/button";
import type { SolicitacaoScorePendente } from "@/lib/minha-mesa/queries";
import { cn } from "@/lib/utils";

// Pendência do ADMIN: pedidos de consulta de score feitos pelos consultores (a
// consulta é paga — só o admin executa). Uma linha no trilho que abre a lista;
// aprovar consulta na hora (com dedup de 30 dias) e o score aparece no lead.

type Props = { items: SolicitacaoScorePendente[] };

const FMT = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export function LinhaSolicitacoesScore({ items }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [aberta, setAberta] = useState(false);
  const [resolvidas, setResolvidas] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<string | null>(null);

  const visiveis = items.filter((i) => !resolvidas.has(i.id));
  if (visiveis.length === 0) return null;

  async function resolver(id: string, acao: "aprovar" | "recusar") {
    setPending(`${id}:${acao}`);
    const res = await fetch(`/api/score/solicitacoes/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ acao }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    setPending(null);
    if (!res.ok) {
      toast.error(
        acao === "aprovar"
          ? "Não foi possível consultar o score."
          : "Não foi possível recusar a solicitação.",
        { description: json.error ?? "Tente de novo." },
      );
      return;
    }
    toast.success(acao === "aprovar" ? "Aprovado — score consultado." : "Solicitação recusada.");
    setResolvidas((prev) => new Set(prev).add(id));
    startTransition(() => router.refresh());
  }

  return (
    <div>
      <button
        type="button"
        aria-expanded={aberta}
        onClick={() => setAberta((v) => !v)}
        className="-mx-2 flex h-8 w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-md px-2 text-sm hover:bg-hover"
      >
        <span className="text-fg-primary">Solicitações de score</span>
        <span className="flex items-center gap-1 text-fg-secondary">
          <span className="font-medium tabular-nums text-fg-primary">{visiveis.length}</span>
          <ChevronDown className={cn("size-3.5 transition-transform", aberta && "rotate-180")} />
        </span>
      </button>

      {aberta && (
        <ul className="mb-1 space-y-2 border-l border-line-subtle pl-3">
          {visiveis.map((s) => (
            <li key={s.id} className="space-y-1.5 py-1">
              <div className="flex items-baseline justify-between gap-2">
                <Link
                  href={`/leads/${s.leadId}`}
                  prefetch={false}
                  className="min-w-0 truncate text-sm font-medium text-fg-primary hover:underline"
                >
                  {s.leadNome}
                </Link>
                <Money centavos={s.valorCreditoCentavos} className="shrink-0 text-xs text-fg-secondary" />
              </div>
              <p className="text-xs text-fg-tertiary">
                Solicitação de {s.solicitanteNome} · {FMT.format(s.criadoEm)} · consulta paga
              </p>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="tonal"
                  disabled={!!pending}
                  onClick={() => void resolver(s.id, "aprovar")}
                >
                  {pending === `${s.id}:aprovar` && <Loader2 className="animate-spin" />}
                  Aprovar e consultar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!!pending}
                  onClick={() => void resolver(s.id, "recusar")}
                >
                  {pending === `${s.id}:recusar` && <Loader2 className="animate-spin" />}
                  Recusar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
