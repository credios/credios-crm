"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const NENHUM = "__none__";

/**
 * Definir (ou trocar) o parceiro que indicou o lead — admin e gerente, pelo menu
 * "Mais" do cabeçalho. Só entram na lista parceiros habilitados no produto do
 * lead; a API confere de novo.
 */
export function LeadParceiroDialog({
  open,
  onOpenChange,
  leadId,
  parceiroId,
  parceiros,
  consultorAtualId = null,
}: {
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
  leadId: string;
  parceiroId: string | null;
  parceiros: {
    id: string;
    nome: string;
    responsavelId?: string | null;
    responsavelNome?: string | null;
  }[];
  /** Quem atende o lead hoje (para não oferecer "atribuir" a quem já está). */
  consultorAtualId?: string | null;
}) {
  const router = useRouter();
  const [valor, setValor] = useState(parceiroId ?? NENHUM);
  const [busy, setBusy] = useState(false);
  // Ligar a um parceiro não reatribui sozinho; aqui o admin escolhe.
  const [atribuir, setAtribuir] = useState(false);
  const mudou = valor !== (parceiroId ?? NENHUM);
  const escolhido = parceiros.find((p) => p.id === valor);
  const ofereceAtribuir =
    !!escolhido?.responsavelId && escolhido.responsavelId !== consultorAtualId;

  async function salvar() {
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ parceiroId: valor === NENHUM ? null : valor }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error("Não foi possível salvar o parceiro.", {
          description: typeof json.error === "string" ? json.error : "Tente de novo.",
        });
      } else {
        if (atribuir && ofereceAtribuir) {
          const r2 = await fetch(`/api/leads/${leadId}/atribuicao`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ consultorId: escolhido!.responsavelId }),
          }).catch(() => null);
          if (!r2?.ok) toast.error("Parceiro salvo, mas não foi possível atribuir o lead.");
        }
        toast.success(
          atribuir && ofereceAtribuir
            ? `Parceiro salvo e lead atribuído a ${escolhido!.responsavelNome ?? "responsável"}.`
            : "Parceiro que indicou atualizado.",
        );
        onOpenChange(false);
        router.refresh();
      }
    } catch {
      toast.error("Não foi possível salvar o parceiro. Confira a conexão e tente de novo.");
    }
    setBusy(false);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Parceiro que indicou</DialogTitle>
          <DialogDescription>Só aparecem parceiros habilitados neste produto.</DialogDescription>
        </DialogHeader>
        <Select value={valor} onValueChange={(v) => setValor(v ?? NENHUM)} disabled={busy}>
          <SelectTrigger className="w-full">
            <SelectValue>
              {(v: unknown) =>
                typeof v === "string" && v !== NENHUM
                  ? (parceiros.find((p) => p.id === v)?.nome ?? "Parceiro")
                  : "Nenhum (não é indicação)"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NENHUM}>Nenhum (não é indicação)</SelectItem>
            {parceiros.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {ofereceAtribuir && mudou && (
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <Checkbox
              checked={atribuir}
              onCheckedChange={(v) => setAtribuir(v === true)}
              disabled={busy}
              className="mt-0.5"
            />
            <span>
              Atribuir também o lead a {escolhido?.responsavelNome ?? "quem cuida do parceiro"}{" "}
              <span className="text-fg-secondary">(responsável pelo parceiro)</span>
            </span>
          </label>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={busy || !mudou}>
            {busy && <Loader2 className="animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
