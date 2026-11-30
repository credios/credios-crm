"use client";

import { Loader2, Pencil, Trash2 } from "lucide-react";
import { useState, type Dispatch, type SetStateAction } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatLong, formatRelative } from "@/lib/formatters/date";
import { tituloECorpoDaAnotacao } from "@/lib/leads/atividade";

// ============================================================================
// Anotações fixas no topo da Atividade (plano de design, 2.4.3) — texto livre
// editável (tabela lead_anotacoes). Quem guarda a lista (e escuta o tempo real)
// é a `LeadAtividade`; aqui ficam a apresentação, a edição e a exclusão.
// Permissões (o servidor confere também):
//   - criar/editar: admin OU consultor atribuído ao lead
//   - excluir: somente admin
// ============================================================================

export type Anotacao = {
  id: string;
  titulo: string | null;
  conteudo: string;
  autorId: string | null;
  autorNome: string | null;
  editadoEm: string | null;
  editadoPor: string | null;
  createdAt: string;
  updatedAt: string;
};

const MAX_CONTEUDO = 10_000;

type Props = {
  leadId: string;
  /** Mais recente primeiro. */
  anotacoes: Anotacao[];
  /** Quem pode editar (admin OU consultor atribuído ao lead). */
  canEdit: boolean;
  /** Quem pode excluir (só admin). */
  canDelete: boolean;
  /** Quantas mostrar antes de "ver todas". Sem limite, mostra todas. */
  limite?: number;
  onChange: Dispatch<SetStateAction<Anotacao[]>>;
};

