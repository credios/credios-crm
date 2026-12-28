"use client";

import { Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

/** Parceiro anexa (ou troca) a nota fiscal de uma comissão. */
export function EnviarNotaFiscal({ comissaoId, jaTem }: { comissaoId: string; jaTem: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  async function enviar(arquivo: File) {
    setErro(null);
    setOk(false);
    // Confere o tamanho antes de subir: acima de ~4,5 MB a Vercel recusa o envio
    // e a pessoa via só "não foi possível".
    if (arquivo.size > 4 * 1024 * 1024) {
      setErro("O arquivo passa de 4 MB. Envie um PDF ou uma foto menor.");
      if (input.current) input.current.value = "";
      return;
    }
    setPending(true);
    try {
      const form = new FormData();
      form.set("nota", arquivo);
      const res = await fetch(`/api/portal-parceiro/comissoes/${comissaoId}/nota`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setErro(json.error ?? "Não foi possível enviar. Tente de novo.");
      } else {
        setOk(true);
        router.refresh();
      }
    } catch {
      setErro("Falha de conexão. Confira a internet e tente de novo.");
    }
    setPending(false);
    if (input.current) input.current.value = "";
  }

  return (
    <span className="flex w-full flex-col items-start gap-1 sm:w-auto sm:items-end">
      <input
        ref={input}
        type="file"
        accept="application/pdf,image/png,image/jpeg"
        // Só o botão recebe o foco: o campo escondido seria uma parada muda no Tab.
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void enviar(f);
        }}
      />
      <Button
        type="button"
        variant="outline"
        className="h-11 gap-1.5 sm:h-8"
        disabled={pending}
        onClick={() => input.current?.click()}
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
        {jaTem ? "Trocar nota fiscal" : "Enviar nota fiscal"}
      </Button>
      {!erro && !ok && <span className="text-xs text-muted-foreground">PDF, PNG ou JPG de até 4 MB</span>}
      {ok && (
        <span role="status" className="text-xs text-success-fg">
          Nota fiscal enviada.
        </span>
      )}
      {erro && (
        <span role="alert" className="text-xs text-destructive">
          {erro}
        </span>
      )}
    </span>
  );
}
