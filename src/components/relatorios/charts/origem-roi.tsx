import { Money } from "@/components/shared/money";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { OrigemROIRow } from "@/lib/reports/queries";

import { BarraPercentual } from "./barra-percentual";
import { ChartCard, VazioDoBloco } from "./chart-card";

type Props = {
  rows: OrigemROIRow[];
  hideValor?: boolean;
};

/**
 * Desempenho por origem, a leitura de marketing: para cada origem, quantos
 * leads vieram, quantos já foram resolvidos (fechados ou perdidos), a taxa de
 * fechamento e, para quem pode ver, o valor liberado e o ticket médio.
 */
export function OrigemROITable({ rows, hideValor }: Props) {
  return (
    <ChartCard
      titulo="Desempenho por origem"
      descricao={
        hideValor
          ? "Volume e taxa de fechamento por canal."
          : "Volume, taxa de fechamento e valor liberado por canal: onde investir."
      }
      flush={rows.length > 0}
    >
      {rows.length === 0 ? (
        <VazioDoBloco>Nenhum lead neste período.</VazioDoBloco>
      ) : (
        <Table containerClassName="rounded-none border-x-0 border-b-0">
          <THead>
            <Tr className="hover:bg-transparent">
              <Th className="w-full">Origem</Th>
              <Th numeric>Leads</Th>
              <Th numeric>Resolvidos</Th>
              <Th numeric>Fechados</Th>
              <Th>Taxa de fechamento</Th>
              {!hideValor && <Th numeric>Liberado</Th>}
              {!hideValor && <Th numeric>Ticket médio</Th>}
            </Tr>
          </THead>
          <TBody>
            {rows.map((r) => (
              <Tr key={r.origem}>
                <Td className="font-medium text-fg-primary" title={r.origem}>
                  {r.origem}
                </Td>
                <Td numeric className="max-w-none">{r.leadsCount}</Td>
                <Td numeric className="max-w-none text-fg-secondary">{r.resolvidos}</Td>
                <Td numeric className="max-w-none">{r.fechados}</Td>
                <Td className="max-w-none">
                  {r.resolvidos > 0 ? <BarraPercentual pct={r.winRate * 100} /> : null}
                </Td>
                {!hideValor && (
                  <Td numeric className="max-w-none">
                    {r.totalLiberadoCentavos > 0 ? <Money centavos={r.totalLiberadoCentavos} /> : null}
                  </Td>
                )}
                {!hideValor && (
                  <Td numeric className="max-w-none text-fg-secondary">
                    {r.avgValorBuscadoCentavos > 0 ? <Money centavos={r.avgValorBuscadoCentavos} /> : null}
                  </Td>
                )}
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </ChartCard>
  );
}
