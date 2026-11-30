/**
 * Filtros dos relatórios como chips (plano de design, 5.8): a partir dos
 * parâmetros da URL, o texto que cada chip mostra ("Período: Últimos 30 dias",
 * "Consultor: 2", "Valor: R$ 500 mil+"). Os nomes dos parâmetros não mudam —
 * links salvos e o cache dos relatórios dependem deles.
 */

import { formatBrlShort } from "@/lib/formatters/currency";
import { PRODUTO_LABEL_CURTO, PRODUTOS, type Produto } from "@/lib/produtos";
import {
  COMPARACAO_MODES,
  PERIODO_LABEL,
  PERIODO_PRESETS,
  type ComparacaoMode,
  type PeriodoPreset,
} from "@/lib/validators/report";

export type ParamsLeitura = { get(nome: string): string | null };

/** Nome de cada período nos chips e menus ("custom" em português). */
export const PERIODO_ROTULO: Record<PeriodoPreset, string> = {
  ...PERIODO_LABEL,
  custom: "Personalizado",
};

/** Período com que a página abre quando a URL não diz nada. */
export const PERIODO_PADRAO: PeriodoPreset = "30d";
/** O Painel executivo abre no mês atual. */
export const PERIODO_PADRAO_EXECUTIVO: PeriodoPreset = "mes_atual";
export const COMPARACAO_PADRAO: ComparacaoMode = "anterior_equivalente";

/** Períodos que o Painel executivo oferece (foco em comparação). */
export const PERIODOS_EXECUTIVO: PeriodoPreset[] = [
  "mes_atual",
  "mes_anterior",
  "trimestre",
  "ano",
  "ultimos_12m",
  "custom",
];

