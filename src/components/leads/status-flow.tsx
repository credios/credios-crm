"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { BancosPicker } from "@/components/leads/bancos-picker";
import {
  DesqualificacaoDialog,
  FechamentoDialog,
} from "@/components/leads/lead-status-dialogs";
import { StatusBadge } from "@/components/leads/status-badge";
import { useStatusConfig } from "@/components/shared/status-config-provider";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { STATUS_LEAD_LABEL } from "@/lib/constants";
import { tratarLeadCongelado } from "@/lib/reunioes/evento";
import { statusRotulo } from "@/lib/status/visual";

/**
 * Mudar status — UM fluxo para a ficha, o kanban, a Minha mesa e a lista
 * (plano de design, 2.4.6). Antes eram seis implementações que pediam coisas
 * diferentes (o diálogo rápido da mesa não pedia banco; o kanban e o cabeçalho
 * pediam), com uma lista fixa de status. Agora:
 *
 *  - os nomes e a ordem vêm da configuração do admin;
 *  - fechado → dados do fechamento; perdido/desqualificado → motivo;
 *  - documentação enviada e em negociação → bancos, só em CGI (condomínio é
 *    crédito próprio, decisão 36);
 *  - o resto muda direto.
 */

const CATEGORIA_BANCOS = new Set(["documentacao_enviada", "em_negociacao"]);

type Params = {
  leadId: string;
  leadNome?: string;
  produto?: string;
  /** Depois de mudar (ou fechar o diálogo com sucesso). Padrão: atualiza a página. */
  onDone?: () => void;
  /** O usuário desistiu (kanban: devolve o cartão à coluna de origem). */
  onCancel?: () => void;
};

export function useStatusFlow({ leadId, leadNome, produto, onDone, onCancel }: Params) {
  const router = useRouter();
  const statuses = useStatusConfig();
  const [, startTransition] = useTransition();
  const [fechar, setFechar] = useState(false);
  const [encerrar, setEncerrar] = useState<"perdido" | "desqualificado" | null>(null);
  const [bancos, setBancos] = useState<"documentacao_enviada" | "em_negociacao" | null>(null);
  const [pending, setPending] = useState(false);

  const concluir = () => {
    if (onDone) onDone();
    else startTransition(() => router.refresh());
  };

  async function mudar(novoStatus: string) {
    if (novoStatus === "fechado") return setFechar(true);
    if (novoStatus === "perdido" || novoStatus === "desqualificado") {
      return setEncerrar(novoStatus);
    }
    if (CATEGORIA_BANCOS.has(novoStatus) && produto !== "CONDOMINIO") {
      return setBancos(novoStatus as "documentacao_enviada" | "em_negociacao");
    }
    setPending(true);
    const res = await fetch(`/api/leads/${leadId}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: novoStatus }),
    });
    setPending(false);
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      if (!tratarLeadCongelado(json)) {
        toast.error("Não foi possível mudar o status.", {
          description: typeof json.error === "string" ? json.error : undefined,
        });
      }
      onCancel?.();
      return;
    }
    toast.success(`Status: ${statusRotulo(novoStatus, statuses, STATUS_LEAD_LABEL)}.`);
    concluir();
  }

  const dialogs: ReactNode = (
    <>
      <FechamentoDialog
        open={fechar}
        onOpenChange={setFechar}
        leadId={leadId}
        leadNome={leadNome}
        produto={produto}
        onSuccess={() => {
          setFechar(false);
          concluir();
        }}
        onCancel={onCancel}
      />
      {encerrar && (
        <DesqualificacaoDialog
          open
          onOpenChange={(o) => !o && setEncerrar(null)}
          leadId={leadId}
          leadNome={leadNome}
          status={encerrar}
          onSuccess={() => {
            setEncerrar(null);
            concluir();
          }}
          onCancel={onCancel}
        />
      )}
      {bancos && (
        <BancosDialog
          status={bancos}
          leadId={leadId}
          onClose={() => {
            setBancos(null);
            onCancel?.();
          }}
          onSuccess={() => {
            setBancos(null);
            concluir();
          }}
        />
      )}
    </>
  );

  return { mudar, pending, dialogs };
}

function BancosDialog({
  status,
  leadId,
  onClose,
  onSuccess,
}: {
  status: "documentacao_enviada" | "em_negociacao";
  leadId: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const statuses = useStatusConfig();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState(false);

  function alternar(banco: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(banco)) next.delete(banco);
      else next.add(banco);
      return next;
    });
  }

  async function confirmar() {
    if (selected.size === 0) {
      toast.error("Escolha ou informe ao menos um banco.");
      return;
    }
    setPending(true);
    const res = await fetch(`/api/leads/${leadId}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status, bancos: Array.from(selected) }),
    });
    setPending(false);
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      if (tratarLeadCongelado(json)) return onClose();
      toast.error("Não foi possível mudar o status.", {
        description: typeof json.error === "string" ? json.error : undefined,
      });
      return;
    }
    toast.success(`Status: ${statusRotulo(status, statuses, STATUS_LEAD_LABEL)}.`);
    onSuccess();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{statusRotulo(status, statuses, STATUS_LEAD_LABEL)} · bancos</DialogTitle>
          <DialogDescription>Para quais bancos a proposta foi enviada?</DialogDescription>
        </DialogHeader>
        <BancosPicker selected={selected} onToggle={alternar} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Menu de status: o próprio status (com ícone de progresso) é o controle. Lista
 * "Em andamento" e "Encerrar" na ordem da configuração do admin; "Fechado" só
 * para quem pode fechar e reabrir (admin).
 */
