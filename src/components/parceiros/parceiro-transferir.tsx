"use client";

import { ArrowRightLeft, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/leads/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";

// Transferir parceiro(s) para outro responsável (admin e gerente). Num
// parceiro só, mostra os leads em aberto com a seleção padrão: os que estão
// no começo vão junto; documentação em diante fica com quem atende.

export type ResponsavelOpcao = { id: string; nome: string };

type LeadAberto = {
  id: string;
  nome: string;
  status: string;
  consultorNome: string | null;
  acompanha: boolean;
};

const TRIAGEM = "__triagem__";

export function ParceiroTransferir({
  parceiroIds,
  responsavelAtualId,
  responsaveis,
  rotulo,
  variant = "outline",
  size = "default",
  onFeito,
}: {
  parceiroIds: string[];
  /** Só com um parceiro: tira o atual da lista. */
  responsavelAtualId?: string | null;
  responsaveis: ResponsavelOpcao[];
  rotulo?: string;
  variant?: "outline" | "ghost" | "default";
  size?: "default" | "sm";
  onFeito?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)} disabled={!parceiroIds.length}>
        <ArrowRightLeft className="size-4" /> {rotulo ?? "Transferir"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          {open && (
            <Formulario
              parceiroIds={parceiroIds}
              responsavelAtualId={responsavelAtualId ?? null}
              responsaveis={responsaveis}
              onFechar={() => setOpen(false)}
              onFeito={onFeito}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Formulario({
  parceiroIds,
  responsavelAtualId,
  responsaveis,
  onFechar,
  onFeito,
}: {
  parceiroIds: string[];
  responsavelAtualId: string | null;
  responsaveis: ResponsavelOpcao[];
  onFechar: () => void;
  onFeito?: () => void;
}) {
  const router = useRouter();
  const um = parceiroIds.length === 1;
  const [para, setPara] = useState<string>("");
  const [motivo, setMotivo] = useState("");
  const [leads, setLeads] = useState<LeadAberto[] | null>(um ? null : []);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!um) return;
    let vivo = true;
    void fetch(`/api/parceiros/${parceiroIds[0]}/transferencia`)
      .then((r) => r.json())
      .then((j: { leads?: LeadAberto[] }) => {
        if (!vivo) return;
        const lista = j.leads ?? [];
        setLeads(lista);
        setMarcados(new Set(lista.filter((l) => l.acompanha).map((l) => l.id)));
      })
      .catch(() => vivo && setLeads([]));
    return () => {
      vivo = false;
    };
  }, [um, parceiroIds]);

  async function transferir() {
    setErro(null);
    if (!para) return setErro("Escolha o novo responsável.");
    setBusy(true);
    const consultorId = para === TRIAGEM ? null : para;
    try {
      const res = um
        ? await fetch(`/api/parceiros/${parceiroIds[0]}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              consultorId,
              leadIds: [...marcados],
              motivoTransferencia: motivo.trim() || null,
            }),
          })
        : await fetch("/api/parceiros/transferir", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ parceiroIds, consultorId, motivo: motivo.trim() || null }),
          });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        transferidos?: number;
        leadsMovidos?: number;
      };
      if (!res.ok) {
        setErro(mensagemDeErro(json, "transferir"));
        setBusy(false);
        return;
      }
      toast.success(
        um
          ? `Parceiro transferido${marcados.size ? ` com ${marcados.size} lead(s)` : ""}.`
          : `${json.transferidos ?? 0} parceiro(s) transferido(s)${json.leadsMovidos ? `, ${json.leadsMovidos} lead(s) junto` : ""}.`,
      );
      onFechar();
      onFeito?.();
      router.refresh();
    } catch {
      setErro(naoFoiPossivel("transferir", "Verifique a conexão e tente de novo."));
    }
    setBusy(false);
  }

  const opcoes = responsaveis.filter((r) => r.id !== responsavelAtualId);

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {um ? "Transferir parceiro" : `Transferir ${parceiroIds.length} parceiros`}
        </DialogTitle>
        <DialogDescription>
          O novo responsável passa a receber os leads que {um ? "este parceiro indicar" : "eles indicarem"}.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        {erro && (
          <Alert variant="danger">
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-1.5">
          <Label>Novo responsável</Label>
          <Select value={para} onValueChange={(v) => setPara(v ?? "")}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Escolha">
                {(v: unknown) =>
                  v === TRIAGEM
                    ? "Triagem (sem responsável)"
                    : (opcoes.find((o) => o.id === v)?.nome ?? null)
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {opcoes.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.nome}
                </SelectItem>
              ))}
              <SelectItem value={TRIAGEM}>Triagem (sem responsável)</SelectItem>
            </SelectContent>
          </Select>
          {opcoes.length === 0 && (
            <p className="text-xs text-fg-secondary">
              Ninguém mais tem o módulo de parceiros. Ligue em Configurações → Usuários.
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tr-motivo">Motivo (opcional)</Label>
          <Input
            id="tr-motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ex.: redistribuição da carteira"
          />
        </div>

        {um && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Leads em andamento</p>
            {leads === null ? (
              <p className="text-sm text-fg-secondary">
                <Loader2 className="mr-1 inline size-3.5 animate-spin" /> Carregando…
              </p>
            ) : leads.length === 0 ? (
              <p className="text-sm text-fg-secondary">Nenhum lead em andamento.</p>
            ) : (
              <>
                <p className="text-xs text-fg-secondary">
                  Marcados vão para o novo responsável. Os que já estão em documentação ou
                  negociação ficam com quem atende — marque se quiser levar mesmo assim.
                </p>
                <ul className="max-h-56 divide-y divide-line-subtle overflow-y-auto rounded-lg border border-line-subtle">
                  {leads.map((l) => (
                    <li key={l.id}>
                      <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm">
                        <Checkbox
                          checked={marcados.has(l.id)}
                          onCheckedChange={(v) =>
                            setMarcados((s) => {
                              const n = new Set(s);
                              if (v === true) n.add(l.id);
                              else n.delete(l.id);
                              return n;
                            })
                          }
                          aria-label={`Levar ${l.nome}`}
                        />
                        <span className="min-w-0 flex-1 truncate">{l.nome}</span>
                        <span className="hidden text-xs text-fg-tertiary sm:inline">
                          {l.consultorNome ?? "sem dono"}
                        </span>
                        <StatusBadge status={l.status} />
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {!um && (
          <p className="text-xs text-fg-secondary">
            De cada parceiro, os leads ainda no começo vão junto; os que estão em documentação ou
            negociação ficam com quem atende.
          </p>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onFechar} disabled={busy}>
          Cancelar
        </Button>
        <Button onClick={() => void transferir()} disabled={busy || !para}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          Transferir
        </Button>
      </DialogFooter>
    </>
  );
}
