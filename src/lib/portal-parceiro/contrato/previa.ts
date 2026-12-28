// Prévia do contrato no CRM (diálogo "Emitir contrato"): o mesmo texto que
// será gerado, montado pelos produtos e percentuais escolhidos. Puro.
import { mesclarContrato, type DadosParceiroContrato } from "./mescla";
import { modeloVigente } from "./modelo";

export { normalizarProdutos, type ProdutoContrato } from "./modelo";

export function mesclarContratoPrevia(dados: DadosParceiroContrato, produtos: string[]): string {
  return mesclarContrato(modeloVigente(produtos), dados, new Date());
}
