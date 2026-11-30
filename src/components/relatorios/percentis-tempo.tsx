import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { PercentilRow } from "@/lib/reports/queries";

import { ChartCard, VazioDoBloco } from "./charts/chart-card";

type Props = { rows: PercentilRow[] };

function fmt(v: number | null, unidade: PercentilRow["unidade"]): string {
  if (v == null) return "";
  if (unidade === "min") return `${Math.round(v)} min`;
  if (unidade === "horas") return `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`;
  return `${Math.round(v)} d`;
}

/**
 * Tempo até cada marco, em percentis (P25, mediana, P75, P90): serve para
 * decidir prazo de atendimento e quando um lead deixa de valer a pena.
 */
export function PercentisTempo({ rows }: Props) {
  const empty = rows.every(
    (r) => r.p25 == null && r.p50 == null && r.p75 == null && r.p90 == null,
  );

  return (
    <ChartCard
      titulo="Tempo até cada marco"
      descricao="P25: 25% chegam em até esse tempo. P90: 90% chegam até aí, o que sobra é a cauda."
      flush={!empty}
    >
      {empty ? (
        <VazioDoBloco>Ainda não há dados suficientes neste período.</VazioDoBloco>
      ) : (
        <Table containerClassName="rounded-none border-x-0 border-b-0">
          <THead>
            <Tr className="hover:bg-transparent">
              <Th className="w-full">Marco</Th>
              <Th numeric>P25</Th>
              <Th numeric>Mediana</Th>
              <Th numeric>P75</Th>
              <Th numeric>P90</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((r) => (
              <Tr key={r.metrica}>
                <Td className="font-medium text-fg-primary" title={r.metrica}>
                  {r.metrica}
                </Td>
                <Td numeric className="max-w-none text-fg-secondary">{fmt(r.p25, r.unidade)}</Td>
                <Td numeric className="max-w-none font-semibold">{fmt(r.p50, r.unidade)}</Td>
                <Td numeric className="max-w-none text-fg-secondary">{fmt(r.p75, r.unidade)}</Td>
                <Td numeric className="max-w-none text-fg-secondary">{fmt(r.p90, r.unidade)}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </ChartCard>
  );
}
