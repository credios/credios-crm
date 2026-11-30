"use client";

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Pencil, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { STATUS_LEAD_LABEL } from "@/lib/constants";
import { PRODUTO_LABEL_CURTO, type Produto } from "@/lib/produtos";
import { statusRotulo } from "@/lib/status/visual";
import { cn } from "@/lib/utils";

import type { TemplateRow } from "./template-edit-dialog";

type Props = {
  templates: TemplateRow[];
  onReorder: (next: TemplateRow[]) => void;
  onEdit: (t: TemplateRow) => void;
  onDelete: (t: TemplateRow) => void;
  onToggleAtiva: (t: TemplateRow, ativa: boolean) => void;
};

export function TemplatesList({
  templates,
  onReorder,
  onEdit,
  onDelete,
  onToggleAtiva,
}: Props) {
  // ID estável: sem ele o `aria-describedby` do dnd-kit difere entre o servidor
  // e o cliente (erro de hidratação).
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = templates.findIndex((t) => t.id === active.id);
    const newIdx = templates.findIndex((t) => t.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    onReorder(arrayMove(templates, oldIdx, newIdx));
  }

  if (templates.length === 0) {
    return (
      <EmptyState
        title="Nenhuma mensagem pronta"
        description="Crie mensagens para acelerar o contato dos consultores pelo WhatsApp."
      />
    );
  }

  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={templates.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <ul className="space-y-2">
          {templates.map((t) => (
            <Row
              key={t.id}
              template={t}
              onEdit={() => onEdit(t)}
              onDelete={() => onDelete(t)}
              onToggleAtiva={(v) => onToggleAtiva(t, v)}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function Row({
  template,
  onEdit,
  onDelete,
  onToggleAtiva,
}: {
  template: TemplateRow;
  onEdit: () => void;
  onDelete: () => void;
  onToggleAtiva: (ativa: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: template.id });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const statuses = useStatusConfig();

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex items-start gap-3 rounded-lg border border-line bg-card p-3",
        !template.ativa && "opacity-60",
      )}
    >
      <button
        type="button"
        className="flex cursor-grab items-center self-stretch text-fg-tertiary hover:text-fg-primary"
        aria-label={`Mudar a ordem de ${template.nome}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium text-fg-primary">{template.nome}</h3>
          {!template.ativa && <Badge variant="neutral">Desativada</Badge>}
          {template.produto !== "CGI" && (
            <Badge variant="outline">
              {PRODUTO_LABEL_CURTO[template.produto as Produto] ?? template.produto}
            </Badge>
          )}
        </div>
        <p className="line-clamp-2 text-xs text-fg-secondary">{template.conteudo}</p>
        <div className="mt-1 flex flex-wrap gap-1">
          {(template.statusAplicavel ?? []).map((s) => (
            <Badge key={s} variant="outline">
              {statusRotulo(s, statuses, STATUS_LEAD_LABEL)}
            </Badge>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Switch
          checked={template.ativa}
          onCheckedChange={(v) => onToggleAtiva(v === true)}
          aria-label={template.ativa ? "Desativar mensagem" : "Ativar mensagem"}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onEdit}
          aria-label={`Editar ${template.nome}`}
        >
          <Pencil className="size-4" />
        </Button>
        {confirmingDelete ? (
          <>
            <Button
              type="button"
              variant="destructive-solid"
              size="sm"
              onClick={() => {
                setConfirmingDelete(false);
                onDelete();
              }}
            >
              Excluir
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setConfirmingDelete(false)}
            >
              Cancelar
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setConfirmingDelete(true)}
            aria-label={`Excluir ${template.nome}`}
          >
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
    </li>
  );
}
