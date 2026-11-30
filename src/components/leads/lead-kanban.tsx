/* eslint-disable react-hooks/set-state-in-effect */
// Sync state local com props (server) quando router.refresh() trouxer dados novos:
// é um padrão de "controlled-from-server" mas o lint não distingue do anti-pattern.
"use client";

import {
  DndContext,
  DragOverlay,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
} from "@dnd-kit/core";
import { Check, Info, Lock, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { LeadFilters } from "./lead-filters";
import { LeadKanbanCard } from "./lead-kanban-card";
import { SortPicker } from "./sort-picker";
import { StatusIcon } from "./status-badge";
import { useStatusFlow } from "@/components/leads/status-flow";
import { Money } from "@/components/shared/money";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Perfil } from "@/lib/auth/types";
import { ORDENACAO_KANBAN, lerLista, type FonteRef } from "@/lib/leads/filtros-lista";
import {
  agruparPorStatus,
  alvosDeEncerramento,
  colunaEncolhida,
  colunasDoQuadro,
  colunasVazias,
  movimentoRecusado,
  type AlvoEncerramento,
  type StatusColuna,
} from "@/lib/leads/kanban-colunas";
import type { LeadRow } from "@/lib/leads/list-leads";
import { gravarOrigem } from "@/lib/nav/origem";
import { useLeadsRealtime } from "@/lib/realtime/use-leads-realtime";
import { statusVisual } from "@/lib/status/visual";
import { cn } from "@/lib/utils";

type Props = {
  leads: LeadRow[];
  consultores: { id: string; nome: string }[];
  /** Fontes ativas do banco (`tracking_sources`). */
  sources: FonteRef[];
  /** Apenas admin pode fechar leads ou tirar leads do status fechado. */
  canCloseOrReopen: boolean;
  perfil: Perfil;
  userId: string;
  /** Status ATIVOS, ordenados. Vem de listActiveStatuses(). */
  statuses: StatusColuna[];
};

type Cols = Record<string, LeadRow[]>;

// Detecção de colisão híbrida — pointerWithin segue o cursor (estilo Notion);
// fallback rectIntersection se o cursor estiver fora de qualquer droppable.
// Os alvos de encerramento ficam por cima da última coluna e são menores: no
// pointerWithin o menor retângulo vence.
const collisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  if (pointer.length > 0) return pointer;
  return rectIntersection(args);
};

/** Um movimento que pede o fluxo único de mudar status (diálogo, quando exige). */
type Movimento = {
  leadId: string;
  leadNome: string;
  produto: string;
  status: string;
  /** Colunas como estavam ao soltar, para devolver o cartão se a pessoa desistir. */
  snapshot: Cols;
  /** Falso quando o destino é um alvo de encerramento (não existe coluna dele). */
  destinoEColuna: boolean;
};

