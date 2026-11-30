"use client";

import { Loader2, X } from "lucide-react";
import { useState } from "react";

import { AtribuirMenu, type Consultor } from "./atribuir-menu";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Props = {
  quantidade: number;
  consultores: Consultor[];
  /** Atribui os selecionados; devolve quantos foram. */
  onAtribuir: (consultor: Consultor) => Promise<number>;
  onEncerrar: () => void;
  onLimpar: () => void;
};

/**
 * Barra flutuante da seleção: "25 selecionados · Atribuir a ▾ · Encerrar · ✕".
 * Atribuir em lote pede uma confirmação (cada lead vira do consultor e ele recebe
 * um e-mail por lead); encerrar abre o diálogo de motivo, igual ao da linha.
 */
export function BarraLote({ quantidade, consultores, onAtribuir, onEncerrar, onLimpar }: Props) {
  const [confirma, setConfirma] = useState<Consultor | null>(null);
  const [pending, setPending] = useState(false);

  if (quantidade === 0) return null;
  const rotulo = quantidade === 1 ? "1 selecionado" : `${quantidade} selecionados`;

  async function atribuir() {
    if (!confirma) return;
    setPending(true);
    await onAtribuir(confirma);
    setPending(false);
    setConfirma(null);
  }

  return (
    <>
      <div
        role="region"
        aria-label="Ações para os leads selecionados"
        className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-line bg-raised px-3 py-2 shadow-elev-md"
      >
        <span className="px-1 text-sm font-medium tabular-nums text-fg-primary">{rotulo}</span>
        <AtribuirMenu
          consultores={consultores}
          rotulo="Atribuir a"
          variant="outline"
          side="top"
          align="start"
          onEscolher={setConfirma}
        />
        <Button variant="destructive" size="sm" onClick={onEncerrar}>
          Encerrar
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          title="Limpar a seleção"
          aria-label="Limpar a seleção"
          onClick={onLimpar}
        >
          <X />
        </Button>
      </div>

      <Dialog open={confirma !== null} onOpenChange={(o) => !o && !pending && setConfirma(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>
              Atribuir {quantidade} {quantidade === 1 ? "lead" : "leads"}
            </DialogTitle>
            <DialogDescription>
              {confirma?.nome} passa a atender {quantidade === 1 ? "este lead" : "estes leads"} e
              recebe um e-mail por lead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setConfirma(null)}>
              Cancelar
            </Button>
            <Button disabled={pending} onClick={() => void atribuir()}>
              {pending && <Loader2 className="animate-spin" />}
              Atribuir a {confirma?.nome}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
