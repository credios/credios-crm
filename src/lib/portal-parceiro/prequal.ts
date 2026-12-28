import {
  FUNIL_MIN_CREDITO_CENTAVOS,
  FUNIL_MIN_IMOVEL_CENTAVOS,
  FUNIL_MIN_RENDA_COM_CONJUGE_CENTAVOS,
  FUNIL_MIN_RENDA_TITULAR_CENTAVOS,
  rendaQualificaCentavos,
  saldoForaDaPolitica,
} from "@/lib/politica-credito";
import { LTV_MAX } from "@/lib/simulador/validator";

// Pré-qualificação de CGI na simulação e no cadastro de cliente do parceiro. Os
// pisos vêm da política central (src/lib/politica-credito.ts); a tabela de LTV
// por tipo de imóvel é a do simulador do site (espelho de qualificacao.ts em
// credios-website-v2: mudou lá, mude aqui). Parceiro e site aceitam pelo mesmo
// critério.

export const TIPOS_IMOVEL_PARCEIRO: { label: string; ltv: number; foraDaPolitica?: boolean }[] = [
  { label: "Apartamento", ltv: 0.6 },
  { label: "Casa de condomínio", ltv: 0.6 },
  { label: "Casa de rua", ltv: 0.5 },
  { label: "Sala comercial", ltv: 0.5 },
  { label: "Loja", ltv: 0.5 },
  { label: "Galpão", ltv: 0.5 },
  { label: "Terreno", ltv: 0.4 },
  { label: "Imóvel rural", ltv: 0, foraDaPolitica: true },
  { label: "Outro", ltv: 0.4 },
];

export const MAX_IMOVEL_CENTAVOS = 2_000_000_000; // R$ 20 milhões

export const IMOVEL_RURAL = "Ainda não trabalhamos com imóvel rural.";

function brl(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

/**
 * Quanto o imóvel permite, em centavos (reais inteiros): o menor entre o limite
 * do tipo de imóvel e o da simulação do CRM. Null = tipo desconhecido ou fora
 * da política.
 */
export function creditoMaximo(
  tipoImovel: string,
  valorImovelCentavos: number,
): { percentual: number; centavos: number } | null {
  const tipo = TIPOS_IMOVEL_PARCEIRO.find((t) => t.label === tipoImovel);
  if (!tipo || tipo.foraDaPolitica) return null;
  const ltv = Math.min(tipo.ltv, LTV_MAX);
  // Arredonda os centavos antes de cortar: 0,6 em ponto flutuante perderia R$ 1.
  const centavos = Math.floor(Math.round(valorImovelCentavos * ltv) / 100) * 100;
  return { percentual: Math.round(ltv * 100), centavos };
}

export type OperacaoCgi = {
  tipoImovel: string;
  valorImovelCentavos: number;
  valorCreditoCentavos: number;
};

/** Imóvel e crédito dentro da política? A simulação e o cadastro usam a mesma regra. */
export function errosDaOperacao(d: OperacaoCgi): Partial<Record<"tipoImovel" | "valorImovel" | "valorCredito", string>> {
  const maximo = creditoMaximo(d.tipoImovel, d.valorImovelCentavos);
  if (!maximo) {
    const rural = TIPOS_IMOVEL_PARCEIRO.some((t) => t.label === d.tipoImovel);
    return { tipoImovel: rural ? IMOVEL_RURAL : "Selecione o tipo do imóvel." };
  }

  const erros: ReturnType<typeof errosDaOperacao> = {};
  if (d.valorImovelCentavos < FUNIL_MIN_IMOVEL_CENTAVOS) {
    erros.valorImovel = `O imóvel precisa valer no mínimo ${brl(FUNIL_MIN_IMOVEL_CENTAVOS)}.`;
  } else if (d.valorImovelCentavos > MAX_IMOVEL_CENTAVOS) {
    erros.valorImovel = `Imóvel acima de ${brl(MAX_IMOVEL_CENTAVOS)} pede análise caso a caso. Escreva para parceiros@credios.com.br.`;
  }

  if (d.valorCreditoCentavos < FUNIL_MIN_CREDITO_CENTAVOS) {
    erros.valorCredito = `O crédito mínimo é de ${brl(FUNIL_MIN_CREDITO_CENTAVOS)}.`;
  } else if (d.valorCreditoCentavos > maximo.centavos && !erros.valorImovel) {
    erros.valorCredito = `Para este tipo de imóvel, o crédito vai até ${maximo.percentual}% do valor. O máximo aqui é ${brl(maximo.centavos)}.`;
  }
  return erros;
}

export type CgiPrequalInput = OperacaoCgi & {
  rendaTitularCentavos: number;
  rendaConjugeCentavos: number;
  saldoDevedorCentavos: number;
};

/** Erros por campo ({} = passou). Devolve TODOS de uma vez, não um por envio. */
export function prequalCgi(d: CgiPrequalInput): Record<string, string> {
  const erros: Record<string, string> = errosDaOperacao(d);
  if (erros.tipoImovel) return erros;

  if (!rendaQualificaCentavos(d.rendaTitularCentavos, d.rendaConjugeCentavos)) {
    erros.rendaTitular = `Renda abaixo do mínimo: ${brl(FUNIL_MIN_RENDA_TITULAR_CENTAVOS)} do titular, ou ${brl(FUNIL_MIN_RENDA_COM_CONJUGE_CENTAVOS)} somando com o cônjuge.`;
  }

  if (d.saldoDevedorCentavos > 0) {
    const sobra = creditoMaximo(d.tipoImovel, d.valorImovelCentavos)!.centavos - d.saldoDevedorCentavos;
    if (saldoForaDaPolitica(d.saldoDevedorCentavos, d.valorImovelCentavos)) {
      erros.saldoDevedor = "O saldo devedor precisa ser menor que 50% do valor do imóvel.";
    } else if (sobra < FUNIL_MIN_CREDITO_CENTAVOS) {
      erros.saldoDevedor = `Depois de quitar o financiamento, sobrariam só ${brl(Math.max(0, sobra))} para o cliente. O mínimo é ${brl(FUNIL_MIN_CREDITO_CENTAVOS)}.`;
    }
  }
  return erros;
}
