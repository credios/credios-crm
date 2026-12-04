// Prévia do contrato no CRM (diálogo "Emitir contrato"): o mesmo texto que
// será gerado, montado pelos produtos e percentuais escolhidos. Puro.
import { mesclarContrato, type DadosParceiroContrato } from "./mescla";
import { montarModeloV6 } from "./modelo";

export {
  COMISSAO_CGI_PADRAO_BPS,
  COMISSAO_CONDOMINIO_BPS,
  normalizarProdutos,
  type ProdutoContrato,
} from "./modelo";

export function mesclarContratoPrevia(dados: DadosParceiroContrato, produtos: string[]): string {
  return mesclarContrato(montarModeloV6(produtos), dados, new Date());
}
