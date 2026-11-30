"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MOTIVOS_DESQUALIFICACAO, MOTIVOS_PERDIDO } from "@/lib/constants";

type Alvo = { id: string; nome: string };
type Final = "perdido" | "desqualificado";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Um lead (✕ da linha) ou vários (barra de lote): o motivo vale para todos. */
  leads: Alvo[];
  /** Estado inicial: leads parados há muito tempo são "perdido"; os recentes, "desqualificado". */
  finalPadrao: Final;
  /** Termina (sucesso ou parcial): recebe os ids que realmente foram encerrados. */
  onDone: (encerrados: string[]) => void;
};

/**
 * Encerrar da triagem: pede o motivo e marca o(s) lead(s) como perdido ou
 * desqualificado. Mesmo contrato da barra de lote da lista (`PATCH
 * /api/leads/{id}/status` com `status` e `motivoDesqualificacao`), uma chamada
 * por lead, em sequência.
 */
export function EncerrarDialog({ open, onOpenChange, leads, finalPadrao, onDone }: Props) {
  const [final, setFinal] = useState<Final>(finalPadrao);
  const [motivo, setMotivo] = useState("");
  const [outro, setOutro] = useState("");
  const [pending, setPending] = useState(false);
  const [feitos, setFeitos] = useState(0);

  const motivos = final === "perdido" ? MOTIVOS_PERDIDO : MOTIVOS_DESQUALIFICACAO;
  const ehOutro = motivo === "Outro";
  const varios = leads.length > 1;

  function reset() {
    setFinal(finalPadrao);
    setMotivo("");
    setOutro("");
    setFeitos(0);
  }

  function trocarFinal(novo: Final) {
    setFinal(novo);
    setMotivo(""); // a lista de motivos muda com o tipo de encerramento
    setOutro("");
  }

  async function confirmar() {
    const motivoFinal = ehOutro ? outro.trim() : motivo;
    if (!motivoFinal) {
      toast.error("Escolha o motivo para encerrar.");
      return;
    }
    setPending(true);
    const encerrados: string[] = [];
    for (const lead of leads) {
      const res = await fetch(`/api/leads/${lead.id}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: final, motivoDesqualificacao: motivoFinal }),
      });
      if (res.ok) encerrados.push(lead.id);
      setFeitos((n) => n + 1);
    }
    setPending(false);
    const falhas = leads.length - encerrados.length;
    if (falhas === 0) {
      toast.success(
        varios
          ? `${encerrados.length} leads encerrados.`
          : `${leads[0]?.nome ?? "Lead"} encerrado.`,
      );
    } else {
      toast.error(
        `Não foi possível encerrar ${falhas} ${falhas === 1 ? "lead" : "leads"}.`,
        { description: `${encerrados.length} encerrados. Tente de novo com os que sobraram.` },
      );
    }
    reset();
    onDone(encerrados);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{varios ? `Encerrar ${leads.length} leads` : "Encerrar lead"}</DialogTitle>
          <DialogDescription>
            {varios ? (
              "O mesmo motivo vale para todos os leads selecionados."
            ) : (
              <>
                Lead: <strong>{leads[0]?.nome}</strong>.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Como encerrar</Label>
            <Select
              value={final}
              onValueChange={(v) => trocarFinal((v ?? "perdido") as Final)}
              disabled={pending}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: unknown) =>
                    v === "desqualificado"
                      ? "Desqualificado — fora da política"
                      : "Perdido — entrou no funil e não fechou"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="perdido">Perdido — entrou no funil e não fechou</SelectItem>
                <SelectItem value="desqualificado">Desqualificado — fora da política</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Select value={motivo} onValueChange={(v) => setMotivo(v ?? "")} disabled={pending}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Escolha um motivo" />
              </SelectTrigger>
              <SelectContent>
                {motivos.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {ehOutro && (
            <div className="space-y-1.5">
              <Label htmlFor="encerrar-outro">Descreva</Label>
              <Textarea
                id="encerrar-outro"
                rows={3}
                value={outro}
                onChange={(e) => setOutro(e.currentTarget.value)}
                disabled={pending}
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              reset();
              onOpenChange(false);
            }}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive-solid"
            onClick={confirmar}
            disabled={pending || !motivo || (ehOutro && !outro.trim())}
          >
            {pending && <Loader2 className="animate-spin" />}
            {pending
              ? `Encerrando ${feitos} de ${leads.length}…`
              : varios
                ? `Encerrar ${leads.length} leads`
                : "Encerrar lead"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
