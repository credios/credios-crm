/**
 * Mensagens de erro da interface (auditoria de UX, 6.5): uma forma só —
 * "Não foi possível <ação>. <o que fazer>." — em vez de "Falha (500)",
 * "Erro ao…" e "Não deu certo".
 */

/** Códigos curtos em inglês que as rotas de API ainda devolvem. */
const CODIGOS_DA_API: Record<string, string> = {
  unauthorized: "Sua sessão expirou. Entre de novo.",
  forbidden: "Você não tem permissão para fazer isso.",
  "invalid JSON": "Os dados enviados não foram entendidos. Atualize a página e tente de novo.",
  "invalid query": "A solicitação não foi entendida. Atualize a página e tente de novo.",
  "not found": "Não encontramos este item. Atualize a página.",
  "validation failed": "Confira os dados informados e tente de novo.",
};

export function naoFoiPossivel(acao: string, orientacao = "Tente de novo."): string {
  return `Não foi possível ${acao}. ${orientacao}`;
}

/**
 * Texto de erro para o usuário a partir do corpo de resposta de uma rota. A
 * mensagem da API vale quando existe (já está em português, na maioria); sem
 * ela, vira "Não foi possível <ação>. Tente de novo.".
 */
export function mensagemDeErro(
  corpo: unknown,
  acao: string,
  orientacao = "Tente de novo.",
): string {
  const erro =
    corpo && typeof corpo === "object" ? (corpo as { error?: unknown }).error : undefined;
  if (typeof erro === "string" && erro.trim()) {
    return CODIGOS_DA_API[erro.trim()] ?? erro.trim();
  }
  return naoFoiPossivel(acao, orientacao);
}
