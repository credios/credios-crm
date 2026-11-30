import { Money } from "@/components/shared/money";
import { Dica } from "@/components/ui/tooltip";
import type { ProjecaoMes } from "@/lib/reports/queries";

import { ChartCard } from "./charts/chart-card";

type Props = { proj: ProjecaoMes };

/**
 * Projeção do mês: o único número grande do Painel executivo (28 px). Abaixo,
 * quanto da comissão já está fechada e o que se espera dos leads em negociação.
 */
export function ProjecaoMesCard({ proj }: Props) {
  const adicionalEsperado = proj.projetadoCentavos - proj.comissaoFechadaCentavos;
  const fechadoPct =
    proj.projetadoCentavos > 0
      ? (proj.comissaoFechadaCentavos / proj.projetadoCentavos) * 100
      : 0;

  return (
    <ChartCard
      titulo="Projeção do mês"
      descricao="Comissão já fechada mais o esperado dos leads em negociação"
    >
      <div className="space-y-4">
        <p
          className="font-semibold tracking-tight tabular-nums text-fg-primary"
          style={{ fontSize: 28, lineHeight: "36px" }}
        >
          <Money centavos={proj.projetadoCentavos} />
        </p>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-fg-secondary">Já fechado</span>
            <span className="tabular-nums text-fg-primary">
              <Money centavos={proj.comissaoFechadaCentavos} /> · {fechadoPct.toFixed(0)}%
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-success"
              style={{ width: `${Math.min(100, fechadoPct)}%` }}
            />
          </div>
        </div>

        <dl className="space-y-1.5 border-t border-line-subtle pt-3 text-xs">
          <Linha
            rotulo="Em negociação agora"
            valor={
              <>
                {proj.emNegociacaoCount} leads · <Money centavos={proj.pipelineEmNegociacaoCentavos} />
              </>
            }
          />
          <Linha rotulo="Comissão média (90 dias)" valor={<Money centavos={proj.comissaoMediaCentavos} />} />
          <Linha
            rotulo="Taxa de fechamento histórica"
            valor={`${(proj.winRateHistorico * 100).toFixed(0)}%`}
          />
          <Linha
            destaque
            rotulo={
              <Dica texto="Leads em negociação, vezes a comissão média, vezes a taxa de fechamento dos últimos 90 dias.">
                <span className="cursor-help underline decoration-dotted underline-offset-2">
                  Esperado adicional
                </span>
              </Dica>
            }
            valor={<Money centavos={adicionalEsperado} />}
          />
        </dl>
      </div>
    </ChartCard>
  );
}

function Linha({
  rotulo,
  valor,
  destaque,
}: {
  rotulo: React.ReactNode;
  valor: React.ReactNode;
  destaque?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-fg-secondary">{rotulo}</dt>
      <dd className={destaque ? "font-semibold tabular-nums text-fg-primary" : "tabular-nums text-fg-primary"}>
        {valor}
      </dd>
    </div>
  );
}
