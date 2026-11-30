"use client";

import { AlertTriangle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CAMPO_LABEL,
  type ValoresSuspeitos,
} from "@/lib/leads/valores-suspeitos";

type Acao = "aceitar" | "manter";

type Props = {
  leadId: string;
  valoresSuspeitos: ValoresSuspeitos;
};

/** Formata reais sem decimais (ex.: "R$ 6.000.000"). */
const fmtReais = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

/**
 * Banner exibido no topo do /leads/[id] quando o webhook detectou valores
 * monetários fora do range esperado. Mostra:
 *   - Lista comparativa: valor informado × valor sugerido (÷1000)
 *   - 2 ações: aplicar correção OU confirmar valores
 *
 * Após qualquer ação, marca como revisado e some via router.refresh().
 * Visível pra admin/gerente apenas (filtragem feita no server).
 */
export function ValoresSuspeitosBanner({ leadId, valoresSuspeitos }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingAcao, setPendingAcao] = useState<Acao | null>(null);
  const [confirmingAcao, setConfirmingAcao] = useState<Acao | null>(null);

  const camposLista = (
    ["renda", "imovel", "saldo", "credito"] as const
  ).filter((k) => valoresSuspeitos.campos[k]);

  function submit(acao: Acao) {
    setPendingAcao(acao);
    setConfirmingAcao(null);
    startTransition(async () => {
      try {
        const res = await fetch(`/api/leads/${leadId}/revisar-valores`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ acao }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            (data as { error?: string }).error ?? "Não foi possível concluir a revisão",
          );
        }
        toast.success(
          acao === "aceitar"
            ? "Valores corrigidos (÷1000)."
            : "Valores confirmados como informados.",
        );
        router.refresh();
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Não foi possível concluir a revisão. Tente de novo.",
        );
      } finally {
        setPendingAcao(null);
      }
    });
  }

  return (
    <>
      <Alert variant="warning" className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
        <AlertTriangle aria-hidden />
        <div className="min-w-0 flex-1">
          <AlertTitle>Valores suspeitos</AlertTitle>
          <AlertDescription className="text-fg-primary">
            Possível erro de digitação (casas decimais). Revise antes de prosseguir.
            <ul className="mt-1 space-y-0.5 text-sm tabular-nums">
              {camposLista.map((campo) => {
                const valor = valoresSuspeitos.valoresOriginais[campo] ?? 0;
                const sugerido = Math.round(valor / 1000);
                return (
                  <li key={campo} className="flex flex-wrap items-center gap-x-1.5">
                    <span className="text-fg-secondary">{CAMPO_LABEL[campo]}:</span>
                    <span className="line-through decoration-danger/60">{fmtReais.format(valor)}</span>
                    <ArrowRight className="size-3 text-fg-tertiary" aria-hidden />
                    <span className="font-medium">{fmtReais.format(sugerido)}</span>
                  </li>
                );
              })}
            </ul>
          </AlertDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setConfirmingAcao("aceitar")}
            disabled={isPending}
          >
            {pendingAcao === "aceitar" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            Aplicar correção (÷1000)
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setConfirmingAcao("manter")}
            disabled={isPending}
          >
            {pendingAcao === "manter" ? <Loader2 className="animate-spin" /> : null}
            Valores estão corretos
          </Button>
        </div>
      </Alert>

      {/* Confirmação extra pra evitar clique acidental. Ambas ações são
          reversíveis (admin pode editar campos manualmente depois), mas
          o registro na timeline + audit log fica — então pede confirmação. */}
      <Dialog
        open={confirmingAcao !== null}
        onOpenChange={(open) => !open && setConfirmingAcao(null)}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>
              {confirmingAcao === "aceitar"
                ? "Aplicar correção (÷1000)?"
                : "Confirmar valores como informados?"}
            </DialogTitle>
            <DialogDescription className="pt-1">
              {confirmingAcao === "aceitar" ? (
                <>
                  Os valores dos campos suspeitos serão divididos por 1000 e o
                  aviso deixará de aparecer. A ação fica registrada na
                  atividade do lead e no histórico de auditoria.
                </>
              ) : (
                <>
                  Os valores informados pelo cliente serão mantidos como estão
                  (cliente de alto patrimônio, por exemplo). O aviso some e a
                  decisão fica registrada na atividade do lead.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setConfirmingAcao(null)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button
              onClick={() => confirmingAcao && submit(confirmingAcao)}
              disabled={isPending}
            >
              {isPending ? <Loader2 className="animate-spin" /> : null}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
