// Nome dos produtos dentro de uma frase ("…passou a incluir crédito para
// condomínio"). Puro, usado no portal e nos e-mails.

const NA_FRASE: Record<string, string> = {
  CGI: "crédito com garantia de imóvel",
  CONDOMINIO: "crédito para condomínio",
  FINANCIAMENTO: "financiamento imobiliário",
};

export function produtoNaFrase(p: string): string {
  return NA_FRASE[p] ?? p;
}

/** ["CGI","CONDOMINIO"] → "crédito com garantia de imóvel e crédito para condomínio" */
export function listaDeProdutos(produtos: readonly string[]): string {
  const nomes = produtos.map(produtoNaFrase);
  if (nomes.length <= 1) return nomes[0] ?? "";
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}
