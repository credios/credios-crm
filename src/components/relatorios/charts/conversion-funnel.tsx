import type { ConversionStage } from "@/lib/reports/queries";

import { ChartCard, VazioDoBloco } from "./chart-card";
import { corDaEtapa } from "./theme";

type Props = {
  stages: ConversionStage[];
};

const pct = (n: number) =>
  `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/**
 * Funil de conversão: uma barra por etapa, azul, com o nome à esquerda e o
 * número à direita; a última coluna é a parcela da etapa anterior que chegou
 * até ali. Fechado em verde.
 */
export function ConversionFunnel({ stages }: Props) {
  if (stages.length === 0) {
    return (
      <ChartCard titulo="Funil de conversão" descricao="Sem dados no período.">
        <VazioDoBloco>Nenhum lead chegou neste período.</VazioDoBloco>
      </ChartCard>
    );
  }

  const topo = stages[0]!.reachedFrom;
  const ultimo = stages[stages.length - 1]!;
  const taxaGlobal = topo > 0 ? ultimo.reachedTo / topo : 0;

  const linhas = [
    ...stages.map((s) => ({ status: s.fromStatus, nome: s.fromLabel, n: s.reachedFrom })),
    { status: ultimo.toStatus, nome: ultimo.toLabel, n: ultimo.reachedTo },
  ];

  return (
    <ChartCard
      titulo="Funil de conversão"
      descricao={
        topo > 0 ? (
          <>
            {topo.toLocaleString("pt-BR")} leads no topo · {pct(taxaGlobal)} chegam ao fim. A
            coluna da direita é a parcela da etapa anterior.
          </>
        ) : (
          "Sem leads no período."
        )
      }
    >
      <ul className="space-y-2.5">
        {linhas.map((l, i) => {
          const largura = topo > 0 ? Math.max((l.n / topo) * 100, l.n > 0 ? 1.5 : 0) : 0;
          const anterior = stages[i - 1];
          return (
            <li
              key={l.status}
              className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2.5rem_3rem] sm:grid-cols-[minmax(0,11.5rem)_minmax(0,1fr)_2.5rem_3rem] items-center gap-3"
            >
              <span className="truncate text-sm text-fg-primary" title={l.nome}>
                {l.nome}
              </span>
              <span className="h-6 min-w-0">
                <span
                  className="block h-full rounded-r-[3px]"
                  style={{ width: `${largura}%`, background: corDaEtapa(l.status) }}
                />
              </span>
              <span className="text-right text-sm font-medium tabular-nums text-fg-primary">
                {l.n.toLocaleString("pt-BR")}
              </span>
              <span className="text-right text-xs tabular-nums text-fg-tertiary">
                {anterior ? pct(anterior.rate) : ""}
              </span>
            </li>
          );
        })}
      </ul>
    </ChartCard>
  );
}
