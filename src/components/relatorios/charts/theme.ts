// Cores e estilos dos gráficos (plano de design, 4.12 e 5.20). Todo gráfico
// consome daqui; as cores são as variáveis `--chart-1…8` e `--chart-other` do
// escopo do CRM (claro e escuro), nunca um hexadecimal.

/** Canal → posição na paleta categórica (a cor segue a entidade, não a ordem). */
export const CANAL_POSICAO: Record<string, number> = {
  "Paid Search": 1,
  "Paid Social": 2,
  "Organic Search": 3,
  "Indicação": 4,
  "Organic Social": 5,
  "Referral": 6,
  "AI Assistant": 7,
  "Paid Video": 8,
};

/** Cinza para tudo o que não tem posição: Outros, Direto, Sem canal, Manual. */
export const COR_OUTROS = "var(--chart-other)";

/** Nome da série que reúne os canais sem posição própria. */
export const SERIE_OUTROS = "Outros";

/** `var(--chart-N)` do canal, ou cinza quando ele entra em "Outros". */
export function corDoCanal(canal: string): string {
  const pos = CANAL_POSICAO[canal];
  return pos ? `var(--chart-${pos})` : COR_OUTROS;
}

export type SerieCanal = { chave: string; nome: string; cor: string };

/**
 * Séries de um gráfico por canal: no máximo `max` canais com cor própria (os
 * de maior volume) e todo o resto — E-mail, Paid Display, Direto, Manual, Sem
 * canal e o que passar do limite — somado em "Outros", em cinza. Um canal
 * escolhido no filtro nunca é agrupado.
 *
 * `destino` diz em que série cada canal caiu; as séries saem na ordem das
 * posições da paleta, com "Outros" por último.
 */
export function agruparCanais(
  totais: Record<string, number>,
  opts: { max?: number; selecionado?: string } = {},
): { series: SerieCanal[]; destino: Record<string, string> } {
  const max = opts.max ?? 6;
  const comPosicao = Object.entries(totais)
    .filter(([canal, total]) => total > 0 && CANAL_POSICAO[canal])
    .sort(([a, ta], [b, tb]) => tb - ta || CANAL_POSICAO[a]! - CANAL_POSICAO[b]!)
    .slice(0, max)
    .map(([canal]) => canal);
  const proprios = new Set(comPosicao);
  if (opts.selecionado && totais[opts.selecionado] !== undefined) {
    proprios.add(opts.selecionado);
  }

  const destino: Record<string, string> = {};
  let temOutros = false;
  for (const [canal, total] of Object.entries(totais)) {
    if (proprios.has(canal)) destino[canal] = canal;
    else {
      destino[canal] = SERIE_OUTROS;
      // Canal sem nenhum lead não faz aparecer a série "Outros".
      if (total > 0) temOutros = true;
    }
  }

  const series: SerieCanal[] = Array.from(proprios)
    .sort((a, b) => (CANAL_POSICAO[a] ?? 99) - (CANAL_POSICAO[b] ?? 99))
    .map((canal) => ({ chave: canal, nome: canal, cor: corDoCanal(canal) }));
  if (temOutros) series.push({ chave: SERIE_OUTROS, nome: SERIE_OUTROS, cor: COR_OUTROS });
  return { series, destino };
}

/**
 * Cor de uma etapa do funil: em andamento em azul, fechado em verde, encerrados
 * (perdido, desqualificado e os criados pelo admin como terminais) em cinza.
 */
export function corDaEtapa(
  status: string,
  encerrados: ReadonlySet<string> = ENCERRADOS_PADRAO,
): string {
  if (status === "fechado") return "var(--success)";
  if (encerrados.has(status)) return COR_OUTROS;
  return "var(--brand)";
}

const ENCERRADOS_PADRAO: ReadonlySet<string> = new Set(["perdido", "desqualificado"]);

/** Texto do eixo: 11 px, cor terciária, algarismos tabulares. */
export const AXIS_TICK = {
  fontSize: 11,
  fill: "var(--text-tertiary)",
};

/** Linhas de grade: só horizontais, em `--border-subtle`. */
export const GRID_STROKE = "var(--border-subtle)";

/** Barra com o canto de cima arredondado (3 px). */
export const RAIO_BARRA_VERTICAL: [number, number, number, number] = [3, 3, 0, 0];
/** Barra horizontal: canto do lado direito arredondado. */
export const RAIO_BARRA_HORIZONTAL: [number, number, number, number] = [0, 3, 3, 0];

/** Cursor do tooltip nas barras: um tom de fundo, sem contorno. */
export const CURSOR_BARRA = { fill: "var(--surface-hover)" };

/** Cursor do tooltip nas linhas: um fio vertical. */
export const CURSOR_LINHA = { stroke: "var(--border-strong)", strokeWidth: 1 };
