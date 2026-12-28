// ═══════════════════════════════════════════════════════════
// Simulação do condomínio pelo link (/condominio/[token]) — motor puro.
// A página do cliente, o PDF e o formulário da equipe usam esta mesma conta.
//
// Por prazo: Tabela Price sobre o valor, com a taxa que a equipe definiu para
// aquele prazo. Sem IOF: o contrato é de antecipação de receita condominial
// (owner, 28/12/2026). Sem imposto nem tarifa, o CET é a própria taxa.
//
// Carência = dias entre a liberação e a 1ª parcela. 30 dias é a Price comum;
// 60 e 90 dias somam ao saldo os juros de 1 e 2 meses. O número de parcelas é
// sempre igual ao prazo: quem começa depois termina depois.
//
// A parcela é arredondada para centavos antes de tudo: o total mostrado é
// exatamente parcela × número de parcelas.
// ═══════════════════════════════════════════════════════════

import { anualiza } from "@/lib/simulador/condominio";
import type { PrazoTaxa } from "@/lib/simulador/condominio-config";
import { calculatePricePMT } from "@/lib/simulador/financial";
import { somaDiasYmd } from "@/lib/simulador/fundo";

export const PRAZOS_CONDOMINIO = [6, 12, 18, 24, 36, 48, 60] as const;

/** Com que o formulário abre: de 2,80% a 2,35% a.m., caindo por igual a cada prazo. */
export const TAXAS_PADRAO_CONDOMINIO: PrazoTaxa[] = [
  { meses: 6, taxaAm: 2.8 },
  { meses: 12, taxaAm: 2.73 },
  { meses: 18, taxaAm: 2.65 },
  { meses: 24, taxaAm: 2.58 },
  { meses: 36, taxaAm: 2.5 },
  { meses: 48, taxaAm: 2.43 },
  { meses: 60, taxaAm: 2.35 },
];

export const TAXA_MAX_CONDOMINIO_AM = 10;

/** Dias da liberação do crédito até a 1ª parcela. */
export const CARENCIAS = [30, 60, 90] as const;
export type Carencia = (typeof CARENCIAS)[number];

export const VALIDADE_LINK_DIAS = 60;

/** O que a equipe define ao gerar o link; congelado até ela mudar. */
export type CondicoesCondominio = { prazos: PrazoTaxa[] };

/** Com que o formulário da equipe abre. */
export const CONDICOES_PADRAO_CONDOMINIO: CondicoesCondominio = { prazos: TAXAS_PADRAO_CONDOMINIO };

export type LimitesValor = { minimo: number; maximo: number };

/** O que o condomínio escolhe na página. Valor em reais. */
export type EscolhaCondominio = {
  valor: number;
  carencia: Carencia;
  meses: number;
  unidades: number | null;
};

export type LinhaCondominio = {
  meses: number;
  taxaAm: number;
  taxaAa: number;
  /** Em centavos exatos: total = parcela × meses. */
  parcela: number;
  total: number;
  /** O que se paga além do valor recebido. */
  juros: number;
  porUnidade: number | null;
};

const centavos = (v: number) => Math.round(v * 100) / 100;

export function simularPrazo(
  { valor, carencia, unidades }: Pick<EscolhaCondominio, "valor" | "carencia" | "unidades">,
  { meses, taxaAm }: PrazoTaxa,
): LinhaCondominio {
  const saldo = valor * Math.pow(1 + taxaAm / 100, carencia / 30 - 1);
  const parcela = centavos(calculatePricePMT(saldo, taxaAm, meses));
  const total = centavos(parcela * meses);
  return {
    meses,
    taxaAm,
    taxaAa: anualiza(taxaAm),
    parcela,
    total,
    juros: centavos(total - valor),
    porUnidade: unidades ? parcela / unidades : null,
  };
}

/** Uma linha por prazo, na ordem das condições (do menor para o maior prazo). */
export function simularCondominio(
  escolha: Pick<EscolhaCondominio, "valor" | "carencia" | "unidades">,
  condicoes: CondicoesCondominio,
): LinhaCondominio[] {
  return condicoes.prazos.map((p) => simularPrazo(escolha, p));
}

/** A linha do prazo escolhido. */
export function linhaEscolhida(escolha: EscolhaCondominio, condicoes: CondicoesCondominio): LinhaCondominio {
  const prazo = condicoes.prazos.find((p) => p.meses === escolha.meses) ?? condicoes.prazos[0]!;
  return simularPrazo(escolha, prazo);
}

/** O que a carência escolhida muda na parcela e no total, comparada a começar em 30 dias. */
export function efeitoDaCarencia(
  escolha: EscolhaCondominio,
  condicoes: CondicoesCondominio,
): { de: number; para: number; aumento: number } {
  const semEspera = linhaEscolhida({ ...escolha, carencia: 30 }, condicoes);
  const comEspera = linhaEscolhida(escolha, condicoes);
  return { de: semEspera.parcela, para: comEspera.parcela, aumento: centavos(comEspera.total - semEspera.total) };
}

// ───────────────────────── escolha na URL ─────────────────────────
// O link com a simulação escolhida abre igual para o conselho.

const inteiro = (v: unknown): number | null => {
  const n = Number(typeof v === "string" ? v.replace(/\D/g, "") : v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** Valor com que a página abre: o do lead, dentro dos limites; sem ele, R$ 300 mil. */
export function valorDePartida(centavos: number | null, { minimo, maximo }: LimitesValor): number {
  return Math.min(Math.max(centavos ? Math.trunc(centavos / 100) : 300_000, minimo), maximo);
}

export const MAX_UNIDADES = 10_000;

/** Prazo que abre escolhido: o que o síndico pediu, se existir; senão, o do meio da lista. */
export function prazoInicial(condicoes: CondicoesCondominio, desejado?: number | null): number {
  const prazos = condicoes.prazos.map((p) => p.meses);
  if (desejado && prazos.includes(desejado)) return desejado;
  return prazos[Math.floor((prazos.length - 1) / 2)]!;
}

/** Parâmetros soltos (URL) → escolha válida; o que não serve vira o padrão. */
export function lerEscolha(
  q: Partial<Record<"v" | "c" | "p" | "u", string | undefined>>,
  padrao: EscolhaCondominio,
  condicoes: CondicoesCondominio,
  limites: LimitesValor,
): EscolhaCondominio {
  const v = inteiro(q.v);
  const c = inteiro(q.c);
  const p = inteiro(q.p);
  const u = inteiro(q.u);
  return {
    valor: v && v >= limites.minimo && v <= limites.maximo ? v : padrao.valor,
    carencia: CARENCIAS.find((x) => x === c) ?? padrao.carencia,
    meses: condicoes.prazos.some((x) => x.meses === p) ? p! : padrao.meses,
    unidades: u && u <= MAX_UNIDADES ? u : padrao.unidades,
  };
}

export function escolhaNaUrl(e: EscolhaCondominio): string {
  const q = new URLSearchParams({ v: String(e.valor), c: String(e.carencia), p: String(e.meses) });
  if (e.unidades) q.set("u", String(e.unidades));
  return q.toString();
}

export const validadeDoLink = (geradaEm: string): string => somaDiasYmd(geradaEm, VALIDADE_LINK_DIAS);
