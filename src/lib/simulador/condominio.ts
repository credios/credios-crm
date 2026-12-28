// ═══════════════════════════════════════════════════════════
// Simulação de CRÉDITO PARA CONDOMÍNIO — motor de cálculo puro.
//
// Gerada pelo parceiro no portal (PDF com o nome dele). Taxa por prazo vem
// da config do admin (/configuracoes/simulacao-condominio); o parceiro só
// informa condomínio, CNPJ, valor e, opcionalmente, unidades.
//
// Por prazo: Tabela Price sobre o crédito. Sem IOF (o contrato é de
// antecipação de receita condominial; owner, 28/12/2026) nem tarifa: o CET é a
// própria taxa, como no link do síndico.
// ═══════════════════════════════════════════════════════════

import type { SimulacaoCondominioConfig } from "./condominio-config";
import { calculatePricePMT } from "./financial";

export type SimulacaoCondominioInput = {
  condominioNome: string;
  /** Só dígitos/letras (CNPJ alfanumérico aceito). */
  cnpj: string;
  /** Reais. */
  valorCredito: number;
  numUnidades?: number | null;
  finalidade?: string | null;
  parceiro: {
    nome: string;
    /** Quem gerou (usuário do portal), quando diferente do parceiro. */
    responsavel?: string | null;
    email?: string | null;
    telefone?: string | null;
  };
};

export type LinhaPrazoCondominio = {
  meses: number;
  taxaAm: number;
  taxaAa: number;
  parcela: number;
  totalPago: number;
  cetAm: number;
  cetAa: number;
  /** Parcela ÷ unidades (null sem nº de unidades). */
  porUnidade: number | null;
};

export type SimulacaoCondominioResult = SimulacaoCondominioInput & {
  codigo: string;
  geradaEm: string; // ISO date
  validaAte: string; // ISO date
  linhas: LinhaPrazoCondominio[];
  taxaMinAm: number;
  taxaMaxAm: number;
  prazoMin: number;
  prazoMax: number;
  /** Menor parcela da tabela (prazo mais longo, em geral). */
  menorParcela: LinhaPrazoCondominio;
};

export const CODIGO_SIMULACAO_CONDOMINIO_REGEX = /^CD-\d{4}-\d{6}$/;

export function gerarCodigoSimulacaoCondominio(
  agora: Date = new Date(),
  rand: () => number = Math.random,
): string {
  const seq = Math.floor(rand() * 1_000_000)
    .toString()
    .padStart(6, "0");
  // Ano de Brasília: no servidor (UTC), 31/12 depois das 21h já seria o ano seguinte.
  const ano = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(agora);
  return `CD-${ano}-${seq}`;
}

export function anualiza(taxaAmPct: number): number {
  return (Math.pow(1 + taxaAmPct / 100, 12) - 1) * 100;
}

const toIsoDate = (d: Date) => d.toISOString().split("T")[0]!;

export function buildSimulacaoCondominio(
  input: SimulacaoCondominioInput,
  config: Pick<SimulacaoCondominioConfig, "prazos" | "validadeDias">,
  opts: { codigo: string; geradaEm?: Date },
): SimulacaoCondominioResult {
  const gerada = opts.geradaEm ?? new Date();
  const validade = new Date(gerada);
  validade.setDate(validade.getDate() + config.validadeDias);

  const P = input.valorCredito;
  const unidades = input.numUnidades && input.numUnidades > 0 ? input.numUnidades : null;

  const linhas: LinhaPrazoCondominio[] = config.prazos.map(({ meses, taxaAm }) => {
    const parcela = calculatePricePMT(P, taxaAm, meses);
    return {
      meses,
      taxaAm,
      taxaAa: anualiza(taxaAm),
      parcela,
      totalPago: parcela * meses,
      cetAm: taxaAm,
      cetAa: anualiza(taxaAm),
      porUnidade: unidades ? parcela / unidades : null,
    };
  });

  const taxas = linhas.map((l) => l.taxaAm);
  const menorParcela = linhas.reduce((a, b) => (b.parcela < a.parcela ? b : a), linhas[0]!);

  return {
    ...input,
    numUnidades: unidades,
    codigo: opts.codigo,
    geradaEm: toIsoDate(gerada),
    validaAte: toIsoDate(validade),
    linhas,
    taxaMinAm: Math.min(...taxas),
    taxaMaxAm: Math.max(...taxas),
    prazoMin: linhas[0]!.meses,
    prazoMax: linhas[linhas.length - 1]!.meses,
    menorParcela,
  };
}
