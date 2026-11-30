import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { PerformanceConsultorRow } from "@/lib/reports/queries";

import { BarraPercentual } from "./barra-percentual";
import { ChartCard, VazioDoBloco } from "./chart-card";

export function PerformanceConsultoresTable({
  rows,
}: {
  rows: PerformanceConsultorRow[];
}) {
  return (
    <ChartCard
      titulo="Desempenho por consultor"
      descricao="Leads atribuídos no período, taxa de fechamento e tempo médio até o primeiro contato."
      flush={rows.length > 0}
    >
      {rows.length === 0 ? (
        <VazioDoBloco>Nenhum consultor ativo neste período.</VazioDoBloco>
      ) : (
        <Table containerClassName="rounded-none border-x-0 border-b-0">
          <THead>
            <Tr className="hover:bg-transparent">
              <Th className="w-full">Consultor</Th>
              <Th numeric>Atribuídos</Th>
              <Th numeric>Fechados</Th>
              <Th>Taxa de fechamento</Th>
              <Th numeric>1º contato</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((r) => (
              <Tr key={r.consultorId}>
                <Td className="font-medium text-fg-primary" title={r.consultorNome}>
                  {r.consultorNome}
                </Td>
                <Td numeric className="max-w-none">{r.leadsAtribuidos}</Td>
                <Td numeric className="max-w-none">{r.fechados}</Td>
                <Td className="max-w-none">
                  {r.leadsAtribuidos > 0 ? <BarraPercentual pct={r.taxaFechamento * 100} largura="3rem" /> : null}
                </Td>
                <Td numeric className="max-w-none">
                  {r.primeiroContatoMinAvg != null ? `${r.primeiroContatoMinAvg.toFixed(0)} min` : null}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </ChartCard>
  );
}
