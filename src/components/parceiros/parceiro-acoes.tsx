"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";
import {
  PARCEIRO_MOTIVO_ENCERRAMENTO_LABEL,
  PARCEIRO_MOTIVOS_ENCERRAMENTO,
  PARCEIRO_INTERACAO_TIPOS,
  PARCEIRO_INTERACAO_LABEL,
  PARCEIRO_MOTIVO_PERDA_LABEL,
  PARCEIRO_MOTIVOS_PERDA,
  PARCEIRO_STATUS,
  PARCEIRO_STATUS_LABEL,
  type ParceiroStatus,
} from "@/lib/parceiros/constants";

// Ações da ficha do parceiro: mudar status (diálogo de motivo quando perdido),
// trocar o responsável (admin/gerente) e registrar contato. Todas via
// PATCH/POST + atualização da página.

type ConsultorOption = { id: string; nome: string };

const SEM_DONO = "__sem_dono__";

async function patchParceiro(id: string, body: unknown, acao: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/parceiros/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    return mensagemDeErro(json, acao);
  } catch {
    return naoFoiPossivel(acao, "Verifique a conexão e tente de novo.");
  }
}

/** Status do parceiro como controle clicável (com borda), no cabeçalho da ficha. */
export function ParceiroStatusSelect({
  parceiroId,
  status,
  podeEncerrar = false,
}: {
  parceiroId: string;
  status: ParceiroStatus;
  /** "Encerrado" (rescisão da parceria): só admin. */
  podeEncerrar?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [perdidoOpen, setPerdidoOpen] = useState(false);
  const [encerrarOpen, setEncerrarOpen] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [detalhe, setDetalhe] = useState("");
  const opcoes = PARCEIRO_STATUS.filter(
    (s) => s !== "encerrado" || podeEncerrar || status === "encerrado",
  );

  async function mudar(novo: string, extra?: Record<string, unknown>) {
    setBusy(true);
    const err = await patchParceiro(parceiroId, { status: novo, ...extra }, "mudar o status");
    setBusy(false);
    if (err) {
      toast.error(err);
      return;
    }
    toast.success(`Status: ${PARCEIRO_STATUS_LABEL[novo as ParceiroStatus]}.`);
    setPerdidoOpen(false);
    setEncerrarOpen(false);
    setMotivo("");
    setDetalhe("");
    router.refresh();
  }

  return (
    <>
      <Select
        value={status}
        disabled={busy}
        onValueChange={(v) => {
          if (!v || v === status) return;
          if (v === "perdido") {
            setPerdidoOpen(true);
            return;
          }
          if (v === "encerrado") {
            setEncerrarOpen(true);
            return;
          }
          void mudar(v);
        }}
      >
        <SelectTrigger className="w-44" aria-label="Status do parceiro">
          <SelectValue>
            {(v: unknown) => PARCEIRO_STATUS_LABEL[v as ParceiroStatus] ?? String(v ?? "")}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {opcoes.map((s) => (
            <SelectItem key={s} value={s}>
              {PARCEIRO_STATUS_LABEL[s]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Dialog open={perdidoOpen} onOpenChange={setPerdidoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Marcar como perdido</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Motivo *</Label>
              <Select value={motivo} onValueChange={(v) => setMotivo(v ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Escolha o motivo">
                    {(v: unknown) =>
                      typeof v === "string" && v
                        ? (PARCEIRO_MOTIVO_PERDA_LABEL[
                            v as keyof typeof PARCEIRO_MOTIVO_PERDA_LABEL
                          ] ?? v)
                        : null
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {PARCEIRO_MOTIVOS_PERDA.map((m) => (
                    <SelectItem key={m} value={m}>
                      {PARCEIRO_MOTIVO_PERDA_LABEL[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Detalhe (opcional)</Label>
              <Textarea value={detalhe} onChange={(e) => setDetalhe(e.target.value)} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPerdidoOpen(false)}>
              Cancelar
            </Button>
            <Button
              disabled={!motivo || busy}
              onClick={() =>
                void mudar("perdido", { motivoPerda: motivo, motivoPerdaDetalhe: detalhe || null })
              }
            >
              Confirmar perda
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={encerrarOpen} onOpenChange={setEncerrarOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Encerrar a parceria</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-fg-secondary">
            O acesso ao portal é suspenso. As comissões já devidas continuam valendo (cláusula
            6.2 do contrato). Avise o parceiro por escrito — e-mail serve.
          </p>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Motivo *</Label>
              <Select value={motivo} onValueChange={(v) => setMotivo(v ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Escolha o motivo">
                    {(v: unknown) =>
                      typeof v === "string" && v
                        ? (PARCEIRO_MOTIVO_ENCERRAMENTO_LABEL[
                            v as keyof typeof PARCEIRO_MOTIVO_ENCERRAMENTO_LABEL
                          ] ?? v)
                        : null
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {PARCEIRO_MOTIVOS_ENCERRAMENTO.map((m) => (
                    <SelectItem key={m} value={m}>
                      {PARCEIRO_MOTIVO_ENCERRAMENTO_LABEL[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Detalhe (opcional)</Label>
              <Textarea value={detalhe} onChange={(e) => setDetalhe(e.target.value)} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEncerrarOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={!motivo || busy}
              onClick={() =>
                void mudar("encerrado", {
                  motivoEncerramento: motivo,
                  motivoPerdaDetalhe: detalhe || null,
                })
              }
            >
              Encerrar parceria
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Trocar o responsável (admin e gerente). */
export function ParceiroAtribuir({
  parceiroId,
  consultorId,
  consultores,
}: {
  parceiroId: string;
  consultorId: string | null;
  consultores: ConsultorOption[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function atribuir(v: string) {
    setBusy(true);
    const err = await patchParceiro(
      parceiroId,
      { consultorId: v === SEM_DONO ? null : v },
      "trocar o responsável",
    );
    setBusy(false);
    if (err) {
      toast.error(err);
      return;
    }
    toast.success("Responsável atualizado.");
    router.refresh();
  }

  return (
    <Select
      value={consultorId ?? SEM_DONO}
      disabled={busy}
      onValueChange={(v) => v && void atribuir(v)}
    >
      <SelectTrigger className="w-44" aria-label="Responsável">
        <SelectValue>
          {(v: unknown) =>
            typeof v === "string" && v !== SEM_DONO
              ? (consultores.find((c) => c.id === v)?.nome ?? "Responsável")
              : "Sem dono (triagem)"
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={SEM_DONO}>Sem dono (triagem)</SelectItem>
        {consultores.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.nome}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Compositor do histórico: tipo do contato, resumo opcional e "Registrar contato". */
export function ParceiroRegistrarContato({ parceiroId }: { parceiroId: string }) {
  const router = useRouter();
  const [tipo, setTipo] = useState<string>("whatsapp");
  const [conteudo, setConteudo] = useState("");
  const [busy, setBusy] = useState(false);

  async function registrar() {
    setBusy(true);
    try {
      const res = await fetch(`/api/parceiros/${parceiroId}/interacoes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tipo, conteudo: conteudo || null }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(mensagemDeErro(json, "registrar o contato"));
        setBusy(false);
        return;
      }
      setConteudo("");
      toast.success("Contato registrado.");
      router.refresh();
    } catch {
      toast.error(naoFoiPossivel("registrar o contato", "Verifique a conexão e tente de novo."));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-line bg-card p-3">
      <Textarea
        value={conteudo}
        onChange={(e) => setConteudo(e.target.value)}
        rows={2}
        placeholder="Resumo do contato (opcional)"
        aria-label="Resumo do contato"
      />
      <div className="flex items-center gap-2">
        <Select value={tipo} onValueChange={(v) => setTipo(v ?? "whatsapp")}>
          <SelectTrigger className="w-36" aria-label="Tipo de contato">
            <SelectValue>
              {(v: unknown) => PARCEIRO_INTERACAO_LABEL[String(v ?? "")] ?? String(v ?? "")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {PARCEIRO_INTERACAO_TIPOS.map((t) => (
              <SelectItem key={t} value={t}>
                {PARCEIRO_INTERACAO_LABEL[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={() => void registrar()} disabled={busy} className="ml-auto">
          Registrar contato
        </Button>
      </div>
    </div>
  );
}
