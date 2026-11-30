"use client";

import { Briefcase } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";

import { QuickActionsToolbar } from "@/components/minha-mesa/quick-actions-toolbar";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { Stat, StatGroup } from "@/components/shared/stat";
import { STATUS_PROPOSTA_BANCO_LABEL } from "@/lib/constants";
import { formatLong, formatRelative } from "@/lib/formatters/date";
import { useGravarOrigem } from "@/lib/nav/origem";
import type { CadenciaNivel, NegociacaoAberta } from "@/lib/negociacoes/queries";
import { cn } from "@/lib/utils";

// Em negociação (plano de design, 3.7 e 6.6): os itens têm o formato da fila da
// Minha mesa. O semáforo é texto com ponto (vermelho, âmbar ou secundário); os
// bancos são texto, com ✓ verde só no aprovado e ✕ cinza no recusado — sem selos
// coloridos e sem barra lateral.

const SEMAFORO: Record<CadenciaNivel, { rotulo: string; ponto: string; texto: string }> = {
  urgente: { rotulo: "Falar hoje", ponto: "bg-danger", texto: "text-danger-fg" },
  atencao: { rotulo: "Atenção", ponto: "bg-warning", texto: "text-warning-fg" },
  ok: { rotulo: "Em dia", ponto: "bg-fg-faint-2", texto: "text-fg-secondary" },
};

const BANCO_APROVADO = new Set(["aprovado", "proposta_emitida"]);

type Props = {
  items: NegociacaoAberta[];
  /** A visão mistura donos: cada item mostra de quem é. */
  mostrarConsultor?: boolean;
  /** Só o admin fecha e reabre lead. */
  podeFechar?: boolean;
};

export function NegociacoesBoard({
  items,
  mostrarConsultor = false,
  podeFechar = false,
}: Props) {
  useGravarOrigem("Em negociação");
  const router = useRouter();

  const resumo = useMemo(() => {
    const valorTotal = items.reduce((acc, i) => acc + (i.valorCreditoCentavos ?? 0), 0);
    const urgentes = items.filter((i) => i.cadencia === "urgente").length;
    return { total: items.length, valorTotal, urgentes };
  }, [items]);

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Briefcase />}
        title="Nenhuma negociação aberta"
        description="Quando um lead avançar para Em negociação, ele aparece aqui, com o semáforo de contato e o andamento em cada banco."
      />
    );
  }

  return (
    <div className="max-w-[960px] space-y-4">
      <StatGroup size="sm">
        <Stat label="Em negociação" value={resumo.total} />
        <Stat label="Em jogo" value={<Money centavos={resumo.valorTotal} />} />
        <Stat
          label="Para falar hoje"
          value={resumo.urgentes}
          tone={resumo.urgentes > 0 ? "danger" : undefined}
        />
      </StatGroup>

      <div
        role="list"
        className="divide-y divide-line-subtle overflow-hidden rounded-xl border border-line bg-card"
      >
        {items.map((item) => (
          <NegociacaoItem
            key={item.leadId}
            item={item}
            mostrarConsultor={mostrarConsultor}
            podeFechar={podeFechar}
            onChanged={() => router.refresh()}
          />
        ))}
      </div>
    </div>
  );
}

function NegociacaoItem({
  item,
  mostrarConsultor,
  podeFechar,
  onChanged,
}: {
  item: NegociacaoAberta;
  mostrarConsultor: boolean;
  podeFechar: boolean;
  onChanged: () => void;
}) {
  const sem = SEMAFORO[item.cadencia];
  const local = [item.cidade, item.estado].filter(Boolean).join(", ");
  // Crédito de condomínio é do fundo, não passa por banco (decisão 36).
  const comBancos = item.produto !== "CONDOMINIO";

  return (
    <div role="listitem" className="space-y-1.5 px-4 py-3">
      {/* Linha 1 — identidade */}
      <div className="flex min-w-0 items-baseline gap-2">
        <Link
          href={`/leads/${item.leadId}`}
          prefetch={false}
          className="min-w-0 truncate text-sm font-semibold text-fg-primary hover:underline"
        >
          {item.leadNome}
        </Link>
        <Money
          centavos={item.valorCreditoCentavos}
          className="shrink-0 text-sm font-medium text-fg-primary"
        />
        <span className="min-w-0 truncate text-xs text-fg-tertiary">
          {item.diasEmNegociacao != null && (
            <>· em negociação há {item.diasEmNegociacao === 1 ? "1 dia" : `${item.diasEmNegociacao} dias`}</>
          )}
          {local && <> · {local}</>}
        </span>
        {mostrarConsultor && (
          <span className="ml-auto shrink-0 text-xs text-fg-secondary">
            {item.consultorNome ?? "Sem dono"}
          </span>
        )}
      </div>

      {/* Linha 2 — semáforo em texto com ponto */}
      <div className="flex items-center gap-2 text-xs">
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", sem.ponto)} />
        <span className={cn("font-medium", sem.texto)}>{sem.rotulo}</span>
        <span
          className="text-fg-secondary"
          title={item.ultimoContato ? formatLong(item.ultimoContato) : undefined}
        >
          · {item.ultimoContato ? `falou ${formatRelative(item.ultimoContato)}` : "sem contato registrado"}
        </span>
      </div>

      {/* Linha 3 — bancos, em texto */}
      {comBancos && (
        <p className="text-xs text-fg-secondary">
          {item.bancos.length === 0 ? (
            <span className="text-fg-tertiary">Nenhum banco vinculado</span>
          ) : (
            item.bancos.map((b, i) => {
              const nome = STATUS_PROPOSTA_BANCO_LABEL[b.status] ?? b.status;
              return (
                <span key={`${b.banco}-${b.status}`}>
                  {i > 0 && <span className="text-fg-faint-2"> · </span>}
                  <span className="text-fg-primary">{b.banco}</span> — {nome.toLowerCase()}
                  {BANCO_APROVADO.has(b.status) && (
                    <span className="font-medium text-success-fg"> ✓</span>
                  )}
                  {b.status === "recusado" && <span className="text-fg-tertiary"> ✕</span>}
                </span>
              );
            })
          )}
        </p>
      )}

      {/* Linha 4 — ações */}
      <QuickActionsToolbar item={item} onResolved={onChanged} podeFechar={podeFechar} />
    </div>
  );
}
