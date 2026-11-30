import { Money } from "@/components/shared/money";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { PerformanceUfRow } from "@/lib/reports/queries";

import { ChartCard, VazioDoBloco } from "./chart-card";

type Props = {
  rows: PerformanceUfRow[];
  /** Quem não vê R$ liberado (gerente). */
  hideValor?: boolean;
};

export function PerformanceUfTable({ rows, hideValor }: Props) {
  return (
    <ChartCard
      titulo="Desempenho por estado"
      descricao="Do estado com mais leads para o com menos."
      flush={rows.length > 0}
    >
      {rows.length === 0 ? (
        <VazioDoBloco>Nenhum lead neste período.</VazioDoBloco>
      ) : (
        <Table containerClassName="rounded-none border-x-0 border-b-0">
          <THead>
            <Tr className="hover:bg-transparent">
              <Th className="w-full">UF</Th>
              <Th numeric>Leads</Th>
              <Th numeric>No pipeline</Th>
              <Th numeric>Buscado</Th>
              {!hideValor && <Th numeric>Liberado</Th>}
              <Th numeric>Conversão</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((r) => (
              <Tr key={r.uf}>
                <Td className="font-medium text-fg-primary">{r.uf}</Td>
                <Td numeric className="max-w-none">{r.leadsCount}</Td>
                <Td numeric className="max-w-none text-fg-secondary">{r.pipelineCount}</Td>
                <Td numeric className="max-w-none">
                  <Money centavos={r.totalBuscadoCentavos} />
                </Td>
                {!hideValor && (
                  <Td numeric className="max-w-none">
                    {r.totalLiberadoCentavos > 0 ? <Money centavos={r.totalLiberadoCentavos} /> : null}
                  </Td>
                )}
                <Td numeric className="max-w-none">
                  {r.fechados > 0 ? `${Math.round(r.taxaConversao * 100)}%` : null}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </ChartCard>
  );
}
