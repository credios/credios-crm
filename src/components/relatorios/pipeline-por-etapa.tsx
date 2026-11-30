import Link from "next/link";

import { StatusBadge } from "@/components/leads/status-badge";
import { Money } from "@/components/shared/money";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { totalDasEtapas, type EtapaResumo } from "@/lib/reports/etapas";

import { ChartCard, VazioDoBloco } from "./charts/chart-card";

/**
 * Pipeline ativo de um consultor por etapa (a seção que veio da antiga tela
 * Consultores): uma linha por etapa, na ordem do funil que o admin configurou,
 * com quantos leads e quanto buscam. Cada etapa leva à lista de leads dela.
 */
export function PipelinePorEtapa({
  etapas,
  consultorId,
}: {
  etapas: EtapaResumo[];
  consultorId: string;
}) {
  const total = totalDasEtapas(etapas);

  return (
    <ChartCard
      titulo="Pipeline ativo por etapa"
      descricao={
        total.leads === 0
          ? undefined
          : `${total.leads} ${total.leads === 1 ? "lead em atendimento" : "leads em atendimento"}, agrupados pela etapa do funil`
      }
      flush={etapas.length > 0}
    >
      {etapas.length === 0 ? (
        <VazioDoBloco>Nenhum lead ativo no momento.</VazioDoBloco>
      ) : (
        <Table containerClassName="rounded-none border-x-0 border-b-0">
          <THead>
            <Tr className="hover:bg-transparent">
              <Th className="w-full">Etapa</Th>
              <Th numeric>Leads</Th>
              <Th numeric>Valor buscado</Th>
              <Th className="w-0" />
            </Tr>
          </THead>
          <TBody>
            {etapas.map((e) => {
              const href = `/leads?consultorId=${encodeURIComponent(consultorId)}&status=${encodeURIComponent(e.status)}`;
              return (
                <Tr key={e.status}>
                  <Td className="max-w-none">
                    <Link href={href} prefetch={false} className="inline-flex hover:underline">
                      <StatusBadge status={e.status} />
                    </Link>
                  </Td>
                  <Td numeric className="max-w-none">
                    {e.leads}
                  </Td>
                  <Td numeric className="max-w-none">
                    <Money centavos={e.valorCentavos} />
                  </Td>
                  <Td className="max-w-none text-right">
                    <Link
                      href={href}
                      prefetch={false}
                      className="whitespace-nowrap text-xs font-medium text-text-link hover:underline"
                    >
                      Ver leads →
                    </Link>
                  </Td>
                </Tr>
              );
            })}
          </TBody>
          <tfoot>
            <Tr className="border-t border-line bg-sunken font-medium hover:bg-sunken">
              <Td className="max-w-none text-fg-secondary">Total</Td>
              <Td numeric className="max-w-none">
                {total.leads}
              </Td>
              <Td numeric className="max-w-none">
                <Money centavos={total.valorCentavos} />
              </Td>
              <Td />
            </Tr>
          </tfoot>
        </Table>
      )}
    </ChartCard>
  );
}
