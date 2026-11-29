"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { PERFIL_CRITERIO, PerfilBadge } from "@/components/leads/perfil-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const ENCERRADOS = new Set(["fechado", "perdido", "desqualificado", "sem_resposta"]);

export function LeadPerfilCard({
  leadId,
  perfil,
  status,
  botAtivo,
  canEdit,
}: {
  leadId: string;
  perfil: "A1" | "A2";
  status: string;
  /** A Heloísa ainda pode conduzir a conversa. */
  botAtivo: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [, startTransition] = useTransition();
  const podeAssumir = canEdit && botAtivo && !ENCERRADOS.has(status);

  async function assumir() {
    setEnviando(true);
    const res = await fetch(`/api/leads/${leadId}/perfil-acoes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ acao: "assumir" }),
    });
    setEnviando(false);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(json.error ?? "Não foi possível concluir");
      return;
    }
    toast.success("Atendimento assumido. A Heloísa não conduz mais a conversa.");
    startTransition(() => router.refresh());
  }

  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <PerfilBadge perfil={perfil} />
          <span className="text-sm text-muted-foreground">{PERFIL_CRITERIO[perfil]}</span>
        </div>
        {status === "novo" && (
          <p className="text-sm font-medium">
            Primeiro contato em até 15 minutos de horário comercial.
          </p>
        )}
        {podeAssumir && (
          <Button size="sm" disabled={enviando} onClick={() => void assumir()}>
            {enviando && <Loader2 className="size-3.5 animate-spin" />}
            Assumi o atendimento
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
