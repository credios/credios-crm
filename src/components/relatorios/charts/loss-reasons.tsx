import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { LossReasonRow } from "@/lib/reports/queries";

import { BarraPercentual } from "./barra-percentual";
import { ChartCard, VazioDoBloco } from "./chart-card";

type Props = { rows: LossReasonRow[] };

/**
 * Motivos de perda em tabela (o donut com poucos dados ficava ilegível): cada
 * motivo com a quantidade e a parcela do total.
 */
export function LossReasonsChart({ rows }: Props) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  const ordenados = [...rows].sort((a, b) => b.count - a.count);

  return (
    <ChartCard
      titulo="Motivos de perda"
      descricao={
        total > 0
          ? `${total.toLocaleString("pt-BR")} leads perdidos ou desqualificados no período`
          : undefined
      }
      flush={total > 0}
    >
      {total === 0 ? (
        <VazioDoBloco>Nenhum lead foi perdido nem desqualificado neste período.</VazioDoBloco>
      ) : (
        <Table containerClassName="rounded-none border-x-0 border-b-0">
          <THead>
            <Tr className="hover:bg-transparent">
              <Th className="w-full">Motivo</Th>
              <Th numeric>Leads</Th>
              <Th>Parcela</Th>
            </Tr>
          </THead>
          <TBody>
            {ordenados.map((r) => (
              <Tr key={r.motivo}>
                <Td className="font-medium text-fg-primary" title={r.motivo}>
                  {r.motivo}
                </Td>
                <Td numeric className="max-w-none">
                  {r.count}
                </Td>
                <Td className="max-w-none">
                  <BarraPercentual pct={total > 0 ? (r.count / total) * 100 : 0} largura="8rem" />
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </ChartCard>
  );
}
