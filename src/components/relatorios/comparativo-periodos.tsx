import { formatBrlShort } from "@/lib/formatters/currency";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { MIN_COMPARISON_BASE } from "@/lib/reports/comparativos";
import type { ComparativoRow } from "@/lib/reports/queries";
import { LIMITE_ESTAVEL, variacaoDoComparativo } from "@/lib/reports/variacao";
import { cn } from "@/lib/utils";

import { ChartCard } from "./charts/chart-card";

type Props = {
  rows: ComparativoRow[];
  /** Nome do período de comparação ("Período anterior equivalente" etc.). */
  comparisonLabel: string;
  /** false = o período anterior teve leads de menos: a coluna Variação fica em "—". */
  comparavel: boolean;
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

export function ComparativoPeriodos({ rows, comparisonLabel, comparavel }: Props) {
  const nota = comparavel
    ? `Variação abaixo de ${LIMITE_ESTAVEL}% é estável.`
    : `Sem variação: esse período teve menos de ${MIN_COMPARISON_BASE} leads.`;
  return (
    <ChartCard
      titulo="Comparativo de períodos"
      descricao={`Atual contra: ${comparisonLabel.toLowerCase()}. ${nota}`}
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
            // Em dias (ciclo de venda), cair é melhorar: a seta desce e fica verde.
            const variacao = variacaoDoComparativo(r.atual, r.anterior, {
              comparavel,
              menorEMelhor: r.formato === "dias",
            });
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
                    variacao.tone === "success" && "text-success-fg",
                    variacao.tone === "danger" && "text-danger-fg",
                    variacao.tone === "neutral" && "font-normal text-fg-tertiary",
                  )}
                >
                  {variacao.texto}
                </Td>
              </Tr>
            );
          })}
        </TBody>
      </Table>
    </ChartCard>
  );
}