export function AnotacoesFixas({ leadId, anotacoes, canEdit, canDelete, limite, onChange }: Props) {
  const [todas, setTodas] = useState(false);

  const [editing, setEditing] = useState<Anotacao | null>(null);
  const [editingTitulo, setEditingTitulo] = useState("");
  const [editingConteudo, setEditingConteudo] = useState("");
  const [confirmEdit, setConfirmEdit] = useState(false);
  const [pendingEdit, setPendingEdit] = useState(false);

  const [deleting, setDeleting] = useState<Anotacao | null>(null);
  const [pendingDelete, setPendingDelete] = useState(false);

  const visiveis = limite && !todas ? anotacoes.slice(0, limite) : anotacoes;
  const escondidas = anotacoes.length - visiveis.length;

  function startEdit(a: Anotacao) {
    setEditing(a);
    setEditingTitulo(a.titulo ?? "");
    setEditingConteudo(a.conteudo);
    setConfirmEdit(false);
  }

  function cancelEdit() {
    setEditing(null);
    setEditingTitulo("");
    setEditingConteudo("");
    setConfirmEdit(false);
  }

  async function saveEdit() {
    if (!editing) return;
    if (!editingConteudo.trim()) {
      toast.error("A anotação não pode ficar vazia.");
      return;
    }
    if (editingConteudo.length > MAX_CONTEUDO) {
      toast.error(`O limite é de ${MAX_CONTEUDO.toLocaleString("pt-BR")} caracteres.`);
      return;
    }
    setPendingEdit(true);
    const res = await fetch(`/api/leads/${leadId}/anotacoes/${editing.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        titulo: editingTitulo.trim() || null,
        conteudo: editingConteudo.trim(),
      }),
    });
    setPendingEdit(false);
    if (!res.ok) {
      toast.error("Não foi possível salvar a edição. Tente de novo.");
      return;
    }
    const id = editing.id;
    const titulo = editingTitulo.trim() || null;
    const conteudo = editingConteudo.trim();
    onChange((prev) =>
      prev.map((a) =>
        a.id === id ? { ...a, titulo, conteudo, editadoEm: new Date().toISOString() } : a,
      ),
    );
    toast.success("Anotação editada.");
    cancelEdit();
  }

  async function confirmDelete() {
    if (!deleting) return;
    setPendingDelete(true);
    const res = await fetch(`/api/leads/${leadId}/anotacoes/${deleting.id}`, { method: "DELETE" });
    setPendingDelete(false);
    if (!res.ok) {
      toast.error("Não foi possível excluir a anotação. Tente de novo.");
      return;
    }
    const id = deleting.id;
    onChange((prev) => prev.filter((a) => a.id !== id));
    toast.success("Anotação excluída.");
    setDeleting(null);
  }

  if (anotacoes.length === 0) return null;

  return (
    <>
      <div className="rounded-lg bg-sunken p-3">
        <div className="mb-1 flex items-center justify-between">
          <p className="text-xs font-medium text-fg-secondary">Anotações ({anotacoes.length})</p>
          {limite && anotacoes.length > limite && (
            <button
              type="button"
              onClick={() => setTodas((v) => !v)}
              className="text-xs text-text-link hover:underline"
            >
              {todas ? "ver menos" : `ver todas (${anotacoes.length})`}
            </button>
          )}
        </div>
        <ul className="divide-y divide-line-subtle">
          {visiveis.map((a) => (
            <ItemAnotacao
              key={a.id}
              anotacao={a}
              canEdit={canEdit}
              canDelete={canDelete}
              onEdit={() => startEdit(a)}
              onDelete={() => setDeleting(a)}
              expandida={todas || !limite}
            />
          ))}
        </ul>
        {escondidas > 0 && (
          <p className="pt-1 text-xs text-fg-tertiary">
            + {escondidas} {escondidas === 1 ? "anotação mais antiga" : "anotações mais antigas"}
          </p>
        )}
      </div>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && !pendingEdit && cancelEdit()}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>Editar anotação</DialogTitle>
            <DialogDescription>
              A versão anterior é substituída ao salvar, e a edição fica no histórico de auditoria.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="edit-titulo" className="text-xs">
                Título <span className="text-fg-tertiary">(opcional)</span>
              </Label>
              <Input
                id="edit-titulo"
                value={editingTitulo}
                onChange={(e) => setEditingTitulo(e.currentTarget.value)}
                maxLength={100}
                disabled={pendingEdit}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-conteudo" className="text-xs">
                Conteúdo
              </Label>
              <Textarea
                id="edit-conteudo"
                value={editingConteudo}
                onChange={(e) => setEditingConteudo(e.currentTarget.value)}
                rows={8}
                maxLength={MAX_CONTEUDO}
                disabled={pendingEdit}
              />
              <p className="text-right text-2xs text-fg-tertiary">
                {editingConteudo.length.toLocaleString("pt-BR")} / {MAX_CONTEUDO.toLocaleString("pt-BR")}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={cancelEdit} disabled={pendingEdit}>
              Cancelar
            </Button>
            {!confirmEdit ? (
              <Button variant="outline" onClick={() => setConfirmEdit(true)} disabled={pendingEdit}>
                Salvar
              </Button>
            ) : (
              <Button onClick={saveEdit} disabled={pendingEdit}>
                {pendingEdit && <Loader2 className="animate-spin" />}
                Confirmar e salvar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && !pendingDelete && setDeleting(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Excluir anotação?</DialogTitle>
            <DialogDescription>
              Não dá para desfazer. A exclusão fica no histórico de auditoria.
            </DialogDescription>
          </DialogHeader>
          {deleting && (
            <div className="space-y-1 rounded-md border border-line-subtle bg-sunken p-3 text-sm">
              {deleting.titulo && <p className="font-medium text-fg-primary">{deleting.titulo}</p>}
              <p className="line-clamp-4 whitespace-pre-wrap text-fg-secondary">{deleting.conteudo}</p>
              <p className="text-xs text-fg-tertiary">
                Criada por {deleting.autorNome ?? "—"} · {formatRelative(deleting.createdAt)}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleting(null)} disabled={pendingDelete}>
              Cancelar
            </Button>
            <Button variant="destructive-solid" onClick={confirmDelete} disabled={pendingDelete}>
              {pendingDelete && <Loader2 className="animate-spin" />}
              Excluir permanentemente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ItemAnotacao({
  anotacao,
  canEdit,
  canDelete,
  onEdit,
  onDelete,
  expandida,
}: {
  anotacao: Anotacao;
  canEdit: boolean;
  canDelete: boolean;
  onEdit: () => void;
  onDelete: () => void;
  /** Mostra o corpo inteiro (em vez de duas linhas). */
  expandida: boolean;
}) {
  const { titulo, corpo } = tituloECorpoDaAnotacao(anotacao);
  return (
    <li className="group/nota py-2 first:pt-1 last:pb-0">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-fg-primary">{titulo}</p>
          {corpo && (
            <p
              className={
                expandida
                  ? "mt-0.5 whitespace-pre-wrap text-sm text-fg-secondary"
                  : "mt-0.5 line-clamp-2 whitespace-pre-wrap text-sm text-fg-secondary"
              }
            >
              {corpo}
            </p>
          )}
          <p className="mt-0.5 text-xs text-fg-tertiary">
            {anotacao.autorNome ?? "—"} ·{" "}
            <span title={formatLong(anotacao.createdAt)}>{formatRelative(anotacao.createdAt)}</span>
            {anotacao.editadoEm && (
              <span title={`Editada em ${formatLong(anotacao.editadoEm)}`}> · editada</span>
            )}
          </p>
        </div>
        {(canEdit || canDelete) && (
          <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover/nota:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
            {canEdit && (
              <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label="Editar anotação">
                <Pencil />
              </Button>
            )}
            {canDelete && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onDelete}
                aria-label="Excluir anotação"
                className="text-danger-fg hover:text-danger-fg"
              >
                <Trash2 />
              </Button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
