"use client";

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Eye,
  EyeOff,
  GripVertical,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { AreaFormulario } from "./configuracoes-nav";
import { chaveDoStatus } from "./status-chave";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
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
import type { StatusConfig } from "@/lib/status/queries";
import { cn } from "@/lib/utils";

type Props = { initial: StatusConfig[] };

export function StatusConfigList({ initial }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [items, setItems] = useState<StatusConfig[]>(initial);
  const [editing, setEditing] = useState<StatusConfig | null>(null);
  const [creating, setCreating] = useState(false);
  const [deactivating, setDeactivating] = useState<StatusConfig | null>(null);
  const [deleting, setDeleting] = useState<StatusConfig | null>(null);
  // ID estável pro DndContext — sem isso o `aria-describedby` do dnd-kit
  // varia entre SSR (counter=0) e cliente (já tem outras DndContext mounted).
  const dndId = useId();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  function handleDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIdx = items.findIndex((i) => i.id === active.id);
    const newIdx = items.findIndex((i) => i.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    const next = arrayMove(items, oldIdx, newIdx);
    // Reatribui ordem incrementalmente (10, 20, 30...) pra ter espaço
    // entre vizinhos sem precisar reordenar tudo no futuro.
    const withOrdem = next.map((s, i) => ({ ...s, ordem: (i + 1) * 10 }));
    setItems(withOrdem);
    // Persiste no servidor
    void fetch("/api/configuracoes/status/reorder", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ordem: withOrdem.map((s) => ({ key: s.key, ordem: s.ordem })),
      }),
    })
      .then((res) => {
        if (!res.ok) {
          toast.error(naoFoiPossivel("salvar a nova ordem", "A lista voltou como estava."));
          setItems(initial);
        }
      })
      .catch(() => {
        toast.error(naoFoiPossivel("salvar a nova ordem", "Verifique a conexão e tente de novo."));
        setItems(initial);
      });
  }

  function refresh() {
    startTransition(() => router.refresh());
  }

  return (
    <AreaFormulario>
      <PageHeader
        title="Status"
        description="As etapas do funil. Arraste para mudar a ordem; ao desativar uma etapa, os leads dela passam para outra."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Novo status
          </Button>
        }
      />

      <div className="overflow-hidden rounded-xl border border-line bg-card">
        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={items.map((i) => i.id)}
            strategy={verticalListSortingStrategy}
          >
            {items.map((s) => (
              <Row
                key={s.id}
                status={s}
                onEdit={() => setEditing(s)}
                onToggleActive={() => {
                  if (s.ativo) {
                    setDeactivating(s);
                  } else {
                    void fetch(`/api/configuracoes/status/${s.id}`, {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ ativo: true }),
                    }).then((res) => {
                      if (res.ok) {
                        toast.success(`"${s.label}" reativado.`);
                        refresh();
                      } else {
                        toast.error(naoFoiPossivel("reativar a etapa"));
                      }
                    });
                  }
                }}
                onDelete={() => setDeleting(s)}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>

      {creating && (
        <CreateDialog
          existentes={items.map((i) => i.key)}
          onOpenChange={(o) => {
            if (!o) setCreating(false);
          }}
          onSuccess={() => {
            setCreating(false);
            refresh();
          }}
        />
      )}

      {editing && (
        <EditDialog
          status={editing}
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
          onSuccess={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}

      {deactivating && (
        <DeactivateDialog
          status={deactivating}
          others={items.filter((s) => s.ativo && s.key !== deactivating.key)}
          onOpenChange={(o) => {
            if (!o) setDeactivating(null);
          }}
          onSuccess={() => {
            setDeactivating(null);
            refresh();
          }}
        />
      )}

      {deleting && (
        <DeleteDialog
          status={deleting}
          others={items.filter((s) => s.ativo && s.key !== deleting.key)}
          onOpenChange={(o) => {
            if (!o) setDeleting(null);
          }}
          onSuccess={() => {
            setDeleting(null);
            refresh();
          }}
        />
      )}
    </AreaFormulario>
  );
}

function Row({
  status,
  onEdit,
  onToggleActive,
  onDelete,
}: {
  status: StatusConfig;
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: status.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "relative flex items-center gap-2 border-b border-line-subtle bg-card px-3 py-2.5 last:border-b-0",
        isDragging && "z-10 shadow-elev-md",
        !status.ativo && "opacity-60",
      )}
    >
      <button
        type="button"
        className="cursor-grab touch-none p-1 text-fg-tertiary hover:text-fg-primary"
        aria-label={`Mudar a ordem de ${status.label}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium text-fg-primary">{status.label}</span>
        {status.eSistema && <Badge variant="outline">Do sistema</Badge>}
        {status.eTerminal && <Badge variant="neutral">Etapa final</Badge>}
        {!status.ativo && <Badge variant="neutral">Desativada</Badge>}
      </div>

      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onEdit}
        title="Editar"
        aria-label={`Editar ${status.label}`}
      >
        <Pencil className="size-4" />
      </Button>

      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onToggleActive}
        title={status.ativo ? "Desativar" : "Reativar"}
        aria-label={status.ativo ? `Desativar ${status.label}` : `Reativar ${status.label}`}
      >
        {status.ativo ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </Button>

      {/* Etapa do sistema só pode ser desativada: o código referencia a chave
          dela (modais de fechamento, motivo, bancos) e a API recusa o DELETE.
          Esconder o botão evita o caminho "clica em excluir e recebe erro". */}
      {status.eSistema ? (
        <span aria-hidden className="size-7 shrink-0" />
      ) : (
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onDelete}
          className="text-danger-fg hover:bg-danger-bg hover:text-danger-fg"
          title="Excluir"
          aria-label={`Excluir ${status.label}`}
        >
          <Trash2 className="size-4" />
        </Button>
      )}
    </div>
  );
}

function CreateDialog({
  existentes,
  onOpenChange,
  onSuccess,
}: {
  existentes: string[];
  onOpenChange: (o: boolean) => void;
  onSuccess: () => void;
}) {
  const [label, setLabel] = useState("");
  const [eTerminal, setETerminal] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleConfirm() {
    if (!label.trim()) {
      toast.error("Informe o nome da etapa.");
      return;
    }
    setPending(true);
    // A chave interna sai do nome; a pessoa não a vê nem a digita.
    const res = await fetch("/api/configuracoes/status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        label: label.trim(),
        key: chaveDoStatus(label, existentes),
        eTerminal,
      }),
    });
    setPending(false);
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      toast.error(mensagemDeErro(json, "criar a etapa"));
      return;
    }
    toast.success(`Etapa "${label.trim()}" criada.`);
    onSuccess();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Novo status</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="status-label">Nome da etapa</Label>
            <Input
              id="status-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ex.: Aguardando avaliação"
              autoFocus
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={eTerminal}
              onCheckedChange={(v) => setETerminal(v === true)}
              className="mt-0.5"
            />
            <span>
              Etapa final: o lead sai do funil ativo e não recebe alertas de atraso.
            </span>
          </label>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            Criar etapa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({
  status,
  onOpenChange,
  onSuccess,
}: {
  status: StatusConfig;
  onOpenChange: (o: boolean) => void;
  onSuccess: () => void;
}) {
  const [label, setLabel] = useState(status.label);
  const [eTerminal, setETerminal] = useState(status.eTerminal);
  const [pending, setPending] = useState(false);

  async function handleConfirm() {
    if (!label.trim()) return;
    setPending(true);
    const res = await fetch(`/api/configuracoes/status/${status.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ label: label.trim(), eTerminal }),
    });
    setPending(false);
    if (!res.ok) {
      toast.error(naoFoiPossivel("salvar a etapa"));
      return;
    }
    toast.success("Etapa atualizada.");
    onSuccess();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar etapa</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="status-edit-label">Nome da etapa</Label>
            <Input
              id="status-edit-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              autoFocus
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={eTerminal}
              onCheckedChange={(v) => setETerminal(v === true)}
              disabled={status.eSistema}
              className="mt-0.5"
            />
            <span>
              Etapa final
              {status.eSistema && (
                <span className="ml-1 text-fg-tertiary">(etapa do sistema: não pode mudar)</span>
              )}
            </span>
          </label>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeactivateDialog({
  status,
  others,
  onOpenChange,
  onSuccess,
}: {
  status: StatusConfig;
  others: StatusConfig[];
  onOpenChange: (o: boolean) => void;
  onSuccess: () => void;
}) {
  const [cascadeTo, setCascadeTo] = useState<string>("__auto__");
  const [pending, setPending] = useState(false);

  async function handleConfirm() {
    setPending(true);
    const res = await fetch(`/api/configuracoes/status/${status.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ativo: false,
        cascadeTo: cascadeTo === "__auto__" ? undefined : cascadeTo,
      }),
    });
    setPending(false);
    const json = (await res
      .json()
      .catch(() => ({}))) as { error?: string; cascade?: { target: string; movedCount: number } };
    if (!res.ok) {
      toast.error(mensagemDeErro(json, "desativar a etapa"));
      return;
    }
    if (json.cascade && json.cascade.movedCount > 0) {
      toast.success(
        `Etapa desativada. ${json.cascade.movedCount} lead${json.cascade.movedCount === 1 ? " passou" : "s passaram"} para "${json.cascade.target}".`,
      );
    } else {
      toast.success("Etapa desativada.");
    }
    onSuccess();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Desativar &quot;{status.label}&quot;</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2 text-sm">
          <p>
            A etapa some das telas, mas pode ser reativada depois. Os leads que
            estão nela passam para outra etapa:
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="cascade-to">Mover leads para</Label>
            <Select value={cascadeTo} onValueChange={(v) => setCascadeTo(v ?? "__auto__")} disabled={pending}>
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: unknown) => {
                    if (v === "__auto__" || !v) return "Automático (etapa anterior)";
                    return others.find((o) => o.key === v)?.label ?? String(v);
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__auto__">
                  Automático (a etapa anterior na ordem)
                </SelectItem>
                {others.map((o) => (
                  <SelectItem key={o.key} value={o.key}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive-solid"
            onClick={handleConfirm}
            disabled={pending}
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            Desativar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  status,
  others,
  onOpenChange,
  onSuccess,
}: {
  status: StatusConfig;
  others: StatusConfig[];
  onOpenChange: (o: boolean) => void;
  onSuccess: () => void;
}) {
  const [cascadeTo, setCascadeTo] = useState<string>("__auto__");
  const [pending, setPending] = useState(false);

  // Só etapas criadas pelo admin chegam aqui: o botão de excluir não aparece
  // nas do sistema (a API também recusa).
  async function handleConfirm() {
    setPending(true);
    const url = new URL(
      `/api/configuracoes/status/${status.id}`,
      window.location.origin,
    );
    if (cascadeTo !== "__auto__") url.searchParams.set("cascadeTo", cascadeTo);
    const res = await fetch(url.toString(), { method: "DELETE" });
    setPending(false);
    const json = (await res
      .json()
      .catch(() => ({}))) as { error?: string; cascade?: { target: string; movedCount: number } };
    if (!res.ok) {
      toast.error(mensagemDeErro(json, "excluir a etapa"));
      return;
    }
    if (json.cascade && json.cascade.movedCount > 0) {
      toast.success(
        `Etapa excluída. ${json.cascade.movedCount} lead${json.cascade.movedCount === 1 ? " passou" : "s passaram"} para "${json.cascade.target}".`,
      );
    } else {
      toast.success("Etapa excluída.");
    }
    onSuccess();
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Excluir &quot;{status.label}&quot;</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2 text-sm">
          <p>
            <strong className="text-danger-fg">Não dá para desfazer.</strong> Os leads
            que estão nesta etapa passam para outra:
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="del-cascade-to">Mover leads para</Label>
            <Select value={cascadeTo} onValueChange={(v) => setCascadeTo(v ?? "__auto__")} disabled={pending}>
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: unknown) => {
                    if (v === "__auto__" || !v) return "Automático (etapa anterior)";
                    return others.find((o) => o.key === v)?.label ?? String(v);
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__auto__">
                  Automático (a etapa anterior na ordem)
                </SelectItem>
                {others.map((o) => (
                  <SelectItem key={o.key} value={o.key}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button variant="destructive-solid" onClick={handleConfirm} disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            Excluir etapa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
