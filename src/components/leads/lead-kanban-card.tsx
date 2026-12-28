"use client";

import { useDraggable } from "@dnd-kit/core";
import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { memo } from "react";

import { ConsultorAvatar } from "@/components/leads/lead-consultor";
import { IaBadge } from "@/components/leads/ia-badge";
import { PerfilBadge } from "@/components/leads/perfil-badge";
import { Money } from "@/components/shared/money";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Badge } from "@/components/ui/badge";
import { Dica } from "@/components/ui/tooltip";
import {
  creditoTotalBuscadoCentavos,
  temSaldoDevedor,
} from "@/lib/leads/credito-total";
import type { LeadRow } from "@/lib/leads/list-leads";
import { usePendenciaDoLead } from "@/components/reunioes/pendencias";
import { textoDeContato } from "@/lib/leads/tempo-relativo";
import { PRODUTO_LABEL_CURTO, type Produto } from "@/lib/produtos";
import { cn } from "@/lib/utils";

type Props = {
  lead: LeadRow;
  /** True quando este card é a fonte arrastada (fica apagado na coluna). */
  isGhost?: boolean;
  /** True quando renderizado dentro do DragOverlay (cartão "levantado"). */
  isOverlay?: boolean;
  /** True quando a pessoa não pode mover este card (lead fechado e não-admin; marketing). */
  isLocked?: boolean;
};

/**
 * Cartão do kanban em três linhas (plano de design, 5.9):
 *
 *   Nome do lead                                  [A1]
 *   R$ 500 mil · UF · Origem
 *   há 3 dias                                     (AB)
 *
 * Um só sinal de atraso: a terceira linha fica em vermelho, com ponto
 * ("● 12 dias sem contato", "● 1º contato atrasado"). Sem borda vermelha, sem
 * anel, sem triângulos, sem rotação ao arrastar.
 */
function LeadKanbanCardImpl({
  lead,
  isGhost = false,
  isOverlay = false,
  isLocked = false,
}: Props) {
  // No overlay não há draggable real — só um clone visual.
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: lead.id,
    disabled: isOverlay || isLocked,
  });
  const statuses = useStatusConfig();
  const encerrado = statuses.find((s) => s.key === lead.status)?.eTerminal ?? false;
  const contato = textoDeContato(lead, { encerrado });
  // Reunião sem registro: o cartão fica "congelado" (âmbar, depois vermelho) e a
  // etapa só muda depois do registro.
  const reuniao = usePendenciaDoLead(lead.id);
  const parado = reuniao && reuniao.nivel !== "aviso" ? reuniao : null;
  const texto = parado ? "Reunião sem registro" : contato.texto;
  const atraso = parado ? { motivo: `Reunião de ${parado.quando}: registre como foi.` } : contato.atraso;

  const financiado =
    temSaldoDevedor(lead.saldoDevedorCentavos) && lead.valorCreditoCentavos != null;
  const valor = financiado
    ? creditoTotalBuscadoCentavos(lead.valorCreditoCentavos, lead.saldoDevedorCentavos)
    : lead.valorCreditoCentavos;

  return (
    <div
      ref={isOverlay ? undefined : setNodeRef}
      className={cn(
        "@container flex flex-col gap-1 rounded-md border border-line bg-raised p-2.5 transition-shadow duration-100",
        parado && (parado.nivel === "atencao" ? "border-warning-border bg-warning-bg" : "border-danger-border bg-danger-bg"),
        // A fonte do arrasto fica na coluna, apagada (40%), marcando de onde saiu.
        isGhost && "opacity-40",
        isOverlay && "scale-[1.02] cursor-grabbing shadow-elev-lg",
        !isOverlay && !isGhost && !isLocked && "cursor-grab hover:shadow-elev-sm",
        isLocked && !isOverlay && "cursor-default",
      )}
      // touch-none é crítico em mobile/trackpad pra dnd-kit interceptar antes do scroll.
      style={isOverlay ? undefined : { touchAction: "none" }}
      {...(isOverlay ? {} : attributes)}
      {...(isOverlay ? {} : listeners)}
    >
      <div className="flex h-[18px] items-center justify-between gap-2">
        <Link
          href={`/leads/${lead.id}`}
          prefetch={false}
          className="min-w-0 truncate text-sm font-medium text-fg-primary hover:underline"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          draggable={false}
        >
          {lead.nome}
        </Link>
        <div className="flex shrink-0 items-center gap-1">
          {lead.valoresSuspeitosPendentes && (
            <Dica texto="Valores suspeitos: aguardando revisão.">
              <CircleAlert
                className="size-3.5 text-warning-fg"
                aria-label="Valores suspeitos: aguardando revisão"
              />
            </Dica>
          )}
          <IaBadge etiqueta={lead.atendimentoIa} />
          <PerfilBadge perfil={lead.perfilLead} compacto />
        </div>
      </div>

      <div className="flex h-[18px] items-center gap-1.5 text-xs text-fg-tertiary">
        {lead.produto !== "CGI" && (
          <Badge variant="outline" className="shrink-0">
            {PRODUTO_LABEL_CURTO[lead.produto as Produto] ?? lead.produto}
          </Badge>
        )}
        {financiado ? (
          <Dica texto="Total da operação: valor buscado mais o saldo devedor a quitar.">
            <span>
              <Money centavos={valor} className="text-sm font-semibold text-fg-primary" />
            </span>
          </Dica>
        ) : (
          <Money centavos={valor} className="text-sm font-semibold text-fg-primary" />
        )}
        {lead.estado && <span aria-hidden>·</span>}
        {lead.estado && <span>{lead.estado}</span>}
        {lead.origem && (
          // Em coluna estreita a origem sai; o cartão não quebra linha.
          <span className="hidden min-w-0 items-center gap-1.5 @min-[226px]:flex">
            <span aria-hidden>·</span>
            <span className="truncate">{lead.origem}</span>
          </span>
        )}
      </div>

      <div className="flex h-[18px] items-center justify-between gap-2 text-xs">
        <span
          className={cn(
            "flex min-w-0 items-center gap-1 truncate",
            atraso ? "text-danger-fg" : "text-fg-tertiary",
          )}
          title={atraso?.motivo}
          suppressHydrationWarning
        >
          {atraso && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-danger" />}
          <span className="truncate">{texto}</span>
        </span>
        <ConsultorAvatar nome={lead.consultorNome} />
      </div>
    </div>
  );
}

/**
 * Memoizado pra reduzir re-renders durante o arrasto. O `cols` do pai muda de
 * referência a cada movimento, mas a maioria dos cards mantém a mesma `lead` e
 * as mesmas flags. Props rasas (lead + 3 booleanos): o memo padrão basta.
 */
const LeadKanbanCard = memo(LeadKanbanCardImpl);
LeadKanbanCard.displayName = "LeadKanbanCard";

export { LeadKanbanCard };
