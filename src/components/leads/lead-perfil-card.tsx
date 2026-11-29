"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { PerfilBadge } from "@/components/leads/perfil-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Acao = "assumir" | "validar" | "simulacao";

const SUCESSO: Record<Acao, string> = {
  assumir: "Atendimento assumido. A Heloísa não conduz mais a conversa.",
  validar: "Lead validado.",
  simulacao: "Simulação enviada pelo WhatsApp.",
};

export function LeadPerfilCard({
  leadId,
  perfil,
  validadoEm,
  botAtivo,
  canEdit,
}: {
  leadId: string;
  perfil: "A1" | "A2";
  validadoEm: string | null;
  /** A Heloísa ainda pode conduzir a conversa. */
  botAtivo: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [emCurso, setEmCurso] = useState<Acao | null>(null);
  const [, startTransition] = useTransition();

  async function executar(acao: Acao) {
    setEmCurso(acao);
    const res = await fetch(`/api/leads/${leadId}/perfil-acoes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ acao }),
    });
    setEmCurso(null);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(json.error ?? "Não foi possível concluir");
      return;
    }
    toast.success(SUCESSO[acao]);
    startTransition(() => router.refresh());
  }

  const botao = (acao: Acao, rotulo: string, variant: "default" | "outline" = "outline") => (
    <Button size="sm" variant={variant} disabled={emCurso !== null} onClick={() => executar(acao)}>
      {emCurso === acao && <Loader2 className="size-3.5 animate-spin" />}
      {rotulo}
    </Button>
  );

  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <PerfilBadge perfil={perfil} />
          <span className="text-sm text-muted-foreground">
            Primeiro toque em até 15 minutos de horário comercial.
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          {validadoEm
            ? `Validado em ${new Date(validadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`
            : "Ainda não validado (score ≥ 650, imóvel na política e valores confirmados)."}
        </p>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {botAtivo && botao("assumir", "Assumi o atendimento", "default")}
            {!validadoEm && botao("validar", "Validar lead")}
            {botao("simulacao", "Enviar simulação")}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
