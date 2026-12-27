import type { FunilPorEtapa } from "@/lib/reports/funil";

import { ChartCard, VazioDoBloco } from "./chart-card";
import { corDaEtapa } from "./theme";

const pct = (n: number) =>
  `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/**
 * Funil de conversão: uma barra por etapa, azul, com o nome à esquerda e o
 * número à direita; a última coluna é a parte do total de leads do período que
 * passou por ela. Fechado em verde.
 */
export function ConversionFunnel({ funil }: { funil: FunilPorEtapa }) {
  const { total, etapas } = funil;
  if (total === 0) {
    return (
      <ChartCard titulo="Funil de conversão" descricao="Sem dados no período.">
        <VazioDoBloco>Nenhum lead chegou neste período.</VazioDoBloco>
      </ChartCard>
    );
  }

  return (
    <ChartCard
      titulo="Funil de conversão"
      descricao={
        <>
          {total.toLocaleString("pt-BR")} {total === 1 ? "lead" : "leads"} no período. Cada barra
          conta quem passou pela etapa, e um lead pode pular etapas. À direita, a parte do total.
        </>
      }
    >
      <ul className="space-y-2.5">
        {etapas.map((e) => (
          <li
            key={e.status}
            className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2.5rem_3rem] sm:grid-cols-[minmax(0,11.5rem)_minmax(0,1fr)_2.5rem_3rem] items-center gap-3"
          >
            <span className="truncate text-sm text-fg-primary" title={e.nome}>
              {e.nome}
            </span>
            <span className="h-6 min-w-0">
              <span
                className="block h-full rounded-r-[3px]"
                style={{
                  width: `${e.leads > 0 ? Math.max(e.parcela * 100, 1.5) : 0}%`,
                  background: corDaEtapa(e.status),
                }}
              />
            </span>
            <span className="text-right text-sm font-medium tabular-nums text-fg-primary">
              {e.leads.toLocaleString("pt-BR")}
            </span>
            <span className="text-right text-xs tabular-nums text-fg-tertiary">
              {pct(e.parcela)}
            </span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
