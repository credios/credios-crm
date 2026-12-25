// Modelo da conversa e da leitura de documentos do WhatsApp/portal (owner,
// 24/12/2026: Sonnet 5.6). `HELOISA_MODEL` volta para outro modelo sem mexer no
// código. A pré-análise de crédito tem modelo próprio (src/lib/pre-analise/).
export const MODELO_HELOISA = process.env.HELOISA_MODEL?.trim() || "claude-sonnet-5-6";

/**
 * A resposta não seguiu o formato pedido (HTTP 200): o texto deve ser
 * descartado; repetir costuma resolver. O SDK instalado ainda não tipa o valor.
 */
export function formatoFalhou(stopReason: string | null): boolean {
  return stopReason === "schema_enforcement_failed";
}
