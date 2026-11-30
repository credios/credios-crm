"use client";

import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Tooltip,
  useXAxisScale,
  useYAxisScale,
  XAxis,
  YAxis,
} from "recharts";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { VolumePorDiaRow } from "@/lib/reports/queries";
import { CHANNELS } from "@/lib/tracking/taxonomy";

import { ChartCard, Legenda, VazioDoBloco } from "./chart-card";
import { ChartFrame } from "./chart-frame";
import { ChartTooltip } from "./chart-tooltip";
import {
  agruparCanais,
  AXIS_TICK,
  CURSOR_BARRA,
  GRID_STROKE,
  RAIO_BARRA_VERTICAL,
  type SerieCanal,
} from "./theme";

type Props = {
  /**
   * Rows granulares vindas do server (dia × channel × desqualificado).
   * Toggle/dropdown agregam/filtram CLIENT-SIDE — evita roundtrip e
   * re-render das outras seções do dashboard.
   */
  rows: VolumePorDiaRow[];
  /** Estado inicial do filtro de canal (vem da URL pra bookmarkability). */
  initialCanal?: string;
  /** Estado inicial do toggle "esconder desqualificados". */
  initialExcluirDesq?: boolean;
};

// Sentinela do dropdown
const TODOS = "__todos__";

/** Acima disso o número de cada dia sobre a barra se atropela: só o tooltip. */
const MAX_DIAS_COM_TOTAL = 31;

// ============================================================================
// TotalsLayer — desenha o total de cada dia acima da barra empilhada.
// ============================================================================
// Vive como filho direto do BarChart pra acessar o contexto via hooks do
// Recharts 3 (useXAxisScale/useYAxisScale). As escalas são funções d3 que
// mapeiam valor → pixel; no eixo categórico (band scale) `position: "middle"`
// dá o centro da banda.
function TotalsLayer({
  data,
}: {
  data: Array<Record<string, string | number | null>>;
}) {
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();
  if (!xScale || !yScale) return null;
  return (
    // pointerEvents:none → não bloqueia o hover/tooltip dos Bars abaixo.
    <g style={{ pointerEvents: "none" }}>
      {data.map((row) => {
        const total = Number(row.__total ?? 0);
        if (!Number.isFinite(total) || total <= 0) return null;
        const dia = String(row.dia ?? "");
        const x = xScale(dia, { position: "middle" });
        const y = yScale(total);
        if (typeof x !== "number" || typeof y !== "number") return null;
        return (
          <text
            key={dia}
            x={x}
            y={y - 6}
            textAnchor="middle"
            style={{
              fontSize: 11,
              fontWeight: 500,
              fontVariantNumeric: "tabular-nums",
              fill: "var(--text-secondary)",
            }}
          >
            {total}
          </text>
        );
      })}
    </g>
  );
}

