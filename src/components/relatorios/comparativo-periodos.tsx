import { formatBrlShort } from "@/lib/formatters/currency";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { pctDelta } from "@/lib/reports/comparativos";
import type { ComparativoRow } from "@/lib/reports/queries";
import { variacaoStat } from "@/lib/reports/variacao";
import { cn } from "@/lib/utils";

import { ChartCard } from "./charts/chart-card";

type Props = {
  rows: ComparativoRow[];
  /** Nome do período de comparação ("Período anterior equivalente" etc.). */
  comparisonLabel: string;
};

function formatValue(v: number, formato: ComparativoRow["formato"]): string {
  switch (formato) {
    case "centavos":
      return formatBrlShort(v);
    case "pct":
      return `${v.toFixed(1).replace(".", ",")}%`;
    case "dias":
      return `${Math.round(v)} d`;
    case "numero":
      return new Intl.NumberFormat("pt-BR").format(v);
  }
}

/** Menos de 2% de variação conta como estável: não ganha seta nem cor. */
const LIMITE_ESTAVEL = 2;

export function ComparativoPeriodos({ rows, comparisonLabel }: Props) {
  return (
    <ChartCard
      titulo="Comparativo de períodos"
      descricao={`Atual contra: ${comparisonLabel.toLowerCase()}. Variação abaixo de ${LIMITE_ESTAVEL}% é estável.`}
      flush
    >
      <Table containerClassName="rounded-none border-x-0 border-b-0">
        <THead>
          <Tr className="hover:bg-transparent">
            <Th className="w-full">Métrica</Th>
            <Th numeric>Atual</Th>
            <Th numeric>Anterior</Th>
            <Th numeric>Variação</Th>
          </Tr>
        </THead>
        <TBody>
          {rows.map((r) => {
            const delta = pctDelta(r.atual, r.anterior);
            // Em dias (ciclo de venda), cair é melhorar: a seta desce e fica verde.
            const variacao =
              delta == null || Math.abs(delta) < LIMITE_ESTAVEL
                ? undefined
                : variacaoStat(delta, { menorEMelhor: r.formato === "dias" });
            return (
              <Tr key={r.metrica}>
                <Td className="font-medium text-fg-primary" title={r.metrica}>
                  {r.metrica}
                </Td>
                <Td numeric className="max-w-none">{formatValue(r.atual, r.formato)}</Td>
                <Td numeric className="max-w-none text-fg-secondary">
                  {formatValue(r.anterior, r.formato)}
                </Td>
                <Td
                  numeric
                  className={cn(
                    "max-w-none font-medium",
                    variacao?.tone === "success" && "text-success-fg",
                    variacao?.tone === "danger" && "text-danger-fg",
                    !variacao && "font-normal text-fg-tertiary",
                  )}
                >
                  {variacao?.texto ?? (delta == null ? "" : "estável")}
                </Td>
              </Tr>
            );
          })}
        </TBody>
      </Table>
    </ChartCard>
  );
}