/** "a,b,c" → ["a", "b", "c"] (vazio e espaços saem). */
export function listaDoParam(valor: string | null | undefined): string[] {
  if (!valor) return [];
  return valor
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Lista → parâmetro; vazia = parâmetro ausente (null). */
export function listaParaParam(itens: string[]): string | null {
  return itens.length > 0 ? itens.join(",") : null;
}

/**
 * Cópia dos parâmetros com as mudanças aplicadas. Valor `null` (ou vazio)
 * tira o parâmetro da URL — filtro sem valor não deixa rastro.
 */
export function comParams(
  params: URLSearchParams,
  mudancas: Record<string, string | null>,
): URLSearchParams {
  const next = new URLSearchParams(params.toString());
  for (const [chave, valor] of Object.entries(mudancas)) {
    if (valor != null && valor !== "") next.set(chave, valor);
    else next.delete(chave);
  }
  return next;
}

/** "2026-11-30" → "30/11/26" (sem passar por Date: não há fuso para errar). */
export function dataIsoCurta(iso: string | null | undefined): string | null {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return `${m[3]}/${m[2]}/${m[1]!.slice(2)}`;
}

function presetValido(valor: string | null): PeriodoPreset | null {
  return (PERIODO_PRESETS as readonly string[]).includes(valor ?? "")
    ? (valor as PeriodoPreset)
    : null;
}

/** Texto do período: o nome do preset ou, no personalizado, as duas datas. */
export function resumoPeriodo(
  params: ParamsLeitura,
  padrao: PeriodoPreset = PERIODO_PADRAO,
): string {
  const preset = presetValido(params.get("periodo")) ?? padrao;
  if (preset !== "custom") return PERIODO_ROTULO[preset];
  const de = dataIsoCurta(params.get("dataDe"));
  const ate = dataIsoCurta(params.get("dataAte"));
  if (de && ate) return `${de} – ${ate}`;
  if (de) return `desde ${de}`;
  if (ate) return `até ${ate}`;
  return PERIODO_ROTULO.custom;
}

/** Seleção múltipla: nada → null; um → o nome; vários → "3 consultores". */
export function resumoSelecao(
  selecionados: string[],
  rotulo: (id: string) => string,
  plural: string,
): string | null {
  if (selecionados.length === 0) return null;
  if (selecionados.length === 1) return rotulo(selecionados[0]!);
  return `${selecionados.length} ${plural}`;
}

/** Faixa de valor: "R$ 500 mil+", "até R$ 1 mi" ou "R$ 500 mil – R$ 1 mi". */
export function resumoValor(
  minCentavos: number | null | undefined,
  maxCentavos: number | null | undefined,
): string | null {
  const min = minCentavos && minCentavos > 0 ? minCentavos : null;
  const max = maxCentavos && maxCentavos > 0 ? maxCentavos : null;
  if (min && max) return `${formatBrlShort(min)} – ${formatBrlShort(max)}`;
  if (min) return `${formatBrlShort(min)}+`;
  if (max) return `até ${formatBrlShort(max)}`;
  return null;
}

function numeroDoParam(valor: string | null): number | null {
  if (!valor) return null;
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export type ChipsRelatorio = {
  periodo: string;
  /** Preset escolhido (para marcar a opção no menu). */
  periodoPreset: PeriodoPreset;
  produto: string | null;
  consultor: string | null;
  origem: string | null;
  uf: string | null;
  valor: string | null;
  /** Algum filtro difere do padrão da página (mostra "Limpar"). */
  filtrado: boolean;
};

export type ContextoChips = {
  consultores: { id: string; nome: string }[];
  periodoPadrao?: PeriodoPreset;
};

/** Texto de cada chip da barra de filtros de Relatórios (Operação). */
export function montarChipsRelatorio(
  params: ParamsLeitura,
  ctx: ContextoChips,
): ChipsRelatorio {
  const padrao = ctx.periodoPadrao ?? PERIODO_PADRAO;
  const periodoPreset = presetValido(params.get("periodo")) ?? padrao;

  const produtoParam = params.get("produto");
  const produto = (PRODUTOS as readonly string[]).includes(produtoParam ?? "")
    ? PRODUTO_LABEL_CURTO[produtoParam as Produto]
    : null;

  const nomeConsultor = (id: string) =>
    ctx.consultores.find((c) => c.id === id)?.nome ?? "1 consultor";
  const consultor = resumoSelecao(
    listaDoParam(params.get("consultorIds")),
    nomeConsultor,
    "consultores",
  );
  const origem = resumoSelecao(listaDoParam(params.get("origens")), (o) => o, "origens");
  const uf = resumoSelecao(listaDoParam(params.get("ufs")), (u) => u, "estados");
  const valor = resumoValor(
    numeroDoParam(params.get("valorMinCentavos")),
    numeroDoParam(params.get("valorMaxCentavos")),
  );

  return {
    periodo: resumoPeriodo(params, padrao),
    periodoPreset,
    produto,
    consultor,
    origem,
    uf,
    valor,
    filtrado: periodoPreset !== padrao || !!(produto || consultor || origem || uf || valor),
  };
}

/** Texto curto do chip "Comparar com" (o menu mostra o nome por extenso). */
export const COMPARACAO_RESUMO: Record<ComparacaoMode, string> = {
  anterior_equivalente: "Anterior",
  ano_passado: "Ano passado",
  sem: "Nenhuma",
};

export type ChipsExecutivo = {
  periodo: string;
  periodoPreset: PeriodoPreset;
  comparar: string;
  compararModo: ComparacaoMode;
  produto: string | null;
};

/** Texto de cada chip do Painel executivo: Período · Comparar com · Produto. */
export function montarChipsExecutivo(params: ParamsLeitura): ChipsExecutivo {
  const periodoPreset = presetValido(params.get("periodo")) ?? PERIODO_PADRAO_EXECUTIVO;
  const modoParam = params.get("comparar");
  const compararModo = (COMPARACAO_MODES as readonly string[]).includes(modoParam ?? "")
    ? (modoParam as ComparacaoMode)
    : COMPARACAO_PADRAO;
  const produtoParam = params.get("produto");
  return {
    periodo: resumoPeriodo(params, PERIODO_PADRAO_EXECUTIVO),
    periodoPreset,
    comparar: COMPARACAO_RESUMO[compararModo],
    compararModo,
    produto: (PRODUTOS as readonly string[]).includes(produtoParam ?? "")
      ? PRODUTO_LABEL_CURTO[produtoParam as Produto]
      : null,
  };
}
