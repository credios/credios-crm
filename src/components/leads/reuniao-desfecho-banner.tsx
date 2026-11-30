"use client";

import { Check, Loader2, PhoneMissed } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Desfecho de uma reunião que já passou: ela aconteceu ou não — de qualquer
// forma o lead precisa avançar de estágio. O registro abaixo já faz isso. É a
// ação do "Próximo passo" da ficha (o texto e o prazo vêm dele); o mesmo
// registro existe no cartão da Minha mesa.

type Props = {
  reuniaoId: string;
};

export function ReuniaoDesfechoAcoes({ reuniaoId }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [pending, setPending] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [resolvido, setResolvido] = useState(false);

  async function desfecho(resultado: "realizada" | "no_show") {
    setPending(resultado);
    const res = await fetch(`/api/reunioes/${reuniaoId}/desfecho`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        resultado,
        ...(nota.trim() ? { nota: nota.trim() } : {}),
      }),
    });
    setPending(null);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error("Não foi possível registrar o desfecho.", {
        description: json.error ?? "Tente de novo.",
      });
      return;
    }
    toast.success(
      resultado === "realizada"
        ? "Reunião registrada como realizada."
        : "Registrado: a reunião não aconteceu. O resgate já entrou na sua fila.",
    );
    setResolvido(true);
    startTransition(() => router.refresh());
  }

  if (resolvido) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={nota}
        onChange={(e) => setNota(e.target.value)}
        placeholder="Feedback curto (opcional)"
        aria-label="Feedback curto da reunião (opcional)"
        className="h-8 w-56 max-w-full"
        maxLength={500}
      />
      <Button disabled={!!pending} onClick={() => void desfecho("realizada")}>
        {pending === "realizada" ? <Loader2 className="animate-spin" /> : <Check />}
        Realizada
      </Button>
      <Button variant="outline" disabled={!!pending} onClick={() => void desfecho("no_show")}>
        {pending === "no_show" ? <Loader2 className="animate-spin" /> : <PhoneMissed />}
        Não aconteceu
      </Button>
    </div>
  );
}
