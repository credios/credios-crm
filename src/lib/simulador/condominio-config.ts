// Tipos, defaults e saneamento da config do CRÉDITO PARA CONDOMÍNIO: os juros
// com que o link do síndico abre e os do simulador do portal de parceiros.
// Módulo PURO, importável em testes e client components. O admin edita em
// /configuracoes/simulacao-condominio; o acesso ao banco fica em ./config.ts.

import { TAXA_MAX_CONDOMINIO_AM, TAXAS_PADRAO_CONDOMINIO } from "@/lib/condominio/simulacao";

export type PrazoTaxa = {
  /** Prazo em meses. */
  meses: number;
  /** Taxa de juros, % a.m. (ex.: 2.5). */
  taxaAm: number;
};

export type SimulacaoCondominioConfig = {
  /** Prazos oferecidos, cada um com a própria taxa. Ordenados. */
  prazos: PrazoTaxa[];
  /** Validade da simulação do parceiro, em dias (a do link é VALIDADE_LINK_DIAS). */
  validadeDias: number;
  /** Faixa de valor que se pode simular no link e no portal, em reais. */
  valorMinimo: number;
  valorMaximo: number;
};

// Os limites do link (validators/condominio-link.ts): o que se configura aqui
// precisa poder virar link.
export const PRAZO_MIN_MESES = 2;
export const PRAZO_MAX_MESES = 90;
export const MAX_PRAZOS = 12;

export const SIMULACAO_CONDOMINIO_DEFAULTS: SimulacaoCondominioConfig = {
  prazos: TAXAS_PADRAO_CONDOMINIO,
  validadeDias: 15,
  valorMinimo: 20_000,
  valorMaximo: 20_000_000,
};

const num = (v: unknown) => (typeof v === "number" ? v : Number(v));

/** Saneia um JSONB arbitrário pro shape válido (defaults onde inválido). */
export function saneSimulacaoCondominioConfig(raw: unknown): SimulacaoCondominioConfig {
  const c = (raw ?? {}) as Partial<Record<keyof SimulacaoCondominioConfig, unknown>>;
  const d = SIMULACAO_CONDOMINIO_DEFAULTS;

  const vistos = new Set<number>();
  const prazos: PrazoTaxa[] = [];
  for (const p of Array.isArray(c.prazos) ? c.prazos : []) {
    const meses = num((p as PrazoTaxa)?.meses);
    // Duas casas, como na tela e no PDF: a taxa cobrada é a taxa escrita.
    const taxaAm = Math.round(num((p as PrazoTaxa)?.taxaAm) * 100) / 100;
    if (!Number.isInteger(meses) || meses < PRAZO_MIN_MESES || meses > PRAZO_MAX_MESES) continue;
    if (!(taxaAm > 0) || taxaAm > TAXA_MAX_CONDOMINIO_AM) continue;
    if (vistos.has(meses)) continue;
    vistos.add(meses);
    prazos.push({ meses, taxaAm });
  }
  prazos.sort((a, b) => a.meses - b.meses);

  const validade = num(c.validadeDias);
  const min = num(c.valorMinimo);
  const max = num(c.valorMaximo);
  const minOk = Number.isFinite(min) && min >= 1_000 ? min : d.valorMinimo;
  const maxOk = Number.isFinite(max) && max > minOk ? max : Math.max(d.valorMaximo, minOk * 10);

  return {
    prazos: prazos.length > 0 ? prazos.slice(0, MAX_PRAZOS) : d.prazos,
    validadeDias:
      Number.isInteger(validade) && validade >= 1 && validade <= 180 ? validade : d.validadeDias,
    valorMinimo: minOk,
    valorMaximo: maxOk,
  };
}