export function LeadKanban({
  leads,
  consultores,
  sources,
  canCloseOrReopen,
  perfil,
  userId,
  statuses,
}: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const statusRefs = useStatusConfig();

  // As colunas seguem o filtro Status; Fechado, Perdido e Desqualificado só
  // viram coluna se o filtro os incluir.
  const paramStatus = params.get("status");
  const incluirEncerrados = params.get("incluirEncerrados") === "1";
  const incluirFechados = params.get("incluirFechados") === "1";
  const colunas = useMemo(
    () =>
      colunasDoQuadro(statuses, {
        status: lerLista(paramStatus),
        incluirEncerrados,
        incluirFechados,
      }),
    [statuses, paramStatus, incluirEncerrados, incluirFechados],
  );
  const colunaKeys = useMemo(() => colunas.map((c) => c.key), [colunas]);
  const colunaKeysJoined = colunaKeys.join("|");
  const colunaSet = useMemo(() => new Set(colunaKeys), [colunaKeys]);
  const alvos = useMemo(
    () => alvosDeEncerramento(statuses, colunas, canCloseOrReopen && perfil !== "marketing"),
    [statuses, colunas, canCloseOrReopen, perfil],
  );
  const alvoSet = useMemo(() => new Set(alvos.map((a) => a.key)), [alvos]);
  const rotuloDe = useMemo(() => {
    const m: Record<string, string> = {};
    for (const s of statuses) m[s.key] = s.label;
    return m;
  }, [statuses]);

  // Marketing vê o quadro, mas não muda status (§5).
  const podeMover = perfil !== "marketing";

  // Estado local pra otimismo: muda na hora, server confirma depois.
  // Ressincroniza quando props chegarem novas (router.refresh / realtime).
  const [cols, setCols] = useState<Cols>(() => agruparPorStatus(leads, colunaKeys));
  const leadsKey = useMemo(
    () => leads.map((l) => `${l.id}:${l.status}`).join("|"),
    [leads],
  );
  useEffect(() => {
    setCols(agruparPorStatus(leads, colunaKeys));
  }, [leadsKey, leads, colunaKeysJoined, colunaKeys]);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [larguraDoCartao, setLarguraDoCartao] = useState<number | undefined>(undefined);
  /** Colunas vazias ao pegar o cartão: o quadro não muda de largura no meio do arrasto. */
  const [congeladas, setCongeladas] = useState<Set<string> | null>(null);
  const [movimento, setMovimento] = useState<Movimento | null>(null);
  const dndId = useId();

  useLeadsRealtime();

  // A ficha mostra "Leads /" e volta para este quadro, com os filtros de agora.
  const queryAtual = params.toString();
  useEffect(() => {
    gravarOrigem("Leads");
  }, [queryAtual]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  const flatLeads = useMemo(() => colunaKeys.flatMap((s) => cols[s] ?? []), [cols, colunaKeys]);
  const activeLead = useMemo(
    () => (activeId ? flatLeads.find((l) => l.id === activeId) ?? null : null),
    [activeId, flatLeads],
  );

  function findContainer(id: string): string | null {
    if (colunaSet.has(id)) return id;
    for (const s of colunaKeys) {
      if ((cols[s] ?? []).some((l) => l.id === id)) return s;
    }
    return null;
  }

  /** Move um lead pra coluna+índice destino, retorna novo Cols. */
  function moveLead(
    current: Cols,
    leadId: string,
    targetStatus: string,
    targetIndex: number,
  ): Cols {
    let sourceStatus: string | null = null;
    let sourceIndex = -1;
    for (const s of colunaKeys) {
      const i = (current[s] ?? []).findIndex((l) => l.id === leadId);
      if (i !== -1) {
        sourceStatus = s;
        sourceIndex = i;
        break;
      }
    }
    if (sourceStatus === null) return current;

    const lead = current[sourceStatus]![sourceIndex]!;
    const updated: Cols = { ...current };
    updated[sourceStatus] = (current[sourceStatus] ?? []).filter((l) => l.id !== leadId);
    const movedLead: LeadRow = { ...lead, status: targetStatus };
    const targetCol =
      sourceStatus === targetStatus
        ? updated[targetStatus] ?? []
        : [...(current[targetStatus] ?? [])];
    const idx = Math.max(0, Math.min(targetIndex, targetCol.length));
    targetCol.splice(idx, 0, movedLead);
    updated[targetStatus] = targetCol;
    return updated;
  }

  function removerLead(current: Cols, leadId: string): Cols {
    const updated: Cols = {};
    for (const s of Object.keys(current)) {
      updated[s] = (current[s] ?? []).filter((l) => l.id !== leadId);
    }
    return updated;
  }

  function restaurar() {
    setCols(agruparPorStatus(leads, colunaKeys));
  }

  function handleDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
    setLarguraDoCartao(e.active.rect.current.initial?.width);
    setCongeladas(colunasVazias(cols));
  }

  function handleDragCancel() {
    setActiveId(null);
    setCongeladas(null);
  }

  // dragOver: mostra preview live do destino enquanto arrasta entre colunas
  // diferentes (sem commit no servidor — só visual). Os alvos de encerramento
  // não têm coluna: sobre eles o cartão fica onde está.
  function handleDragOver(e: DragOverEvent) {
    const { active, over } = e;
    if (!over) return;
    const activeIdStr = String(active.id);
    const overIdStr = String(over.id);
    if (alvoSet.has(overIdStr)) return;

    const activeContainer = findContainer(activeIdStr);
    const overContainer = findContainer(overIdStr);
    if (!activeContainer || !overContainer) return;
    if (activeContainer === overContainer) return; // mesmo container — só dragEnd cuida

    // Bloqueio visual: só o admin mexe em Fechado.
    if (movimentoRecusado(activeContainer, overContainer, canCloseOrReopen)) return;

    setCols((prev) => {
      const sourceCol = (prev[activeContainer] ?? []).filter((l) => l.id !== activeIdStr);
      const overIsLead = !colunaSet.has(overIdStr);
      const targetCol = [...(prev[overContainer] ?? [])];
      const insertAt = overIsLead ? targetCol.findIndex((l) => l.id === overIdStr) : 0;
      const lead = (prev[activeContainer] ?? []).find((l) => l.id === activeIdStr);
      if (!lead) return prev;
      targetCol.splice(insertAt < 0 ? 0 : insertAt, 0, { ...lead, status: overContainer });
      return { ...prev, [activeContainer]: sourceCol, [overContainer]: targetCol };
    });
  }

  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    setCongeladas(null);
    const { active, over } = e;
    if (!over) {
      restaurar();
      return;
    }
    const leadId = String(active.id);
    const overId = String(over.id);

    // Destino: coluna, alvo de encerramento ou o status do cartão sobre o qual soltou.
    let targetStatus: string | null = null;
    let targetIndex = 0;
    if (colunaSet.has(overId) || alvoSet.has(overId)) {
      targetStatus = overId;
    } else {
      const overInState = findContainer(overId);
      if (overInState) {
        targetStatus = overInState;
        targetIndex = (cols[overInState] ?? []).findIndex((l) => l.id === overId);
      }
    }
    if (!targetStatus) {
      restaurar();
      return;
    }

    // Status de origem: o de antes do arrasto (as props), não o da pré-visualização.
    const original = leads.find((l) => l.id === leadId);
    if (!original) return;

    // Soltou na mesma coluna: só reordenou, não muda status.
    if (original.status === targetStatus) return;

    if (movimentoRecusado(original.status, targetStatus, canCloseOrReopen)) {
      restaurar();
      toast.error("Só administradores podem fechar ou reabrir leads.");
      return;
    }

    const snapshot = agruparPorStatus(leads, colunaKeys);
    const destinoEColuna = colunaSet.has(targetStatus);
    // Otimista: o cartão já aparece no destino enquanto o servidor confirma ou
    // o diálogo (fechamento, motivo, bancos) está aberto.
    if (destinoEColuna) {
      setCols((prev) => moveLead(prev, leadId, targetStatus!, targetIndex));
    }
    setMovimento({
      leadId,
      leadNome: original.nome,
      produto: original.produto,
      status: targetStatus,
      snapshot,
      destinoEColuna,
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <LeadFilters
        visao="kanban"
        consultores={consultores}
        sources={sources}
        perfil={perfil}
        userId={userId}
        right={<SortPicker padrao={ORDENACAO_KANBAN} />}
      />

      {leads.length >= 500 && (
        <Alert variant="neutral" className="mb-3 py-1.5">
          <Info aria-hidden />
          <AlertDescription>
            Mostrando 500 leads, que é o limite do quadro. Use os filtros para ver os outros.
          </AlertDescription>
        </Alert>
      )}

      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
      >
        {/* O quadro ocupa a altura que sobra: a página não rola, só cada coluna
            (na vertical) e o quadro (na horizontal). */}
        <div className="relative min-h-[420px] flex-1 md:min-h-0">
          <div
            role="region"
            aria-label="Quadro de leads por status"
            className="h-full overflow-x-auto overflow-y-hidden"
          >
            <div className="flex h-full gap-3">
              {colunas.map((coluna) => {
                const items = cols[coluna.key] ?? [];
                const sumCents = items.reduce((acc, l) => acc + (l.valorCreditoCentavos ?? 0), 0);
                // Fechado, para quem não é admin: coluna fechada ao toque e sem valores.
                const restrita = !canCloseOrReopen && coluna.key === "fechado";
                return (
                  <Column
                    key={coluna.key}
                    chave={coluna.key}
                    label={rotuloDe[coluna.key] ?? coluna.label}
                    items={items}
                    sumCents={sumCents}
                    activeId={activeId}
                    restrita={restrita}
                    bloqueada={restrita || !podeMover}
                    encolhida={colunaEncolhida(coluna.key, items.length, congeladas)}
                    statusRefs={statusRefs}
                  />
                );
              })}
            </div>
          </div>
          <AlvosDeEncerramento alvos={alvos} visivel={activeId !== null} />
        </div>

        <DragOverlay
          dropAnimation={{
            duration: 180,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          }}
          zIndex={70}
        >
          {activeLead ? (
            <div style={{ width: larguraDoCartao }}>
              <LeadKanbanCard lead={activeLead} isOverlay />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {movimento && (
        <ExecutaMovimento
          key={movimento.leadId}
          movimento={movimento}
          onDone={() => {
            if (!movimento.destinoEColuna) setCols((prev) => removerLead(prev, movimento.leadId));
            // Só limpa o próprio movimento: outro cartão pode ter sido solto no meio do caminho.
            setMovimento((atual) => (atual?.leadId === movimento.leadId ? null : atual));
            router.refresh();
          }}
          onCancel={() => {
            setCols(movimento.snapshot);
            setMovimento((atual) => (atual?.leadId === movimento.leadId ? null : atual));
          }}
        />
      )}
    </div>
  );
}

/**
 * Mudar status pelo fluxo único (`useStatusFlow`): ele decide se basta o PATCH
 * ou se abre o diálogo de fechamento, de motivo ou de bancos. Montado quando o
 * cartão é solto; se a pessoa desistir, `onCancel` devolve o cartão à origem.
 */
function ExecutaMovimento({
  movimento,
  onDone,
  onCancel,
}: {
  movimento: Movimento;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { mudar, dialogs } = useStatusFlow({
    leadId: movimento.leadId,
    leadNome: movimento.leadNome,
    produto: movimento.produto,
    onDone,
    onCancel,
  });
  const iniciou = useRef(false);
  useEffect(() => {
    if (iniciou.current) return;
    iniciou.current = true;
    void mudar(movimento.status);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <>{dialogs}</>;
}

function Column({
  chave,
  label,
  items,
  sumCents,
  activeId,
  restrita,
  bloqueada,
  encolhida,
  statusRefs,
}: {
  chave: string;
  label: string;
  items: LeadRow[];
  sumCents: number;
  activeId: string | null;
  /** Fechado para quem não é admin: cadeado e "restrito" no lugar da soma. */
  restrita: boolean;
  /** Os cartões não podem ser arrastados (restrita, ou perfil sem permissão). */
  bloqueada: boolean;
  encolhida: boolean;
  statusRefs: ReturnType<typeof useStatusConfig>;
}) {
  // Coluna restrita desabilita o droppable inteiro pra não-admin não poder soltar.
  const { setNodeRef, isOver } = useDroppable({ id: chave, disabled: restrita });
  const visual = statusVisual(chave, statusRefs);
  const alvoAtivo = isOver && !restrita;

  const destaque = alvoAtivo
    ? "bg-selected outline-1 -outline-offset-1 outline-dashed outline-brand"
    : "bg-sunken";

  // Sem lead: 44 px com o ícone, o zero e o nome na vertical. Continua sendo
  // alvo e se abre quando recebe um cartão.
  if (encolhida) {
    return (
      <div
        ref={setNodeRef}
        title={restrita ? "Só administradores movem leads deste status." : undefined}
        className={cn(
          "flex w-11 shrink-0 flex-col items-center gap-2 rounded-lg py-2.5 transition-colors",
          destaque,
        )}
      >
        <StatusIcon fase={visual.fase} fracao={visual.fracao} />
        <span className="text-xs text-fg-secondary tabular-nums">0</span>
        <span className="text-xs whitespace-nowrap text-fg-tertiary [writing-mode:vertical-rl]">
          {label}
        </span>
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      title={restrita ? "Só administradores movem leads deste status." : undefined}
      className={cn(
        "flex min-w-[222px] max-w-[272px] flex-1 basis-[222px] flex-col rounded-lg transition-colors",
        destaque,
      )}
    >
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 px-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <StatusIcon fase={visual.fase} fracao={visual.fracao} />
          <h3 className="truncate text-sm font-semibold text-fg-primary">{label}</h3>
          <Badge variant="count">{items.length}</Badge>
        </div>
        {restrita ? (
          <span className="flex shrink-0 items-center gap-1 text-xs text-fg-tertiary">
            <Lock className="size-3" aria-hidden /> restrito
          </span>
        ) : (
          <Money centavos={sumCents} className="shrink-0 text-xs text-fg-secondary" />
        )}
      </div>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-x-hidden overflow-y-auto px-1.5 pt-1 pb-1.5">
        {items.map((lead) => (
          <LeadKanbanCard
            key={lead.id}
            lead={lead}
            isGhost={activeId === lead.id}
            isLocked={bloqueada}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Fechar, Perder e Desqualificar: três alvos que surgem à direita do quadro
 * enquanto um cartão é arrastado. Soltar abre o diálogo do status. Ficam
 * sempre no DOM (e medidos pelo dnd-kit) e só aparecem durante o arrasto.
 */
function AlvosDeEncerramento({
  alvos,
  visivel,
}: {
  alvos: AlvoEncerramento[];
  visivel: boolean;
}) {
  if (alvos.length === 0) return null;
  return (
    <div
      aria-hidden={!visivel}
      className={cn(
        "pointer-events-none absolute top-0 right-2 z-20 flex w-36 flex-col gap-2 transition-opacity duration-100",
        visivel ? "opacity-100" : "opacity-0",
      )}
    >
      {alvos.map((alvo) => (
        <AlvoDeEncerramento key={alvo.key} alvo={alvo} />
      ))}
    </div>
  );
}

function AlvoDeEncerramento({ alvo }: { alvo: AlvoEncerramento }) {
  const { setNodeRef, isOver } = useDroppable({ id: alvo.key });
  const Icone = alvo.ganho ? Check : X;
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex h-24 items-center justify-center gap-1.5 rounded-lg border border-dashed text-sm font-medium",
        isOver
          ? "border-brand bg-selected text-fg-primary"
          : "border-line-strong bg-raised text-fg-secondary",
      )}
    >
      <Icone className="size-4" aria-hidden />
      {alvo.rotulo}
    </div>
  );
}
