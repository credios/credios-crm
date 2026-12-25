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
import { ChevronRight, GripVertical, Pencil, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { STATUS_LEAD_LABEL } from "@/lib/constants";
import {
  doCatalogo,
  nomeDaMensagem,
  situacaoDaMensagem,
  SITUACOES,
} from "@/lib/mensagens/catalogo";
import type { UsoDaMensagem } from "@/lib/mensagens/usos";
import { statusRotulo } from "@/lib/status/visual";
import { cn } from "@/lib/utils";

import type { TemplateRow } from "./template-edit-dialog";

// As mensagens agrupadas pela SITUAÇÃO em que o consultor as procura, na mesma
// ordem do menu dele. As desativadas ficam recolhidas no fim: o CRM ainda as
// reconhece quando saem do celular.

type Props = {
  /** Mensagens de um produto. */
  templates: TemplateRow[];
  usos: Record<string, UsoDaMensagem[]>;
  /** A nova ordem de um grupo. */
  onReorder: (grupo: TemplateRow[]) => void;
  onEdit: (t: TemplateRow) => void;
  onDelete: (t: TemplateRow) => void;
  onToggleAtiva: (t: TemplateRow, ativa: boolean) => void;
};

export function TemplatesList({ templates, ...acoes }: Props) {
  const [verDesativadas, setVerDesativadas] = useState(false);
  const ativas = templates.filter((t) => t.ativa);
  const desativadas = templates.filter((t) => !t.ativa);

  if (templates.length === 0) {
    return (
      <EmptyState
        title="Nenhuma mensagem pronta"
        description="Crie mensagens para acelerar o contato dos consultores pelo WhatsApp."
      />
    );
  }

  return (
    <div className="space-y-6">
      {SITUACOES.map((s) => {
        const grupo = ativas.filter((t) => situacaoDaMensagem(t) === s.id);
        if (grupo.length === 0) return null;
        return (
          <section key={s.id} aria-label={s.nome}>
            <h2 className="mb-2 text-sm font-medium text-fg-primary">
              {s.nome} <span className="font-normal text-fg-tertiary tabular-nums">{grupo.length}</span>
            </h2>
            <Grupo templates={grupo} {...acoes} />
          </section>
        );
      })}

      {desativadas.length > 0 && (
        <section aria-label="Desativadas">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={verDesativadas}
            onClick={() => setVerDesativadas((v) => !v)}
          >
            <ChevronRight className={cn("size-4 transition-transform", verDesativadas && "rotate-90")} />
            Desativadas <span className="text-fg-tertiary tabular-nums">{desativadas.length}</span>
          </Button>
          {verDesativadas && (
            <div className="mt-2">
              <p className="mb-2 text-xs text-fg-secondary">
                Não aparecem para o consultor. O CRM ainda as reconhece quando saem do celular dele.
              </p>
              <Grupo templates={desativadas} {...acoes} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Grupo({
  templates,
  usos,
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

  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={templates.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <ul className="divide-y divide-line-subtle rounded-lg border border-line bg-card">
          {templates.map((t) => (
            <Row
              key={t.id}
              template={t}
              usos={usos[t.id] ?? []}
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
  usos,
  onEdit,
  onDelete,
  onToggleAtiva,
}: {
  template: TemplateRow;
  usos: UsoDaMensagem[];
  onEdit: () => void;
  onDelete: () => void;
  onToggleAtiva: (ativa: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: template.id });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const statuses = useStatusConfig();
  const etapa = (key: string) => statusRotulo(key, statuses, STATUS_LEAD_LABEL);
  const nome = nomeDaMensagem(template.nome);
  const etapas = template.statusAplicavel ?? [];

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
      }}
      className="flex items-start gap-2 bg-card p-3 first:rounded-t-lg last:rounded-b-lg"
    >
      <button
        type="button"
        className="mt-0.5 cursor-grab touch-none text-fg-tertiary hover:text-fg-primary"
        aria-label={`Mudar a ordem de ${nome}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>

      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-medium text-fg-primary">{nome}</h3>
        <p className="text-xs text-fg-secondary">
          {doCatalogo(template.id)?.quandoUsar ?? template.conteudo.slice(0, 160)}
        </p>
        <p className="mt-1 text-xs text-fg-tertiary">
          {etapas.length > 0
            ? `Aparece em ${etapas.map(etapa).join(", ")}`
            : "Aparece só em “Outras situações”"}
          {usos.length > 0 &&
            `. É da ${usos.map((u) => `${u.tarefa}ª tarefa de ${etapa(u.status)}${u.ligada ? "" : " (desligada)"}`).join(" e da ")}`}
          .
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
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
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmingDelete(false)}>
              Cancelar
            </Button>
          </>
        ) : (
          <>
            <Switch
              checked={template.ativa}
              onCheckedChange={(v) => onToggleAtiva(v === true)}
              aria-label={template.ativa ? `Desativar ${nome}` : `Ativar ${nome}`}
            />
            <Button type="button" variant="ghost" size="icon-sm" onClick={onEdit} aria-label={`Editar ${nome}`}>
              <Pencil className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Excluir ${nome}`}
            >
              <Trash2 className="size-4" />
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
