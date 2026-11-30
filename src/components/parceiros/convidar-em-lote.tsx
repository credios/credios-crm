"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Confirmar } from "@/components/shared/confirmar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";

// Virada do portal: convida de uma vez os parceiros que já têm contrato
// assinado e ainda não têm login no portal novo. Só admin. Aviso de uma linha.
export function ConvidarEmLote({ quantidade }: { quantidade: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function convidar() {
    setBusy(true);
    try {
      const res = await fetch("/api/parceiros/convidar-portal-em-lote", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { enviados: number; falhas: { nome: string; erro: string }[] };
        error?: string;
      };
      if (!res.ok || !json.data) toast.error(mensagemDeErro(json, "enviar os convites"));
      else if (json.data.falhas.length > 0) {
        toast.warning(
          `${json.data.enviados} convite(s) enviado(s). Não foi possível convidar: ${json.data.falhas
            .map((f) => f.nome)
            .join(", ")}.`,
        );
      } else toast.success(`${json.data.enviados} convite(s) enviado(s).`);
      router.refresh();
    } catch {
      toast.error(naoFoiPossivel("enviar os convites", "Verifique a conexão e tente de novo."));
    }
    setBusy(false);
  }

  return (
    <Alert variant="info" className="mb-4 flex items-center justify-between gap-3 py-1.5">
      <AlertDescription className="text-fg-primary">
        <strong>{quantidade}</strong> parceiro{quantidade === 1 ? "" : "s"} com contrato assinado
        ainda não {quantidade === 1 ? "tem" : "têm"} login no portal.
      </AlertDescription>
      <Confirmar
        titulo={`Convidar ${quantidade} parceiro${quantidade === 1 ? "" : "s"}?`}
        descricao="Cada um recebe um e-mail com o link para criar a senha do portal. O link vale por 7 dias."
        rotulo="Enviar convites"
        onConfirmar={convidar}
      >
        {(abrir) => (
          <Button size="sm" variant="outline" disabled={busy} onClick={abrir}>
            <Send className="size-4" /> {busy ? "Enviando…" : "Convidar todos"}
          </Button>
        )}
      </Confirmar>
    </Alert>
  );
}
