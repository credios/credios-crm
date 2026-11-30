type Point = { valor: number };

type Props = {
  points: Point[];
  width?: number;
  height?: number;
  /** Cor da linha. Padrão: o azul da marca. */
  color?: string;
  className?: string;
};

/**
 * Sparkline em SVG inline: uma linha reta de 1,5 px e o último ponto, sem
 * degradê nem área (plano de design, 5.20). Sem dependência — Recharts pesa
 * demais para 60×24 px. Usado nos números do Painel executivo.
 */
export function Sparkline({
  points,
  width = 80,
  height = 24,
  color = "var(--brand)",
  className,
}: Props) {
  if (points.length < 2) {
    return (
      <span
        className={className}
        style={{ display: "inline-block", width, height }}
      />
    );
  }

  const values = points.map((p) => p.valor);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  const range = max - min || 1;
  const stepX = (width - 4) / (points.length - 1);

  const coords = values.map((v, i) => {
    const x = 2 + i * stepX;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return [x, y] as const;
  });

  const linePath = coords
    .map(([x, y], i) => (i === 0 ? `M ${x},${y}` : `L ${x},${y}`))
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={className}
      style={{ overflow: "visible" }}
      aria-hidden
    >
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={coords[coords.length - 1]![0]}
        cy={coords[coords.length - 1]![1]}
        r={2}
        fill={color}
      />
    </svg>
  );
}
