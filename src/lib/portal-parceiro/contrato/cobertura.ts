// Regras puras de cobertura por produto (plano de 04/12/2026, 4.4) — sem
// banco, testadas em tests/contrato-por-produto.test.ts.
import { lerRegra, lerRegras, type RegraComissao } from "@/lib/parceiros/comissao-regras";

import { coberturaDoContrato, normalizarProdutos, type ProdutoContrato } from "./modelo";

/**
 * Liberado = habilitado no cadastro E coberto por contrato assinado.
 * Faltando = habilitado, mas sem contrato que cubra (pede nova assinatura).
 */
export function produtosLiberados(
  habilitados: readonly string[],
  cobertos: readonly string[],
): { liberados: ProdutoContrato[]; faltando: ProdutoContrato[] } {
  const hab = normalizarProdutos(habilitados);
  return {
    liberados: hab.filter((p) => cobertos.includes(p)),
    faltando: hab.filter((p) => !cobertos.includes(p)),
  };
}

export type ContratoComissao = {
  versaoModelo: number;
  produtos: string[] | null;
  comissoesBps: unknown;
  /** 0068 (v7+). null = contrato antigo: vale `comissoesBps`. */
  comissoesRegras: unknown;
  assinadoEm: Date | null;
};

export type ComissaoContratada =
  | { situacao: "contrato"; regra: RegraComissao }
  | { situacao: "sem_contrato" }
  /** Há contrato, mas o percentual não se lê: avisar e NÃO calcular. */
  | { situacao: "ilegivel" };

/** Regra gravada no contrato para um produto. null = nada que se leia. */
function regraGravada(c: ContratoComissao, produto: ProdutoContrato): RegraComissao | null {
  // Tem regra gravada: ela manda. Se vier estragada, não se tenta adivinhar
  // pelo campo antigo, que na v7 só traz os percentuais fixos.
  if (c.comissoesRegras != null) return lerRegras(c.comissoesRegras)?.[produto] ?? null;
  const bps = (c.comissoesBps as Record<string, unknown> | null)?.[produto];
  return lerRegra({ tipo: "fixa", bps });
}

/** v6+ sem os produtos gravados: não dá para saber o que o contrato cobre. */
const semCobertura = (c: ContratoComissao) => c.versaoModelo >= 6 && !c.produtos?.length;

/**
 * Regra de comissão de um produto vigente numa data (cláusula 2 do contrato:
 * "valem os percentuais do contrato em vigor na data da indicação"): o
 * contrato assinado mais recente até `em` que cobre o produto; se a indicação
 * é anterior a todos, o primeiro que cobre. `contratos` em ordem de assinatura.
 */
export function escolherComissaoPorData(
  contratos: readonly ContratoComissao[],
  produto: ProdutoContrato,
  em: Date,
): ComissaoContratada {
  const cobrem = contratos.filter(
    (c) => semCobertura(c) || coberturaDoContrato(c).includes(produto),
  );
  if (cobrem.length === 0) return { situacao: "sem_contrato" };
  const ate = cobrem.filter((c) => c.assinadoEm && c.assinadoEm <= em);
  const escolhido = ate.length > 0 ? ate[ate.length - 1]! : cobrem[0]!;
  const regra = semCobertura(escolhido) ? null : regraGravada(escolhido, produto);
  return regra ? { situacao: "contrato", regra } : { situacao: "ilegivel" };
}
