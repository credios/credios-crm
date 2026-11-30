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

import { resumirAcao, resumirCondicoes } from "./regras-texto";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { AcaoTipo, RoutingRule } from "@/lib/routing/types";
import { cn } from "@/lib/utils";

type Props = {
  rules: RoutingRule[];
  usuarios: { id: string; nome: string }[];
  onReorder: (newOrder: RoutingRule[]) => void;
  onEdit: (rule: RoutingRule) => void;
  onDelete: (rule: RoutingRule) => void;
  onToggleAtiva: (rule: RoutingRule, ativa: boolean) => void;
};

export function RulesList({
  rules,
  usuarios,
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
    const oldIdx = rules.findIndex((r) => r.id === active.id);
    const newIdx = rules.findIndex((r) => r.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    onReorder(arrayMove(rules, oldIdx, newIdx));
  }

  if (rules.length === 0) {
    return (
      <EmptyState
        title="Nenhuma regra criada"
        description="Sem regras, todo lead novo fica sem dono. Crie uma regra para distribuir automaticamente."
      />
    );
  }

  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={rules.map((r) => r.id)} strategy={verticalListSortingStrategy}>
        <ul className="space-y-2">
          {rules.map((r) => (
            <RuleRow
              key={r.id}
              rule={r}
              usuarios={usuarios}
              onEdit={() => onEdit(r)}
              onDelete={() => onDelete(r)}
              onToggleAtiva={(ativa) => onToggleAtiva(r, ativa)}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function RuleRow({
  rule,
  usuarios,
  onEdit,
  onDelete,
  onToggleAtiva,
}: {
  rule: RoutingRule;
  usuarios: { id: string; nome: string }[];
  onEdit: () => void;
  onDelete: () => void;
  onToggleAtiva: (ativa: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: rule.id });
  const [confirmingDelete, setConfirmingDelete] = useState(false);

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
        !rule.ativa && "opacity-60",
      )}
    >
      <button
        type="button"
        className="flex cursor-grab items-center self-stretch text-fg-tertiary hover:text-fg-primary"
        aria-label={`Mudar a ordem de ${rule.nome}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium text-fg-primary">{rule.nome}</h3>
          {!rule.ativa && <Badge variant="neutral">Desativada</Badge>}
          <Badge variant="outline">Prioridade {rule.prioridade}</Badge>
        </div>
        <p className="text-xs text-fg-secondary">
          <span className="font-medium text-fg-primary">Quando:</span>{" "}
          {resumirCondicoes(rule.condicoes)}
        </p>
        <p className="text-xs text-fg-secondary">
          <span className="font-medium text-fg-primary">Faz:</span>{" "}
          {resumirAcao(rule.acao as AcaoTipo, rule.parametros, usuarios)}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Switch
          checked={rule.ativa}
          onCheckedChange={(v) => onToggleAtiva(v === true)}
          aria-label={rule.ativa ? "Desativar regra" : "Ativar regra"}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onEdit}
          aria-label={`Editar ${rule.nome}`}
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
            aria-label={`Excluir ${rule.nome}`}
          >
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
    </li>
  );
}
