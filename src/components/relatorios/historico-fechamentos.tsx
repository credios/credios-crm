import Link from "next/link";

import { Money } from "@/components/shared/money";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateBr } from "@/lib/formatters/date";
import type { FechamentoRow } from "@/lib/reports/queries";

import { ChartCard } from "./charts/chart-card";

type Props = {
  rows: FechamentoRow[];
  /** Quando true (não-admin), oculta colunas R$ liberado e R$ comissão. */
  hideValor?: boolean;
};

export function HistoricoFechamentos({ rows, hideValor }: Props) {
  if (rows.length === 0) return null;

  const totalLiberado = rows.reduce((s, r) => s + r.valorLiberadoCentavos, 0);
  const totalComissao = rows.reduce((s, r) => s + r.comissaoCentavos, 0);
  const cicloMedio = Math.round(rows.reduce((s, r) => s + r.cicloDias, 0) / rows.length);

  return (
    <ChartCard
      titulo="Fechamentos no período"
      descricao={`${rows.length} ${rows.length === 1 ? "operação fechada" : "operações fechadas"} · ciclo médio de ${cicloMedio} dias`}
      flush
    >
      <Table containerClassName="rounded-none border-x-0 border-b-0">
        <THead>
          <Tr className="hover:bg-transparent">
            <Th>Data</Th>
            <Th className="w-full">Lead</Th>
            {!hideValor && <Th className="w-44">Banco</Th>}
            {!hideValor && <Th numeric>Liberado</Th>}
            {!hideValor && <Th numeric>Comissão</Th>}
            <Th numeric>Ciclo</Th>
          </Tr>
        </THead>
        <TBody>
          {rows.map((r) => (
            <Tr key={r.leadId}>
              <Td className="max-w-none tabular-nums text-fg-secondary">
                {formatDateBr(r.dataFechamento)}
              </Td>
              <Td className="font-medium text-fg-primary">
                <Link href={`/leads/${r.leadId}`} prefetch={false} className="hover:underline">
                  {r.leadNome}
                </Link>
              </Td>
              {!hideValor && (
                <Td className="text-fg-secondary" title={r.bancoAprovador ?? undefined}>
                  {r.bancoAprovador}
                </Td>
              )}
              {!hideValor && (
                <Td numeric className="max-w-none">
                  <Money centavos={r.valorLiberadoCentavos} variant="inteiro" />
                </Td>
              )}
              {!hideValor && (
                <Td numeric className="max-w-none">
                  <Money centavos={r.comissaoCentavos} variant="exato" />
                </Td>
              )}
              <Td numeric className="max-w-none">{r.cicloDias} d</Td>
            </Tr>
          ))}
        </TBody>
        {!hideValor && (
          <tfoot>
            <Tr className="border-t border-line bg-sunken font-medium hover:bg-sunken">
              <Td colSpan={3} className="max-w-none text-right text-fg-secondary">
                Total
              </Td>
              <Td numeric className="max-w-none">
                <Money centavos={totalLiberado} variant="inteiro" />
              </Td>
              <Td numeric className="max-w-none">
                <Money centavos={totalComissao} variant="exato" />
              </Td>
              <Td />
            </Tr>
          </tfoot>
        )}
      </Table>
    </ChartCard>
  );
}
