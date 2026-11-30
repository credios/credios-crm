"use client";

import { AlertTriangle, Check, ExternalLink, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Money } from "@/components/shared/money";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { LeadDadoAtipico } from "@/lib/reports/queries";

// Aviso de QUALIDADE DE DADOS nos relatórios: leads do período com valores
// possivelmente errados (zeros a mais etc.) que entram nas médias. Admin
// confirma ("está correto mesmo") ou abre o lead pra corrigir — corrigiu,
// o aviso some sozinho na próxima carga.
//
// Uma linha de aviso; a lista só abre quando a pessoa quer revisar.

type Props = { items: LeadDadoAtipico[] };

export function QualidadeDadosBanner({ items }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [resolvidos, setResolvidos] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);

  const visiveis = items.filter((i) => !resolvidos.has(i.leadId));
  if (visiveis.length === 0) return null;

  async function confirmar(leadId: string) {
    setPending(leadId);
    const res = await fetch(`/api/leads/${leadId}/confirmar-valores`, { method: "POST" });
    setPending(null);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error("Não foi possível confirmar os valores.", {
        description: json.error ?? "Tente de novo.",
      });
      return;
    }
    toast.success("Valores confirmados. O aviso some dos relatórios.");
    setResolvidos((prev) => new Set(prev).add(leadId));
    startTransition(() => router.refresh());
  }

  const n = visiveis.length;

  return (
    <div className="space-y-2">
      <Alert variant="warning" className="flex items-center gap-3 py-1.5">
        <AlertTriangle aria-hidden className="size-4 shrink-0" />
        <AlertTitle className="min-w-0 flex-1 font-normal sm:truncate">
          <span className="font-medium">
            {n} {n === 1 ? "lead com valor possivelmente errado" : "leads com valores possivelmente errados"}
          </span>{" "}
          {n === 1 ? "entra" : "entram"} nestes números. Confirme ou corrija.
        </AlertTitle>
        <Button variant="outline" size="sm" onClick={() => setAberto((v) => !v)}>
          {aberto ? "Ocultar" : "Revisar"}
        </Button>
      </Alert>

      {aberto && (
        <Table>
          <THead>
            <Tr className="hover:bg-transparent">
              <Th className="w-56">Lead</Th>
              <Th className="w-full">O que parece errado</Th>
              <Th numeric>Renda</Th>
              <Th numeric>Crédito</Th>
              <Th numeric>Imóvel</Th>
              <Th className="w-0" />
            </Tr>
          </THead>
          <TBody>
            {visiveis.map((l) => (
              <Tr key={l.leadId}>
                <Td className="font-medium text-fg-primary">
                  <Link href={`/leads/${l.leadId}`} prefetch={false} className="hover:underline">
                    {l.nome}
                  </Link>
                </Td>
                <Td className="text-warning-fg" title={l.motivos.join(" · ")}>
                  {l.motivos.join(" · ")}
                </Td>
                <Td numeric className="max-w-none">
                  <Money centavos={l.rendaMensalCentavos} variant="inteiro" />
                </Td>
                <Td numeric className="max-w-none">
                  <Money centavos={l.valorCreditoCentavos} variant="inteiro" />
                </Td>
                <Td numeric className="max-w-none">
                  <Money centavos={l.valorImovelCentavos} variant="inteiro" />
                </Td>
                <Td className="max-w-none">
                  <span className="flex items-center justify-end gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!pending}
                      onClick={() => void confirmar(l.leadId)}
                    >
                      {pending === l.leadId ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Check className="size-3.5" />
                      )}
                      Está correto
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => window.open(`/leads/${l.leadId}`, "_blank", "noopener,noreferrer")}
                    >
                      <ExternalLink className="size-3.5" />
                      Corrigir
                    </Button>
                  </span>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
