import { Money } from "@/components/shared/money";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { TopOrigemRow } from "@/lib/reports/queries";

import { ChartCard, VazioDoBloco } from "./charts/chart-card";

type Props = { rows: TopOrigemRow[] };

export function TopOrigens({ rows }: Props) {
  return (
    <ChartCard
      titulo="Dez origens com mais resultado"
      descricao="No nível da campanha (origem e UTM), da que mais liberou para a que menos."
      flush={rows.length > 0}
    >
      {rows.length === 0 ? (
        <VazioDoBloco>Nenhum lead neste período.</VazioDoBloco>
      ) : (
        <Table containerClassName="rounded-none border-x-0 border-b-0">
          <THead>
            <Tr className="hover:bg-transparent">
              <Th className="w-[22%]">Origem</Th>
              <Th className="w-[18%]">UTM source</Th>
              <Th className="w-full">Campanha</Th>
              <Th numeric>Leads</Th>
              <Th numeric>Fechados</Th>
              <Th numeric>Liberado</Th>
              <Th numeric>Taxa</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((r, i) => (
              <Tr key={`${r.origem}-${r.utmSource}-${r.utmCampaign}-${i}`}>
                <Td className="font-medium text-fg-primary" title={r.origem}>
                  {r.origem}
                </Td>
                <Td className="text-fg-secondary" title={r.utmSource}>
                  {r.utmSource}
                </Td>
                <Td className="text-fg-secondary" title={r.utmCampaign}>
                  {r.utmCampaign}
                </Td>
                <Td numeric className="max-w-none">{r.leads}</Td>
                <Td numeric className="max-w-none">{r.fechados}</Td>
                <Td numeric className="max-w-none">
                  {r.totalLiberadoCentavos > 0 ? <Money centavos={r.totalLiberadoCentavos} /> : null}
                </Td>
                <Td numeric className="max-w-none">
                  {r.fechados > 0 ? `${(r.taxa * 100).toFixed(0)}%` : null}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </ChartCard>
  );
}
