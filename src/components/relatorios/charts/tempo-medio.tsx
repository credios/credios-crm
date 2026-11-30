"use client";

import { StatusBadge } from "@/components/leads/status-badge";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { formatarDuracaoHoras } from "@/lib/reports/formatacao";
import type { TempoMedioRow } from "@/lib/reports/queries";

import { ChartCard, VazioDoBloco } from "./chart-card";
import { corDaEtapa } from "./theme";

/**
 * Tempo médio em cada etapa. As etapas em andamento aparecem sempre, mesmo sem
 * movimento no período (barra vazia, 0 h), para o gráfico não mudar de forma
 * conforme o filtro.
 */
export function TempoMedioChart({ rows }: { rows: TempoMedioRow[] }) {
  const statuses = useStatusConfig();
  const encerrados = new Set(statuses.filter((s) => s.eTerminal).map((s) => s.key));
  const porStatus = new Map(rows.map((r) => [r.status, r]));

  const chaves = new Set<string>(
    statuses.filter((s) => !s.eTerminal && s.ativo !== false).map((s) => s.key),
  );
  for (const r of rows) if (!encerrados.has(r.status)) chaves.add(r.status);

  const data = Array.from(chaves)
    .map((status) => {
      const r = porStatus.get(status);
      return {
        status,
        horas: r ? Number(r.horasMedias.toFixed(1)) : 0,
        transicoes: r?.transicoes ?? 0,
      };
    })
    .sort((a, b) => b.horas - a.horas);
  const maximo = Math.max(...data.map((d) => d.horas), 1);

  return (
    <ChartCard
      titulo="Tempo médio em cada etapa"
      descricao="Tempo entre entrar na etapa e sair dela, nas mudanças registradas no período."
    >
      {data.length === 0 ? (
        <VazioDoBloco>Nenhuma mudança de etapa neste período.</VazioDoBloco>
      ) : (
        <ul className="space-y-2">
          {data.map((d) => (
            <li
              key={d.status}
              className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_4.5rem] sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_4.5rem] items-center gap-3"
              title={
                d.transicoes > 0
                  ? `${d.transicoes} ${d.transicoes === 1 ? "mudança registrada" : "mudanças registradas"}`
                  : "Nenhuma mudança registrada neste período"
              }
            >
              <StatusBadge status={d.status} />
              <span className="h-5 min-w-0">
                <span
                  className="block h-full rounded-r-[3px]"
                  style={{
                    width: `${Math.max((d.horas / maximo) * 100, d.horas > 0 ? 1.5 : 0)}%`,
                    background: corDaEtapa(d.status, encerrados),
                  }}
                />
              </span>
              <span className="text-right text-sm font-medium tabular-nums text-fg-primary">
                {formatarDuracaoHoras(d.horas)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}
