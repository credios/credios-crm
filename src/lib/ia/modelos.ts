// Modelo da conversa e da leitura de documentos do WhatsApp/portal (owner,
// 27/12/2026: Opus 5.6). `HELOISA_MODEL` volta para outro modelo sem mexer no
// código. A pré-análise de crédito tem modelo próprio (src/lib/pre-analise/).
export const MODELO_HELOISA = process.env.HELOISA_MODEL?.trim() || "claude-opus-5-6";

/** Assume quando o principal falha: o cliente não pode ficar sem resposta. */
export const MODELO_RESERVA = "claude-sonnet-5-6";

type OpcoesPedido = { maxRetries?: number; timeout?: number };

/**
 * Faz o pedido no modelo da Heloísa e, se ele falhar (fora do ar, lento demais,
 * recusado), repete na reserva. No principal são só duas tentativas, para a
 * espera do cliente não dobrar; na reserva valem as do cliente da API.
 */
export async function comReserva<T>(
  pedir: (modelo: string, opcoes?: OpcoesPedido) => Promise<T>,
): Promise<T> {
  if (MODELO_HELOISA === MODELO_RESERVA) return pedir(MODELO_RESERVA);
  try {
    return await pedir(MODELO_HELOISA, { maxRetries: 1, timeout: 60_000 });
  } catch (e) {
    console.error(`[ia] ${MODELO_HELOISA} falhou — seguindo com ${MODELO_RESERVA}:`, e);
    return pedir(MODELO_RESERVA);
  }
}

/**
 * A resposta não seguiu o formato pedido (HTTP 200): o texto deve ser
 * descartado; repetir costuma resolver. O SDK instalado ainda não tipa o valor.
 */
export function formatoFalhou(stopReason: string | null): boolean {
  return stopReason === "schema_enforcement_failed";
}
