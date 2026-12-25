"use client";

import {
  AlertTriangle,
  ChevronDown,
  Download,
  FileText,
  Loader2,
  Trash2,
  UserCheck,
  UserX,
  X,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { Textarea } from "@/components/ui/textarea";
import type { Perfil } from "@/lib/auth/types";
import {
  MOTIVOS_DESQUALIFICACAO,
  MOTIVOS_PERDIDO,
  STATUS_LEAD_LABEL,
} from "@/lib/constants";
import { openLeadsPrintWindow } from "@/lib/leads/leads-export-pdf";
import type { LeadRow } from "@/lib/leads/list-leads";
import { statusRotulo } from "@/lib/status/visual";

/** Sentinela interna de "sem consultor" no seletor do diálogo (a tela chama de "Sem dono"). */
const SEM_DONO = "__sem_dono__";

type Props = {
  selectedLeads: LeadRow[];
  consultores: { id: string; nome: string }[];
  /**
   * O que cada perfil pode fazer em lote (igual ao que o servidor aceita):
   * trocar consultor — admin e gerente; mudar status e encerrar — admin,
   * gerente e consultor (nos leads dele); excluir — só admin; exportar — todos.
   */
  perfil: Perfil;
  onDone: () => void;
  onClear: () => void;
};

/**
 * Barra de lote flutuante (plano de design, 5.7): fundo grafite, texto branco,
 * 44 px, centralizada embaixo da área de conteúdo. A lógica de cada ação é a
 * de sempre; o servidor recusa, lead por lead, o que o perfil não pode.
 */
export function LeadBulkActions({
  selectedLeads,
  consultores,
  perfil,
  onDone,
  onClear,
}: Props) {
  const [openReassign, setOpenReassign] = useState(false);
  const [openStatus, setOpenStatus] = useState(false);
  const [openEncerrar, setOpenEncerrar] = useState(false);
  const [openDelete, setOpenDelete] = useState(false);

  const podeTrocarConsultor = perfil === "admin" || perfil === "gerente";
  const podeMudarStatus = perfil !== "marketing";
  const podeExcluir = perfil === "admin";

  function handleExportCsv() {
    const csv = leadsToCsv(selectedLeads);
    downloadCsv(`leads-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    toast.success(
      `${selectedLeads.length} ${selectedLeads.length === 1 ? "lead exportado" : "leads exportados"}.`,
    );
  }

  function handleExportPdf() {
    const ok = openLeadsPrintWindow(selectedLeads);
    if (ok) {
      toast.success(
        `Gerando PDF de ${selectedLeads.length} lead${selectedLeads.length === 1 ? "" : "s"}…`,
      );
    } else {
      toast.error(
        "Não foi possível abrir a janela de impressão. Permita pop-ups para este site e tente de novo.",
      );
    }
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label="Ações em lote"
        className="fixed bottom-6 left-1/2 z-40 flex h-11 max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 rounded-lg bg-charcoal-800 px-2 text-sm text-white shadow-elev-lg md:left-[calc(50%+116px)]"
      >
        <span className="px-2 font-medium whitespace-nowrap">
          {selectedLeads.length}{" "}
          {selectedLeads.length === 1 ? "selecionado" : "selecionados"}
        </span>
        <span aria-hidden className="mx-1 h-5 w-px bg-white/20" />
        {podeTrocarConsultor && (
          <BulkButton icon={UserCheck} label="Trocar consultor" onClick={() => setOpenReassign(true)} />
        )}
        {podeMudarStatus && (
          <BulkButton icon={UserCheck} label="Mudar status" onClick={() => setOpenStatus(true)} />
        )}
        {podeMudarStatus && (
          <BulkButton icon={UserX} label="Encerrar" onClick={() => setOpenEncerrar(true)} />
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="text-white hover:bg-white/10 hover:text-white aria-expanded:bg-white/10 aria-expanded:text-white"
              >
                <Download className="size-3.5" aria-hidden /> Exportar
                <ChevronDown className="size-3.5 opacity-60" aria-hidden />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={handleExportCsv}>
              <Download className="size-3.5" /> Planilha (CSV)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleExportPdf}>
              <FileText className="size-3.5" /> Tabela em PDF
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {podeExcluir && (
          <BulkButton icon={Trash2} label="Excluir" onClick={() => setOpenDelete(true)} />
        )}
        <span aria-hidden className="mx-1 h-5 w-px bg-white/20" />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Limpar seleção"
          title="Limpar seleção"
          onClick={onClear}
          className="text-white hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" aria-hidden />
        </Button>
      </div>

      {podeTrocarConsultor && (
        <BulkReassignDialog
          open={openReassign}
          onOpenChange={setOpenReassign}
          leads={selectedLeads}
          consultores={consultores}
          onDone={() => {
            setOpenReassign(false);
            onDone();
          }}
        />
      )}
      {podeMudarStatus && (
        <BulkStatusDialog
          open={openStatus}
          onOpenChange={setOpenStatus}
          leads={selectedLeads}
          onDone={() => {
            setOpenStatus(false);
            onDone();
          }}
        />
      )}
      {podeMudarStatus && (
        <BulkEncerrarDialog
          open={openEncerrar}
          onOpenChange={setOpenEncerrar}
          leads={selectedLeads}
          onDone={() => {
            setOpenEncerrar(false);
            onDone();
          }}
        />
      )}
      {podeExcluir && (
        <BulkDeleteDialog
          open={openDelete}
          onOpenChange={setOpenDelete}
          leads={selectedLeads}
          onDone={() => {
            setOpenDelete(false);
            onDone();
          }}
        />
      )}
    </>
  );
}

function BulkButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      className="text-white hover:bg-white/10 hover:text-white"
    >
      <Icon className="size-3.5" aria-hidden /> {label}
    </Button>
  );
}

function BulkReassignDialog({
  open,
  onOpenChange,
  leads,
  consultores,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  leads: LeadRow[];
  consultores: { id: string; nome: string }[];
  onDone: () => void;
}) {
  const [consultorId, setConsultorId] = useState<string>(SEM_DONO);
  const [pending, setPending] = useState(false);

  async function handleConfirm() {
    setPending(true);
    const targetId = consultorId === SEM_DONO ? null : consultorId;
    let success = 0;
    let failed = 0;
    for (const lead of leads) {
      const res = await fetch(`/api/leads/${lead.id}/atribuicao`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ consultorId: targetId }),
      });
      if (res.ok) success++;
      else failed++;
    }
    setPending(false);
    if (failed === 0) toast.success(`Consultor trocado em ${success} leads.`);
    else
      toast.error(
        `Consultor trocado em ${success} leads; ${failed} não puderam ser alterados. Abra a ficha: pode faltar o registro de uma reunião.`,
      );
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Trocar consultor de {leads.length} leads</DialogTitle>
          <DialogDescription>
            Escolha quem passa a atender. A troca é feita um lead por vez.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Select value={consultorId} onValueChange={(v) => setConsultorId(v ?? SEM_DONO)} disabled={pending}>
            <SelectTrigger>
              <SelectValue>
                {(v: unknown) => {
                  if (v === SEM_DONO || !v) return "Sem dono";
                  return consultores.find((c) => c.id === v)?.nome ?? String(v);
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_DONO}>Sem dono</SelectItem>
              {consultores.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BulkStatusDialog({
  open,
  onOpenChange,
  leads,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  leads: LeadRow[];
  onDone: () => void;
}) {
  const [novoStatus, setNovoStatus] = useState<string>("");
  const [pending, setPending] = useState(false);
  const statuses = useStatusConfig();
  // Só as etapas em andamento, na ordem e com os nomes da configuração do
  // admin. Encerrar e fechar pedem dados extras e têm o próprio fluxo.
  const emAndamento = useMemo(
    () =>
      statuses
        .filter((s) => s.ativo !== false && !s.eTerminal)
        .sort((a, b) => a.ordem - b.ordem),
    [statuses],
  );

  async function handleConfirm() {
    if (!novoStatus) return;
    setPending(true);
    let success = 0;
    let failed = 0;
    for (const lead of leads) {
      const res = await fetch(`/api/leads/${lead.id}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: novoStatus }),
      });
      if (res.ok) success++;
      else failed++;
    }
    setPending(false);
    if (failed === 0) toast.success(`Status atualizado em ${success} leads.`);
    else
      toast.error(
        `Status atualizado em ${success} leads; ${failed} não puderam ser alterados. Abra a ficha: pode faltar o registro de uma reunião.`,
      );
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mudar status de {leads.length} leads</DialogTitle>
          <DialogDescription>
            Para fechar um lead, abra a ficha: o fechamento pede banco, valor e comissão. Para perder ou
            desqualificar vários de uma vez, use &ldquo;Encerrar&rdquo;.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Select value={novoStatus} onValueChange={(v) => setNovoStatus(v ?? "")} disabled={pending}>
            <SelectTrigger>
              <SelectValue placeholder="Escolha o novo status">
                {(v: unknown) =>
                  typeof v === "string" && v ? statusRotulo(v, statuses, STATUS_LEAD_LABEL) : null
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {emAndamento.map((s) => (
                <SelectItem key={s.key} value={s.key}>
                  {statusRotulo(s.key, statuses, STATUS_LEAD_LABEL)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={pending || !novoStatus}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Bulk: Encerrar (marcar N leads como perdido OU desqualificado com motivo único)
// ============================================================================
//
// Combina o que era "Bulk Desqualificar" (admin only) com a opção de marcar
// como Perdido. Ambos os caminhos exigem motivo, e ambos ficam disponíveis
// para admin E consultor.
//
// Diferença Perdido vs Desqualificado:
//   - desqualificado: lead que entra fora da política (renda/imóvel/restrição)
//     ou virou inviável a priori. Lista MOTIVOS_DESQUALIFICACAO.
//   - perdido: lead já qualificado que entrou no funil mas não fechou
//     (cliente desistiu, taxa não bateu, sem retorno, etc.). Lista
//     MOTIVOS_PERDIDO.
//
// O motivo escolhido (ou texto livre em "Outro") vai pra
// `motivo_desqualificacao` em todos os leads selecionados.

function BulkEncerrarDialog({
  open,
  onOpenChange,
  leads,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  leads: LeadRow[];
  onDone: () => void;
}) {
  const [statusAlvo, setStatusAlvo] =
    useState<"perdido" | "desqualificado">("perdido");
  const [motivo, setMotivo] = useState<string>("");
  const [outroMotivo, setOutroMotivo] = useState("");
  const [pending, setPending] = useState(false);

  // Lista de motivos muda conforme o status alvo. Quando o usuário troca
  // o status, resetamos o motivo selecionado pra evitar manter um motivo
  // que não faz sentido na nova lista.
  const motivosDisponiveis = useMemo(
    () =>
      statusAlvo === "perdido" ? MOTIVOS_PERDIDO : MOTIVOS_DESQUALIFICACAO,
    [statusAlvo],
  );
  const isOutro = motivo === "Outro";

  function reset() {
    setMotivo("");
    setOutroMotivo("");
    setStatusAlvo("perdido");
  }

  function handleStatusChange(novo: "perdido" | "desqualificado") {
    setStatusAlvo(novo);
    setMotivo("");
    setOutroMotivo("");
  }

  async function handleConfirm() {
    const motivoFinal = isOutro ? outroMotivo.trim() : motivo;
    if (!motivoFinal) {
      toast.error("Escolha um motivo para continuar.");
      return;
    }
    setPending(true);
    let success = 0;
    let failed = 0;
    // Sequencial pra preservar a ordem do audit log e evitar saturar o
    // backend. Pra 50 leads a UX já é OK; bulks maiores podem virar fila
    // server-side numa v2.
    for (const lead of leads) {
      const res = await fetch(`/api/leads/${lead.id}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status: statusAlvo,
          motivoDesqualificacao: motivoFinal,
        }),
      });
      if (res.ok) success++;
      else failed++;
    }
    setPending(false);
    const labelStatus = statusAlvo === "perdido" ? "perdidos" : "desqualificados";
    if (failed === 0) toast.success(`${success} leads marcados como ${labelStatus}.`);
    else
      toast.error(
        `${success} leads marcados como ${labelStatus}; ${failed} não puderam ser alterados. Abra a ficha: pode faltar o registro de uma reunião.`,
      );
    reset();
    onDone();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !pending) {
          onOpenChange(false);
          reset();
        } else if (o) {
          onOpenChange(true);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Encerrar {leads.length} leads</DialogTitle>
          <DialogDescription>
            Marque os leads selecionados como{" "}
            <strong>perdido</strong> ou <strong>desqualificado</strong>.
            O mesmo motivo será aplicado a todos.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Status final</Label>
            <Select
              value={statusAlvo}
              onValueChange={(v) =>
                handleStatusChange((v ?? "perdido") as "perdido" | "desqualificado")
              }
              disabled={pending}
            >
              <SelectTrigger>
                <SelectValue>
                  {(v: unknown) => {
                    if (v === "perdido") return "Perdido — entrou no funil, não fechou";
                    if (v === "desqualificado")
                      return "Desqualificado — fora da política";
                    return "";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="perdido">
                  <div className="flex flex-col">
                    <span>Perdido</span>
                    <span className="text-2xs text-fg-tertiary">
                      Lead entrou no funil mas não fechou
                    </span>
                  </div>
                </SelectItem>
                <SelectItem value="desqualificado">
                  <div className="flex flex-col">
                    <span>Desqualificado</span>
                    <span className="text-2xs text-fg-tertiary">
                      Lead fora da política (renda, imóvel ou restrição)
                    </span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Select
              value={motivo}
              onValueChange={(v) => setMotivo(v ?? "")}
              disabled={pending}
            >
              <SelectTrigger>
                <SelectValue placeholder="Escolha um motivo" />
              </SelectTrigger>
              <SelectContent>
                {motivosDisponiveis.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {isOutro && (
            <div className="space-y-1.5">
              <Label htmlFor="outro-motivo-bulk">Descreva</Label>
              <Textarea
                id="outro-motivo-bulk"
                rows={3}
                value={outroMotivo}
                onChange={(e) => setOutroMotivo(e.currentTarget.value)}
                placeholder="Ex: Sem retorno após 5 tentativas em 14 dias."
                disabled={pending}
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
              reset();
            }}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={pending || !motivo || (isOutro && !outroMotivo.trim())}
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            {statusAlvo === "perdido" ? "Marcar como perdido" : "Desqualificar"} {leads.length}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Bulk: Excluir (PERMANENTE) — confirmação digitando "EXCLUIR"
// ============================================================================

function BulkDeleteDialog({
  open,
  onOpenChange,
  leads,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  leads: LeadRow[];
  onDone: () => void;
}) {
  const [confirmacao, setConfirmacao] = useState("");
  const [pending, setPending] = useState(false);

  const podeConfirmar = confirmacao === "EXCLUIR";

  function reset() {
    setConfirmacao("");
  }

  async function handleConfirm() {
    if (!podeConfirmar) return;
    setPending(true);
    let success = 0;
    let failed = 0;
    for (const lead of leads) {
      const res = await fetch(`/api/leads/${lead.id}`, { method: "DELETE" });
      if (res.ok) success++;
      else failed++;
    }
    setPending(false);
    if (failed === 0) toast.success(`${success} leads excluídos.`);
    else
      toast.error(
        `${success} leads excluídos; ${failed} não puderam ser excluídos. Tente de novo.`,
      );
    reset();
    onDone();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !pending) {
          onOpenChange(false);
          reset();
        } else if (o) {
          onOpenChange(true);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-danger-fg">
            <AlertTriangle className="size-4" aria-hidden />
            Excluir {leads.length} leads permanentemente
          </DialogTitle>
          <DialogDescription>
            Esta ação é <strong>irreversível</strong>. Todos os dados associados
            (interações, alertas SLA, propostas a bancos, duplicidades
            pendentes) também serão removidos em cascata. Audit log preserva o
            histórico de quem excluiu.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 rounded-md border border-danger-border bg-danger-bg p-3">
          <p className="text-sm">
            <strong>{leads.length}</strong> lead{leads.length === 1 ? "" : "s"} ser
            {leads.length === 1 ? "á" : "ão"} excluído{leads.length === 1 ? "" : "s"}.
          </p>
          <ul className="max-h-32 space-y-0.5 overflow-y-auto text-xs text-fg-secondary">
            {leads.slice(0, 12).map((l) => (
              <li key={l.id} className="truncate">
                · {l.nome}
              </li>
            ))}
            {leads.length > 12 && <li>· … e mais {leads.length - 12}</li>}
          </ul>
          <div className="space-y-1.5 pt-2">
            <Label htmlFor="confirma-excluir" className="text-xs">
              Para confirmar, digite{" "}
              <strong className="rounded bg-muted px-1.5 py-0.5 font-semibold">EXCLUIR</strong>
            </Label>
            <Input
              id="confirma-excluir"
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.currentTarget.value)}
              placeholder="EXCLUIR"
              disabled={pending}
              autoComplete="off"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
              reset();
            }}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive-solid"
            onClick={handleConfirm}
            disabled={pending || !podeConfirmar}
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            <Trash2 className="size-4" aria-hidden />
            Excluir {leads.length}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== CSV =====

function escapeCsv(value: unknown): string {
  if (value == null) return "";
  const s = String(value);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function leadsToCsv(leads: LeadRow[]): string {
  const headers = [
    "id",
    "nome",
    "cpf",
    "email",
    "whatsapp",
    "cidade",
    "estado",
    "status",
    "valor_credito",
    "valor_imovel",
    "origem",
    "consultor",
    "ultimo_contato",
    "criado_em",
  ];
  const rows = leads.map((l) =>
    [
      l.id,
      l.nome,
      l.cpf ?? "",
      l.email ?? "",
      l.whatsapp ?? "",
      l.cidade ?? "",
      l.estado ?? "",
      l.status,
      l.valorCreditoCentavos != null ? (l.valorCreditoCentavos / 100).toFixed(2) : "",
      l.valorImovelCentavos != null ? (l.valorImovelCentavos / 100).toFixed(2) : "",
      l.origem ?? "",
      l.consultorNome ?? "",
      l.ultimoContato ? new Date(l.ultimoContato).toISOString() : "",
      l.createdAt ? new Date(l.createdAt).toISOString() : "",
    ]
      .map(escapeCsv)
      .join(","),
  );
  return [headers.join(","), ...rows].join("\n");
}

function downloadCsv(filename: string, content: string) {
  const blob = new Blob([`﻿${content}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
