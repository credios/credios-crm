"use client";

import { FileText, Info, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LTV_MAX } from "@/lib/simulador/validator";

// ═══════════════════════════════════════════════════════════
// Proposta em FAIXA com 1 clique, num diálogo (plano de design, F-e6).
//
// O consultor não escolhe taxa nem prazo: as faixas vêm da config do admin
// (/configuracoes/simulacao) e o PDF mostra o intervalo de parcelas por prazo
// (Price/SAC). Os valores do lead vêm preenchidos — na maioria dos casos é
// literalmente 1 clique em "Gerar proposta".
// ═══════════════════════════════════════════════════════════

export type PropostaConfig = {
  defaults: {
    valorCreditoCentavos: number | null;
    valorImovelCentavos: number | null;
  };
  /** Textos prontos das faixas vigentes (vêm do servidor, da configuração). */
  faixas: { pos: string; pre: string; prazoMax: number };
};

type Props = PropostaConfig & {
  leadId: string;
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
};

type Indexation = "pre" | "pos";

export function PropostaDialog({ leadId, defaults, faixas, open, onOpenChange }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  // Em centavos, como o campo de dinheiro; a API recebe reais.
  const [credito, setCredito] = useState<number | null>(defaults.valorCreditoCentavos);
  const [imovel, setImovel] = useState<number | null>(defaults.valorImovelCentavos);
  const [indexation, setIndexation] = useState<Indexation>("pos");

  const creditAmount = credito ? Math.round(credito / 100) : 0;
  const propertyValue = imovel ? Math.round(imovel / 100) : 0;

  const ltv = useMemo(() => {
    if (propertyValue <= 0) return 0;
    return (creditAmount / propertyValue) * 100;
  }, [creditAmount, propertyValue]);
  const ltvMax = LTV_MAX * 100;
  const ltvExceeded = ltv > ltvMax;

  function isStandalonePwa(): boolean {
    if (typeof window === "undefined") return false;
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      window.matchMedia?.("(display-mode: minimal-ui)").matches;
    const iosStandalone =
      typeof navigator !== "undefined" &&
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return Boolean(standalone || iosStandalone);
  }

  async function handleGenerate() {
    if (creditAmount <= 0) {
      toast.error("Informe o valor do crédito.");
      return;
    }
    if (propertyValue <= 0) {
      toast.error("Informe o valor do imóvel.");
      return;
    }
    if (ltvExceeded) {
      toast.error(
        `O LTV (${ltv.toFixed(1)}%) passa do máximo de ${ltvMax}%. Ajuste os valores.`,
      );
      return;
    }

    setPending(true);
    let simulationId: string;
    try {
      const res = await fetch(`/api/leads/${leadId}/proposta`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ creditAmount, propertyValue, indexation }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        simulationId?: string;
        error?: string;
      };
      if (!res.ok || !json.simulationId) {
        toast.error("Não foi possível gerar a proposta.", {
          description: typeof json.error === "string" ? json.error : "Tente de novo.",
        });
        return;
      }
      simulationId = json.simulationId;
    } catch (err) {
      console.error("[proposta] erro ao registrar:", err);
      toast.error("Não foi possível gerar a proposta. Confira a conexão e tente de novo.");
      return;
    } finally {
      setPending(false);
    }

    router.refresh();
    onOpenChange(false);

    const params = new URLSearchParams({
      sid: simulationId,
      credito: String(creditAmount),
      imovel: String(propertyValue),
      idx: indexation,
    });
    const url = `/leads/${leadId}/proposta?${params.toString()}`;
    if (isStandalonePwa()) {
      window.location.href = url;
    } else {
      window.open(url, "_blank");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Gerar proposta</DialogTitle>
          <DialogDescription>
            PDF com a faixa de taxas e as parcelas por prazo (Price e SAC), pronto para enviar ao
            cliente. Os valores do lead já vêm preenchidos.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="prop-credito">Crédito</Label>
            <MoneyInput id="prop-credito" value={credito} onValueChange={setCredito} decimals={0} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prop-imovel">Imóvel</Label>
            <MoneyInput id="prop-imovel" value={imovel} onValueChange={setImovel} decimals={0} />
          </div>
          <div className="space-y-1.5">
            <Label>Modalidade</Label>
            <Select
              value={indexation}
              onValueChange={(v) => setIndexation((v ?? "pos") as Indexation)}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: unknown) => (v === "pre" ? "Pré-fixada" : "Pós-fixada (IPCA +)")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pos">Pós-fixada (IPCA +)</SelectItem>
                <SelectItem value="pre">Pré-fixada</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Faixa vigente + LTV: o que vai sair no PDF */}
        <div className="flex items-start gap-2 text-xs text-fg-secondary">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            Faixa vigente:{" "}
            <strong className="font-medium text-fg-primary">
              {indexation === "pos" ? `${faixas.pos} + IPCA` : faixas.pre}
            </strong>{" "}
            · prazos até {faixas.prazoMax} meses
            {creditAmount > 0 && propertyValue > 0 && (
              <>
                {" "}
                · LTV{" "}
                <strong className={ltvExceeded ? "font-medium text-danger-fg" : "font-medium text-fg-primary"}>
                  {ltv.toFixed(1)}%
                </strong>
                {ltvExceeded && ` (máximo ${ltvMax}%)`}
              </>
            )}
            <span className="block text-fg-tertiary">
              O admin ajusta as faixas em Configurações › Simulação.
            </span>
          </span>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button onClick={handleGenerate} disabled={ltvExceeded || pending}>
            {pending ? <Loader2 className="animate-spin" /> : <FileText />}
            {pending ? "Gerando…" : "Gerar proposta (PDF)"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Botão da aba Crédito: abre o mesmo diálogo do menu "Mais". */
export function PropostaBotao({ leadId, ...config }: PropostaConfig & { leadId: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setAberto(true)}>
        <FileText />
        Gerar proposta em PDF
      </Button>
      {aberto && (
        <PropostaDialog leadId={leadId} {...config} open onOpenChange={setAberto} />
      )}
    </>
  );
}
