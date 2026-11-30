import { Stat, StatGroup } from "@/components/shared/stat";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { MqlSqlOrigemRow, MqlSqlResumo } from "@/lib/reports/queries";
import { variacaoStat } from "@/lib/reports/variacao";

import { BarraPercentual } from "./charts/barra-percentual";
import { ChartCard, VazioDoBloco } from "./charts/chart-card";

type Props = {
  resumo: MqlSqlResumo;
  resumoPrev: MqlSqlResumo | null;
  porOrigem: MqlSqlOrigemRow[];
};

const pct = (n: number) => `${Math.round(n * 100)}%`;
const pct1 = (n: number) =>
  `${(n * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/**
 * Funil de qualificação (MQL → SQL).
 *   MQL = lead atribuído a um consultor (minimamente qualificado no recebimento).
 *   SQL = MQL que o comercial não desqualificou (oportunidade aceita).
 * Separa a qualidade do lead (aceite) da eficiência de vendas (fechamento).
 * Duas moldagens lado a lado: o funil com as taxas, e a qualidade por origem.
 */
export function MqlSqlFunil({ resumo, resumoPrev, porOrigem }: Props) {
  const { leads, mql, sql, desqualificados, fechados } = resumo;
  const mqlRate = leads > 0 ? mql / leads : 0;
  const aceite = mql > 0 ? sql / mql : 0; // qualidade do lead
  const fechamento = sql > 0 ? fechados / sql : 0; // eficiência de vendas
  const desqRate = mql > 0 ? desqualificados / mql : 0;

  const aceitePrev = resumoPrev && resumoPrev.mql > 0 ? resumoPrev.sql / resumoPrev.mql : null;
  const fechamentoPrev =
    resumoPrev && resumoPrev.sql > 0 ? resumoPrev.fechados / resumoPrev.sql : null;
  const aceiteDelta = aceitePrev != null ? (aceite - aceitePrev) * 100 : null;
  const fechamentoDelta = fechamentoPrev != null ? (fechamento - fechamentoPrev) * 100 : null;

  const etapas = [
    { nome: "Recebidos", dica: "entradas no período", n: leads, conv: null as number | null, ganho: false },
    { nome: "MQL", dica: "atribuídos a consultor", n: mql, conv: mqlRate, ganho: false },
    { nome: "SQL", dica: "aceitos pelo comercial", n: sql, conv: aceite, ganho: false },
    { nome: "Fechados", dica: "ganhos", n: fechados, conv: fechamento, ganho: true },
  ];
  const maxN = Math.max(leads, 1);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ChartCard
        titulo="Funil de qualificação"
        descricao="MQL: atribuído a um consultor. SQL: aceito pelo comercial (não desqualificado). A coluna da direita é a parcela da etapa anterior."
      >
        <div className="space-y-4">
          <ul className="space-y-2.5">
            {etapas.map((e) => (
              <li
                key={e.nome}
                className="grid grid-cols-[4rem_minmax(0,1fr)_2.5rem_2.5rem] sm:grid-cols-[4.5rem_minmax(0,1fr)_2.75rem_2.75rem] items-center gap-3"
                title={e.dica}
              >
                <span className="truncate text-sm text-fg-primary">{e.nome}</span>
                <span className="h-6 min-w-0">
                  <span
                    className="block h-full rounded-r-[3px]"
                    style={{
                      width: `${Math.max((e.n / maxN) * 100, e.n > 0 ? 1.5 : 0)}%`,
                      background: e.ganho ? "var(--success)" : "var(--brand)",
                    }}
                  />
                </span>
                <span className="text-right text-sm font-medium tabular-nums text-fg-primary">
                  {e.n.toLocaleString("pt-BR")}
                </span>
                <span className="text-right text-xs tabular-nums text-fg-tertiary">
                  {e.conv != null ? pct(e.conv) : ""}
                </span>
              </li>
            ))}
          </ul>

          <StatGroup>
            <Stat
              label="Aceite comercial"
              value={pct1(aceite)}
              hint="sobre MQL"
              delta={variacaoStat(aceiteDelta, { sufixo: " pts" })}
            />
            <Stat
              label="Taxa de fechamento"
              value={pct1(fechamento)}
              hint="sobre SQL"
              delta={variacaoStat(fechamentoDelta, { sufixo: " pts" })}
            />
            <Stat
              label="Desqualificação"
              value={pct1(desqRate)}
              hint={`${desqualificados} de ${mql} MQL`}
            />
          </StatGroup>
        </div>
      </ChartCard>

      <ChartCard titulo="Qualidade por origem" flush={porOrigem.length > 0}>
        {porOrigem.length === 0 ? (
          <VazioDoBloco>Nenhum lead neste período.</VazioDoBloco>
        ) : (
          <Table containerClassName="rounded-none border-x-0 border-b-0">
            <THead>
              <Tr className="hover:bg-transparent">
                <Th className="w-full">Origem</Th>
                <Th numeric>Leads</Th>
                <Th numeric>MQL</Th>
                <Th numeric>SQL</Th>
                <Th>Aceite</Th>
                <Th numeric>Fechados</Th>
                <Th numeric>Taxa</Th>
              </Tr>
            </THead>
            <TBody>
              {porOrigem.map((r) => (
                <Tr key={r.origem}>
                  <Td className="font-medium text-fg-primary" title={r.origem}>
                    {r.origem}
                  </Td>
                  <Td numeric className="max-w-none">{r.leads}</Td>
                  <Td numeric className="max-w-none text-fg-secondary">{r.mql}</Td>
                  <Td numeric className="max-w-none">{r.sql}</Td>
                  <Td className="max-w-none">
                    {r.mql > 0 ? <BarraPercentual pct={r.taxaAceite * 100} largura="3.5rem" /> : null}
                  </Td>
                  <Td numeric className="max-w-none">{r.fechados}</Td>
                  <Td numeric className="max-w-none text-fg-secondary">
                    {r.sql > 0 ? `${Math.round(r.winRate * 100)}%` : null}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </ChartCard>
    </div>
  );
}