export function VolumePorDiaChart({
  rows,
  initialCanal,
  initialExcluirDesq = false,
}: Props) {
  // State local — sem URL state, sem server roundtrip. Toggle é instantâneo.
  // initialCanal/initialExcluirDesq vêm dos searchParams (página passa)
  // pra preservar bookmarkability — mas mudanças subsequentes ficam locais.
  const [selectedCanal, setSelectedCanal] = useState<string | undefined>(initialCanal);
  const [excluirDesq, setExcluirDesq] = useState(initialExcluirDesq);

  const { data, series, totalNoPeriodo } = useMemo(
    () => aggregate(rows, { selectedCanal, excluirDesq }),
    [rows, selectedCanal, excluirDesq],
  );

  return (
    <ChartCard
      titulo="Leads por dia"
      descricao={
        <>
          {totalNoPeriodo.toLocaleString("pt-BR")} leads no período, por canal
          {excluirDesq && " · sem desqualificados"}
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-fg-secondary">
          <Switch
            checked={excluirDesq}
            onCheckedChange={setExcluirDesq}
            aria-label="Esconder leads desqualificados"
          />
          Esconder desqualificados
        </label>
        <Select
          value={selectedCanal ?? TODOS}
          onValueChange={(v) => setSelectedCanal(v && v !== TODOS ? v : undefined)}
        >
          <SelectTrigger className="h-7 w-40" aria-label="Canal">
            <SelectValue>{selectedCanal ?? "Todos os canais"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos os canais</SelectItem>
            {CHANNELS.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {data.length === 0 ? (
        <VazioDoBloco>Nenhum lead neste período.</VazioDoBloco>
      ) : (
        <>
          <ChartFrame height={216}>
            {({ width, height }) => (
              <BarChart
                data={data}
                barCategoryGap="20%"
                width={width}
                height={height}
                margin={{ top: data.length <= MAX_DIAS_COM_TOTAL ? 20 : 8, right: 4, bottom: 0, left: 0 }}
              >
                <CartesianGrid vertical={false} stroke={GRID_STROKE} />
                <XAxis
                  dataKey="dia"
                  tickFormatter={(v: string) => format(parseISO(v), "dd/MM", { locale: ptBR })}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis
                  allowDecimals={false}
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  width={28}
                  tickCount={4}
                />
                <Tooltip
                  cursor={CURSOR_BARRA}
                  content={
                    <ChartTooltip
                      ocultarZeros
                      mostrarTotal
                      formatarTitulo={(v) =>
                        typeof v === "string"
                          ? format(parseISO(v), "dd 'de' MMM, yyyy", { locale: ptBR })
                          : String(v)
                      }
                    />
                  }
                />
                {series.map((s, i) => (
                  <Bar
                    key={s.chave}
                    dataKey={s.chave}
                    name={s.nome}
                    stackId="vol"
                    fill={s.cor}
                    stroke="var(--card)"
                    strokeWidth={1}
                    radius={i === series.length - 1 ? RAIO_BARRA_VERTICAL : 0}
                    isAnimationActive={false}
                  />
                ))}
                {data.length <= MAX_DIAS_COM_TOTAL && <TotalsLayer data={data} />}
              </BarChart>
            )}
          </ChartFrame>
          <Legenda
            itens={series.map((s) => ({ nome: s.nome, cor: s.cor }))}
            className="mt-3 justify-start"
          />
        </>
      )}
    </ChartCard>
  );
}

// ============================================================================
// Agregação client-side
// ============================================================================
// Recebe rows granulares (dia × channel × desqualificado) e produz a estrutura
// que o BarChart espera: uma linha por dia, uma coluna por SÉRIE (os canais de
// maior volume e "Outros") e `__total` pro número sobre a pilha.

function aggregate(
  rows: VolumePorDiaRow[],
  opts: { selectedCanal?: string; excluirDesq: boolean },
): {
  data: Array<Record<string, string | number | null>>;
  series: SerieCanal[];
  totalNoPeriodo: number;
} {
  const porDiaCanal = new Map<string, Record<string, number>>();
  const totaisCanal: Record<string, number> = {};
  let totalNoPeriodo = 0;

  for (const r of rows) {
    if (opts.excluirDesq && r.desqualificado) continue;
    if (opts.selectedCanal && r.channel !== opts.selectedCanal) continue;
    const dia = porDiaCanal.get(r.dia) ?? {};
    dia[r.channel] = (dia[r.channel] ?? 0) + r.count;
    porDiaCanal.set(r.dia, dia);
    totaisCanal[r.channel] = (totaisCanal[r.channel] ?? 0) + r.count;
    totalNoPeriodo += r.count;
  }

  const { series, destino } = agruparCanais(totaisCanal, {
    selecionado: opts.selectedCanal,
  });

  const data = Array.from(porDiaCanal.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, porCanal]) => {
      const linha: Record<string, string | number | null> = { dia };
      let total = 0;
      for (const s of series) linha[s.chave] = null;
      for (const [canal, n] of Object.entries(porCanal)) {
        const chave = destino[canal]!;
        linha[chave] = ((linha[chave] as number | null) ?? 0) + n;
        total += n;
      }
      linha.__total = total;
      return linha;
    });

  return { data, series, totalNoPeriodo };
}
