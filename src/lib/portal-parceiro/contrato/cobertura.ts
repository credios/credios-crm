// Regras puras de cobertura por produto (plano de 04/12/2026, 4.4) — sem
// banco, testadas em tests/contrato-parceiro.test.ts.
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

type ContratoComissao = {
  versaoModelo: number;
  produtos: string[] | null;
  comissoesBps: unknown;
  assinadoEm: Date | null;
};

/**
 * Percentual de um produto vigente numa data (cláusula 2.7): o contrato
 * assinado mais recente até `em` que cobre o produto; se a indicação é
 * anterior a todos, o primeiro que cobre. `contratos` em ordem de assinatura.
 */
export function escolherComissaoPorData(
  contratos: readonly ContratoComissao[],
  produto: ProdutoContrato,
  em: Date,
): number | null {
  const cobrem = contratos.filter((c) => coberturaDoContrato(c).includes(produto));
  if (cobrem.length === 0) return null;
  const ate = cobrem.filter((c) => c.assinadoEm && c.assinadoEm <= em);
  const escolhido = ate.length > 0 ? ate[ate.length - 1]! : cobrem[0]!;
  const bps = (escolhido.comissoesBps as Record<string, number> | null)?.[produto];
  return typeof bps === "number" ? bps : null;
}