export function StatusMenu({
  leadId,
  leadNome,
  produto,
  status,
  podeFechar,
  disabled,
  disabledMotivo,
  variant = "control",
  onDone,
  dataAtalho,
}: {
  leadId: string;
  leadNome?: string;
  produto?: string;
  status: string;
  podeFechar: boolean;
  disabled?: boolean;
  /** Dica quando desabilitado ("Só o admin reabre"). */
  disabledMotivo?: string;
  variant?: "control" | "pill" | "inline";
  onDone?: () => void;
  /** Gancho para atalhos de teclado globais (`data-atalho` no gatilho). */
  dataAtalho?: string;
}) {
  const statuses = useStatusConfig();
  const { mudar, pending, dialogs } = useStatusFlow({ leadId, leadNome, produto, onDone });

  const { andamento, encerrar } = useMemo(() => {
    const ativos = statuses.filter((s) => s.ativo !== false).sort((a, b) => a.ordem - b.ordem);
    return {
      andamento: ativos.filter((s) => !s.eTerminal),
      encerrar: ativos.filter((s) => s.eTerminal && (s.key !== "fechado" || podeFechar)),
    };
  }, [statuses, podeFechar]);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={disabled || pending}
          title={disabled ? disabledMotivo : "Mudar status"}
          aria-label="Mudar status"
          data-atalho={dataAtalho}
          className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <StatusBadge status={status} variant={variant} />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuLabel>Em andamento</DropdownMenuLabel>
          {andamento.map((s) => (
            <DropdownMenuItem
              key={s.key}
              disabled={s.key === status}
              onClick={() => void mudar(s.key)}
            >
              {statusRotulo(s.key, statuses, STATUS_LEAD_LABEL)}
            </DropdownMenuItem>
          ))}
          {encerrar.length > 0 && <DropdownMenuSeparator />}
          {encerrar.length > 0 && <DropdownMenuLabel>Encerrar</DropdownMenuLabel>}
          {encerrar.map((s) => (
            <DropdownMenuItem
              key={s.key}
              disabled={s.key === status}
              onClick={() => void mudar(s.key)}
            >
              {statusRotulo(s.key, statuses, STATUS_LEAD_LABEL)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialogs}
    </>
  );
}
