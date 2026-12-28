"use client";

import { CircleAlert } from "lucide-react";
import Link from "next/link";

import { ConsultorAvatar } from "./lead-consultor";
import { StatusBadge } from "./status-badge";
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
import { textoDeContato } from "@/lib/leads/tempo-relativo";
import { PRODUTO_LABEL_CURTO, type Produto } from "@/lib/produtos";
import { cn } from "@/lib/utils";

type Props = {
  rows: LeadRow[];
  /** Há filtro ativo: o vazio pede para limpar, não para criar. */
  filtrado?: boolean;
  onLimparFiltros?: () => void;
  emptyAction?: React.ReactNode;
};

/**
 * Lista de leads do celular, em cartões com a anatomia do cartão do kanban
 * (plano de design, 3.13):
 *
 *   Nome                              [A1]
 *   R$ 500 mil · ◔ Aguardando resposta
 *   há 3 dias                         (AB)
 *
 * Cada cartão é um alvo de toque inteiro (mínimo de 44 px de altura).
 */
export function MobileLeadCards({ rows, filtrado, onLimparFiltros, emptyAction }: Props) {
  const statuses = useStatusConfig();

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-card py-6 text-center md:hidden">
        <p className="px-4 text-sm text-fg-secondary">
          {filtrado ? "Nenhum lead com estes filtros." : "Nenhum lead ainda."}
        </p>
        <div className="pt-3">
          {filtrado && onLimparFiltros ? (
            <button
              type="button"
              onClick={onLimparFiltros}
              className="h-11 px-4 text-sm font-medium text-text-link hover:underline"
            >
              Limpar filtros
            </button>
          ) : (
            emptyAction
          )}
        </div>
      </div>
    );
  }

  return (
    <ul className="space-y-2 md:hidden">
      {rows.map((lead) => {
        const encerrado = statuses.find((s) => s.key === lead.status)?.eTerminal ?? false;
        const { texto, atraso } = textoDeContato(lead, { encerrado });
        const financiado =
          temSaldoDevedor(lead.saldoDevedorCentavos) && lead.valorCreditoCentavos != null;
        const valor = financiado
          ? creditoTotalBuscadoCentavos(lead.valorCreditoCentavos, lead.saldoDevedorCentavos)
          : lead.valorCreditoCentavos;

        return (
          <li key={lead.id}>
            <Link
              href={`/leads/${lead.id}`}
              prefetch={false}
              className="flex min-h-[84px] flex-col justify-center gap-1 rounded-lg border border-line bg-raised px-3 py-2.5 transition-colors active:bg-hover"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm font-medium text-fg-primary">{lead.nome}</span>
                  {lead.produto !== "CGI" && (
                    <Badge variant="outline" className="shrink-0">
                      {PRODUTO_LABEL_CURTO[lead.produto as Produto] ?? lead.produto}
                    </Badge>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1">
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
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-fg-tertiary">
                <Money centavos={valor} className="text-sm font-semibold text-fg-primary" />
                <span aria-hidden>·</span>
                <StatusBadge status={lead.status} className="min-w-0 text-xs text-fg-secondary" />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  className={cn(
                    "flex min-w-0 items-center gap-1",
                    atraso ? "text-danger-fg" : "text-fg-tertiary",
                  )}
                  suppressHydrationWarning
                >
                  {atraso && (
                    <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-danger" />
                  )}
                  <span className="truncate">{texto}</span>
                </span>
                <ConsultorAvatar nome={lead.consultorNome} />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
