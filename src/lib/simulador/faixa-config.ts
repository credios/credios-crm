// Tipos, defaults e saneamento da config da proposta em faixa — módulo PURO
// (sem server-only) pra ser importável em testes e client components.

export type FaixaTaxa = {
  /** Taxa mínima, % a.m. (ex.: 1.0) */
  taxaMinAm: number;
  /** Taxa máxima, % a.m. (ex.: 1.59) */
  taxaMaxAm: number;
};

/** Seguros obrigatórios estimados, somados à parcela e ao CET. */
export type SegurosConfig = {
  /** MIP (morte e invalidez): % ao mês sobre o saldo devedor. */
  mipPctMes: number;
  /** DFI (danos ao imóvel): % ao mês sobre o valor do imóvel. */
  dfiPctMes: number;
};

export type SimulacaoFaixaConfig = {
  /** Pós-fixado: taxa + IPCA. */
  pos: FaixaTaxa;
  /** Pré-fixado. */
  pre: FaixaTaxa;
  /** Prazos (meses) exibidos nas tabelas PRICE/SAC. */
  prazos: number[];
  /** Prazo destacado como cenário sugerido (também usado no CET e na renda). */
  prazoDestaque: number;
  /** Comprometimento de renda base, em % (ex.: 30). */
  comprometimentoRendaPct: number;
  /** Validade da proposta, em dias. */
  validadeDias: number;
  /** 0 e 0 = conta sem seguros. */
  seguros: SegurosConfig;
};

/** Teto aceito para cada seguro (% ao mês). Acima disso é erro de digitação. */
export const SEGURO_MAX_PCT_MES = 0.5;

export const SIMULACAO_FAIXA_DEFAULTS: SimulacaoFaixaConfig = {
  pos: { taxaMinAm: 1.09, taxaMaxAm: 1.59 },
  pre: { taxaMinAm: 1.39, taxaMaxAm: 1.99 },
  prazos: [60, 120, 180, 240],
  prazoDestaque: 240,
  comprometimentoRendaPct: 30,
  validadeDias: 30,
  seguros: { mipPctMes: 0.02, dfiPctMes: 0.01 },
};

/** Saneia um JSONB arbitrário pro shape válido (defaults onde inválido). */
export function saneSimulacaoConfig(raw: unknown): SimulacaoFaixaConfig {
  const c = (raw ?? {}) as Partial<SimulacaoFaixaConfig>;
  const d = SIMULACAO_FAIXA_DEFAULTS;
  const faixa = (f: Partial<FaixaTaxa> | undefined, def: FaixaTaxa): FaixaTaxa => {
    const min = Number(f?.taxaMinAm);
    const max = Number(f?.taxaMaxAm);
    if (!(min > 0) || !(max >= min)) return def;
    return { taxaMinAm: min, taxaMaxAm: max };
  };
  const prazos = Array.isArray(c.prazos)
    ? c.prazos.map(Number).filter((n) => Number.isInteger(n) && n >= 12 && n <= 420)
    : [];
  const prazosOk = prazos.length > 0 ? [...new Set(prazos)].sort((a, b) => a - b) : d.prazos;
  const destaque =
    Number.isInteger(c.prazoDestaque) && prazosOk.includes(c.prazoDestaque as number)
      ? (c.prazoDestaque as number)
      : prazosOk[prazosOk.length - 1]!;
  const comprometimento =
    Number(c.comprometimentoRendaPct) >= 10 && Number(c.comprometimentoRendaPct) <= 100
      ? Number(c.comprometimentoRendaPct)
      : d.comprometimentoRendaPct;
  const validade =
    Number.isInteger(c.validadeDias) && (c.validadeDias as number) >= 1
      ? (c.validadeDias as number)
      : d.validadeDias;
  // Zero é escolha válida do admin (sem seguro); ausente ou inválido = padrão.
  const seguro = (v: unknown, def: number): number =>
    typeof v === "number" && v >= 0 && v <= SEGURO_MAX_PCT_MES ? v : def;
  return {
    pos: faixa(c.pos, d.pos),
    pre: faixa(c.pre, d.pre),
    prazos: prazosOk,
    prazoDestaque: destaque,
    comprometimentoRendaPct: comprometimento,
    validadeDias: validade,
    seguros: {
      mipPctMes: seguro(c.seguros?.mipPctMes, d.seguros.mipPctMes),
      dfiPctMes: seguro(c.seguros?.dfiPctMes, d.seguros.dfiPctMes),
    },
  };
}

export type Indexacao = "pre" | "pos";

/** "1,09%" (2 casas; até 4 quando a taxa configurada tiver mais). */
export function pctTaxa(v: number): string {
  return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`;
}

/** "a partir de 1,09% a.m. + IPCA", para uma taxa mínima já conhecida. */
export function taxaAPartirDe(taxaMinAm: number, indexacao: Indexacao): string {
  return `a partir de ${pctTaxa(taxaMinAm)} a.m.${indexacao === "pos" ? " + IPCA" : ""}`;
}

/**
 * A taxa como a Credios fala dela ao cliente: "a partir de 1,09% a.m. + IPCA".
 * Sempre da configuração do admin, nunca um número fixo no texto.
 */
export function textoTaxaAPartirDe(
  cfg: Pick<SimulacaoFaixaConfig, "pos" | "pre">,
  indexacao: Indexacao = "pos",
): string {
  return taxaAPartirDe((indexacao === "pos" ? cfg.pos : cfg.pre).taxaMinAm, indexacao);
}
