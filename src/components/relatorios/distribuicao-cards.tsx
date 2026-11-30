import { Money } from "@/components/shared/money";
import { Stat, StatGroup } from "@/components/shared/stat";
import { formatBrlShort } from "@/lib/formatters/currency";
import type { DistribRow, Distribuicoes } from "@/lib/reports/queries";

import { ChartCard, VazioDoBloco } from "./charts/chart-card";
import { COR_OUTROS } from "./charts/theme";

type Props = {
  data: Distribuicoes;
  /** Limita o número de categorias mostradas por dimensão (resto agrupa em "Outros"). */
  topN?: number;
};

const SECTIONS: Array<{
  key: keyof Omit<Distribuicoes, "totalLeads" | "valores">;
  title: string;
}> = [
  { key: "tipoPessoa", title: "Tipo de pessoa" },
  { key: "objetivoCredito", title: "Objetivo do crédito" },
  { key: "tipoImovel", title: "Tipo de imóvel" },
  { key: "situacaoImovel", title: "Situação do imóvel" },
  { key: "ocupacao", title: "Ocupação" },
  { key: "estadoCivil", title: "Estado civil" },
];

/** Perfil dos leads do período: valores típicos e como se distribuem. */
export function DistribuicaoCards({ data, topN = 6 }: Props) {
  if (data.totalLeads === 0) {
    return (
      <ChartCard titulo="Perfil dos leads">
        <VazioDoBloco>Nenhum lead neste período.</VazioDoBloco>
      </ChartCard>
    );
  }

  return (
    <ChartCard
      titulo="Perfil dos leads no período"
      descricao={`${data.totalLeads.toLocaleString("pt-BR")} ${data.totalLeads === 1 ? "lead analisado" : "leads analisados"}: quem é o cliente típico que está chegando`}
    >
      <div className="space-y-5">
        <ValoresBlock valores={data.valores} />
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          {SECTIONS.map((sec) => (
            <DistribBlock key={sec.key} title={sec.title} rows={data[sec.key]} topN={topN} />
          ))}
        </div>
      </div>
    </ChartCard>
  );
}

function ValoresBlock({ valores }: { valores?: Distribuicoes["valores"] }) {
  // Defensivo: entradas antigas do Data Cache (geradas antes do campo
  // `valores` existir) ainda podem chegar aqui sem ele até o TTL expirar.
  // Sem este guard, o render quebra a PÁGINA INTEIRA (o erro borbulha pro
  // error boundary da rota, não é pego pelo renderSection que só envolve o
  // fetch). Ver também o bump da chave de cache em fetchDistribuicoes.
  if (!valores) return null;
  const itens = [
    { titulo: "Crédito buscado", stat: valores.credito },
    { titulo: "Valor do imóvel", stat: valores.imovel },
    { titulo: "Renda mensal", stat: valores.renda },
  ];
  // Só mostra se houver ao menos um valor preenchido em alguma dimensão.
  if (itens.every((i) => i.stat.n === 0)) return null;
  return (
    <div className="space-y-2">
      <StatGroup>
        {itens.map((i) => (
          <Stat
            key={i.titulo}
            label={`${i.titulo} (mediana)`}
            value={i.stat.n === 0 ? "—" : <Money centavos={i.stat.medianaCentavos} />}
            hint={
              i.stat.n === 0
                ? "sem dados"
                : `média ${formatBrlShort(i.stat.mediaCentavos)} · ${i.stat.n} com valor`
            }
          />
        ))}
      </StatGroup>
      <p className="text-xs text-fg-tertiary">
        A mediana é o valor do cliente típico: um valor digitado errado não a distorce, como
        distorce a média.
      </p>
    </div>
  );
}

function DistribBlock({
  title,
  rows,
  topN,
}: {
  title: string;
  rows: DistribRow[];
  topN: number;
}) {
  if (rows.length === 0) {
    return (
      <div className="space-y-1.5">
        <h3 className="text-xs font-medium text-fg-secondary">{title}</h3>
        <p className="text-xs text-fg-tertiary">Sem dados.</p>
      </div>
    );
  }

  // Top N + agrega o resto
  const top = rows.slice(0, topN).map((r) => ({ ...r, outros: false }));
  const rest = rows.slice(topN);
  const restCount = rest.reduce((s, r) => s + r.count, 0);
  const restPct = rest.reduce((s, r) => s + r.pct, 0);
  if (restCount > 0) {
    top.push({ valor: `Outros (${rest.length})`, count: restCount, pct: restPct, outros: true });
  }

  return (
    <div className="space-y-1.5">
      <h3 className="text-xs font-medium text-fg-secondary">{title}</h3>
      <ul className="space-y-1.5">
        {top.map((r) => {
          const pctNum = Math.round(r.pct * 100);
          return (
            <li key={r.valor} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate" title={r.valor}>
                  {r.valor}
                </span>
                <span className="shrink-0 tabular-nums text-fg-secondary">
                  {r.count} · {pctNum}%
                </span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(pctNum, 2)}%`,
                    background: r.outros ? COR_OUTROS : "var(--brand)",
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
