import { Money } from "@/components/shared/money";
import type { PipelineEmReaisRow } from "@/lib/reports/queries";

import { BarrasPorEtapa } from "./charts/barras-por-etapa";
import { ChartCard, VazioDoBloco } from "./charts/chart-card";

type Props = { rows: PipelineEmReaisRow[] };

/** Pipeline em R$: a barra de cada etapa mede o valor buscado pelos leads nela. */
export function PipelineEmReais({ rows }: Props) {
  const ativas = rows.filter((r) => r.count > 0);
  const totalCentavos = ativas.reduce((s, r) => s + r.totalCentavos, 0);
  const totalLeads = ativas.reduce((s, r) => s + r.count, 0);

  return (
    <ChartCard
      titulo="Pipeline em R$"
      descricao={
        <>
          <Money centavos={totalCentavos} /> em {totalLeads.toLocaleString("pt-BR")}{" "}
          {totalLeads === 1 ? "lead ativo" : "leads ativos"}
        </>
      }
    >
      {ativas.length === 0 ? (
        <VazioDoBloco>Nenhum lead no pipeline ativo.</VazioDoBloco>
      ) : (
        <BarrasPorEtapa
          escala="valor"
          linhas={ativas.map((r) => ({
            status: r.status,
            leads: r.count,
            valorCentavos: r.totalCentavos,
          }))}
        />
      )}
    </ChartCard>
  );
}
