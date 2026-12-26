"use client";

import { format, parse } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";

import { formatBrlShort } from "@/lib/formatters/currency";
import type { ReceitaMensalRow } from "@/lib/reports/queries";

import { ChartCard, VazioDoBloco } from "./chart-card";
import { ChartFrame } from "./chart-frame";
import { ChartTooltip } from "./chart-tooltip";
import {
  AXIS_TICK,
  CURSOR_BARRA,
  GRID_STROKE,
  RAIO_BARRA_VERTICAL,
} from "./theme";

type Props = {
  rows: ReceitaMensalRow[];
  /** Comissão é receita confidencial: só o admin vê o segundo gráfico. */
  mostrarComissao?: boolean;
};

const MARGEM = { top: 8, right: 4, bottom: 0, left: 0 };
/** Cabe o rótulo mais largo ("R$ 888,8 mil", 65 px) e os 8 px de folga do Recharts. */
const LARGURA_EIXO_Y = 74;

type Ponto = { mes: string; valor: number; fechados: number };

/** Valor curto numa linha só: o espaço comum deixaria o Recharts quebrar "R$ 6 mi". */
const valorNoEixo = (v: number) => formatBrlShort(Math.round(v * 100)).replace(/\s/g, "\u00A0");

/** "jan/26" no primeiro mês e a cada janeiro; nos demais só "fev", "mar"… */
const rotuloMes = (v: string, i: number) => {
  const data = parse(v, "yyyy-MM", new Date());
  return format(data, i === 0 || data.getMonth() === 0 ? "MMM/yy" : "MMM", { locale: ptBR });
};

/**
 * Receita realizada nos últimos 12 meses em DOIS gráficos empilhados, com o
 * mesmo eixo de meses: o valor liberado e a comissão. Um eixo Y por gráfico —
 * antes a comissão (1% a 2% do liberado) se achatava no eixo do liberado, ou
 * vivia num segundo eixo à direita.
 */
export function ReceitaMensalExec({ rows, mostrarComissao = true }: Props) {
  const liberado: Ponto[] = rows.map((r) => ({
    mes: r.mes,
    valor: r.valorLiberadoCentavos / 100,
    fechados: r.fechadosCount,
  }));
  const comissao: Ponto[] = rows.map((r) => ({
    mes: r.mes,
    valor: r.comissaoCentavos / 100,
    fechados: r.fechadosCount,
  }));

  const totalLiberado = liberado.reduce((s, d) => s + d.valor, 0);
  const totalComissao = comissao.reduce((s, d) => s + d.valor, 0);
  const totalFechados = rows.reduce((s, r) => s + r.fechadosCount, 0);

  return (
    <ChartCard
      titulo="Receita realizada, últimos 12 meses"
      descricao={`${totalFechados.toLocaleString("pt-BR")} ${totalFechados === 1 ? "fechamento" : "fechamentos"} no período`}
    >
      {rows.length === 0 ? (
        <VazioDoBloco>Nenhum fechamento nos últimos 12 meses.</VazioDoBloco>
      ) : (
        <div className="space-y-4">
          <GraficoMensal
            titulo="Valor liberado"
            total={totalLiberado}
            dados={liberado}
            cor="var(--brand)"
            nomeSerie="Valor liberado"
            comEixoX={!mostrarComissao}
          />
          {mostrarComissao && (
            <GraficoMensal
              titulo="Comissão"
              total={totalComissao}
              dados={comissao}
              cor="var(--success)"
              nomeSerie="Comissão"
              comEixoX
            />
          )}
        </div>
      )}
    </ChartCard>
  );
}

function GraficoMensal({
  titulo,
  total,
  dados,
  cor,
  nomeSerie,
  comEixoX,
}: {
  titulo: string;
  total: number;
  dados: Ponto[];
  cor: string;
  nomeSerie: string;
  comEixoX: boolean;
}) {
  return (
    <div>
      <p className="mb-1 flex items-center gap-1.5 text-xs text-fg-secondary">
        <span aria-hidden className="size-2 rounded-[2px]" style={{ background: cor }} />
        <span className="font-medium text-fg-primary">{titulo}</span>
        <span className="tabular-nums">{formatBrlShort(Math.round(total * 100))} no período</span>
      </p>
      <ChartFrame height={comEixoX ? 176 : 160}>
        {({ width, height }) => (
          <BarChart data={dados} width={width} height={height} margin={MARGEM}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis
              dataKey="mes"
              hide={!comEixoX}
              tickFormatter={rotuloMes}
              interval={0}
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={AXIS_TICK}
              axisLine={false}
              tickLine={false}
              width={LARGURA_EIXO_Y}
              tickCount={4}
              tickFormatter={valorNoEixo}
            />
            <Tooltip
              cursor={CURSOR_BARRA}
              content={
                <ChartTooltip
                  formatarTitulo={(v, payload) => {
                    const mes =
                      typeof v === "string"
                        ? format(parse(v, "yyyy-MM", new Date()), "MMMM 'de' yyyy", { locale: ptBR })
                        : String(v);
                    const n = Number(payload[0]?.payload?.fechados ?? 0);
                    return `${mes} · ${n} ${n === 1 ? "fechamento" : "fechamentos"}`;
                  }}
                  formatarValor={(v) => formatBrlShort(Math.round(v * 100))}
                />
              }
            />
            <Bar
              dataKey="valor"
              name={nomeSerie}
              fill={cor}
              maxBarSize={28}
              radius={RAIO_BARRA_VERTICAL}
              isAnimationActive={false}
            />
          </BarChart>
        )}
      </ChartFrame>
    </div>
  );
}
