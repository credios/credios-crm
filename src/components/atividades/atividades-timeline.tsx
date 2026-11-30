"use client";

import {
  Calculator,
  FileText,
  Handshake,
  type LucideIcon,
  Mail,
  MessageSquare,
  Phone,
  StickyNote,
  Users,
} from "lucide-react";
import Link from "next/link";

import { StatusBadge } from "@/components/leads/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { formatLong } from "@/lib/formatters/date";
import {
  ATIVIDADE_TIPO_LABEL,
  type Atividade,
  type AtividadeTipo,
} from "@/lib/atividades/types";

type Props = {
  atividades: Atividade[];
};

// Ícone neutro por tipo: o tipo vem no texto da linha, o ícone só ajuda a
// varrer a lista (sem cor própria nem chip).
const TIPO_ICON: Record<AtividadeTipo, LucideIcon> = {
  whatsapp: MessageSquare,
  ligacao: Phone,
  email: Mail,
  reuniao: Users,
  contato: Handshake,
  documento_recebido: FileText,
  simulacao: Calculator,
  anotacao: StickyNote,
};

/** "16:42" — só hora local. Data completa fica no tooltip via formatLong. */
function formatHora(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "12/05" — usado pra separar grupos por dia. */
function formatDia(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
  });
}

function formatDiaLong(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

/** Lista de atividades por dia, só leitura. Sem atividade: um único aviso. */
export function AtividadesTimeline({ atividades }: Props) {
  if (atividades.length === 0) {
    return <EmptyState size="inline" title="Nenhuma atividade neste período." />;
  }

  // Agrupa por dia pra inserir o título do dia entre grupos.
  const grupos = groupByDia(atividades);

  return (
    <Card className="gap-0 py-0">
      <CardContent className="p-0">
        <ul className="divide-y divide-line-subtle">
          {grupos.map((g) => (
            <li key={g.dia}>
              <h3 className="bg-sunken px-4 py-1.5 text-xs font-medium text-fg-secondary first-letter:uppercase">
                {formatDiaLong(g.atividades[0]!.hora)}
              </h3>
              <ul className="divide-y divide-line-subtle">
                {g.atividades.map((a) => (
                  <AtividadeRow key={a.id} atividade={a} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function AtividadeRow({ atividade }: { atividade: Atividade }) {
  const Icon = TIPO_ICON[atividade.tipo];
  return (
    <li>
      <Link
        href={`/leads/${atividade.lead.id}`}
        className="flex items-start gap-3 px-4 py-2 transition-colors hover:bg-hover"
      >
        <span
          className="w-10 shrink-0 pt-0.5 text-xs tabular-nums text-fg-tertiary"
          title={formatLong(atividade.hora)}
        >
          {formatHora(atividade.hora)}
        </span>
        <Icon className="mt-0.5 size-4 shrink-0 text-fg-tertiary" aria-hidden />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
            <span className="font-medium text-fg-primary">{atividade.consultor.nome ?? "—"}</span>
            <span className="text-fg-secondary">{ATIVIDADE_TIPO_LABEL[atividade.tipo]}</span>
            <span className="text-fg-tertiary" aria-hidden>
              →
            </span>
            <span className="font-medium text-text-link">{atividade.lead.nome}</span>
            <StatusBadge status={atividade.lead.status} className="text-xs text-fg-secondary" />
          </div>
          {atividade.titulo && (
            <p className="line-clamp-1 text-sm text-fg-primary">{atividade.titulo}</p>
          )}
          {atividade.detalhe && (
            <p className="line-clamp-2 whitespace-pre-wrap text-xs text-fg-secondary">
              {atividade.detalhe}
            </p>
          )}
        </div>
      </Link>
    </li>
  );
}

function groupByDia(atividades: Atividade[]): { dia: string; atividades: Atividade[] }[] {
  const out: { dia: string; atividades: Atividade[] }[] = [];
  let current: { dia: string; atividades: Atividade[] } | null = null;
  for (const a of atividades) {
    const dia = formatDia(a.hora);
    if (!current || current.dia !== dia) {
      current = { dia, atividades: [] };
      out.push(current);
    }
    current.atividades.push(a);
  }
  return out;
}
