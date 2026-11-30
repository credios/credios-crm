import { Money } from "@/components/shared/money";
import type { PipelineRow } from "@/lib/reports/queries";

import { BarrasPorEtapa } from "./barras-por-etapa";
import { ChartCard, VazioDoBloco } from "./chart-card";

type Props = {
  rows: PipelineRow[];
  hideValue?: boolean;
};

/** Pipeline ativo por etapa: quantos leads há em cada uma e quanto buscam. */
export function PipelineStatusChart({ rows, hideValue }: Props) {
  const totalLeads = rows.reduce((s, r) => s + r.count, 0);
  const totalValor = rows.reduce((s, r) => s + r.valorCentavos, 0);

  return (
    <ChartCard
      titulo="Pipeline ativo por etapa"
      descricao={
        <>
          {totalLeads.toLocaleString("pt-BR")} leads ativos
          {!hideValue && totalValor > 0 && (
            <>
              {" · "}
              <Money centavos={totalValor} /> buscados
            </>
          )}
        </>
      }
    >
      {rows.length === 0 ? (
        <VazioDoBloco>Nenhum lead no pipeline ativo.</VazioDoBloco>
      ) : (
        <BarrasPorEtapa
          escala="leads"
          mostrarValor={!hideValue}
          linhas={rows.map((r) => ({
            status: r.status,
            leads: r.count,
            valorCentavos: r.valorCentavos,
          }))}
        />
      )}
    </ChartCard>
  );
}
