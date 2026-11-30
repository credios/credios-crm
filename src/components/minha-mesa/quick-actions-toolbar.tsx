"use client";

import { Loader2, MessageSquare, Phone, Send, StickyNote, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { NotaRapidaDialog } from "./nota-rapida-dialog";
import { StatusMenu } from "@/components/leads/status-flow";
import { Button } from "@/components/ui/button";
import { whatsappUrl } from "@/lib/formatters/phone";

/** Shape mínimo pra agir sobre um lead. `NegociacaoAberta` satisfaz. */
export type QuickActionTarget = {
  leadId: string;
  leadNome: string;
  whatsapp: string | null;
  status: string;
  produto?: string;
};

type Props = {
  item: QuickActionTarget;
  onResolved: () => void;
  /** Só o admin fecha e reabre lead (CLAUDE.md §5): o menu de status esconde "Fechado". */
  podeFechar?: boolean;
};

/**
 * Ações de um toque sobre um lead (Em negociação): abrir o WhatsApp, registrar
 * ligação ou WhatsApp, anotar e mudar o status. Mudar status usa o fluxo único
 * do sistema (`StatusMenu`): o próprio status é o controle, e fechar, encerrar e
 * escolher banco abrem o diálogo certo.
 */
export function QuickActionsToolbar({ item, onResolved, podeFechar = false }: Props) {
  const [openNota, setOpenNota] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  const wpHref = whatsappUrl(item.whatsapp);

  async function registrarInteracao(tipo: "ligacao" | "whatsapp_enviado", ok: string, falha: string) {
    setPendingAction(tipo);
    const res = await fetch(`/api/leads/${item.leadId}/interacoes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tipo }),
    });
    setPendingAction(null);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(`Não foi possível ${falha}.`, {
        description: typeof json.error === "string" ? json.error : "Tente de novo.",
      });
      return;
    }
    toast.success(ok);
    onResolved();
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-1">
        {wpHref && (
          <ActionButton
            icon={MessageSquare}
            label="WhatsApp"
            tonal
            title="Abre a conversa (não registra contato)"
            onClick={() => window.open(wpHref, "_blank", "noopener,noreferrer")}
          />
        )}
        <ActionButton
          icon={Phone}
          label="Liguei"
          title="Registrar ligação"
          onClick={() => registrarInteracao("ligacao", "Ligação registrada.", "registrar a ligação")}
          loading={pendingAction === "ligacao"}
        />
        <ActionButton
          icon={Send}
          label="Mandei WhatsApp"
          title="Registrar contato por WhatsApp"
          onClick={() =>
            registrarInteracao("whatsapp_enviado", "WhatsApp registrado.", "registrar o WhatsApp")
          }
          loading={pendingAction === "whatsapp_enviado"}
        />
        <ActionButton
          icon={StickyNote}
          label="Anotar"
          onClick={() => setOpenNota(true)}
        />
        <div className="ml-auto">
          <StatusMenu
            leadId={item.leadId}
            leadNome={item.leadNome}
            produto={item.produto}
            status={item.status}
            podeFechar={podeFechar}
            onDone={onResolved}
          />
        </div>
      </div>

      <NotaRapidaDialog
        open={openNota}
        onOpenChange={setOpenNota}
        leadId={item.leadId}
        leadNome={item.leadNome}
        onSuccess={() => {
          setOpenNota(false);
          onResolved();
        }}
      />
    </>
  );
}

function ActionButton({
  icon: Icon,
  label,
  onClick,
  loading,
  tonal,
  title,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  loading?: boolean;
  tonal?: boolean;
  title?: string;
}) {
  return (
    <Button
      variant={tonal ? "tonal" : "ghost"}
      size="sm"
      onClick={onClick}
      disabled={loading}
      title={title ?? label}
    >
      {loading ? <Loader2 className="animate-spin" /> : <Icon />}
      {label}
    </Button>
  );
}
