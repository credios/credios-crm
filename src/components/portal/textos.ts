/** WhatsApp da Credios, onde a Heloísa atende. */
export const NUMERO_HELOISA = "554720171026";

/** WhatsApp da Credios (número da Heloísa), com a mensagem já escrita. */
export const LINK_WHATSAPP_CREDIOS = `https://wa.me/${NUMERO_HELOISA}?text=${encodeURIComponent(
  "Olá! Preciso de um link novo para enviar os meus documentos.",
)}`;

export function linkWhatsApp(numero: string, texto: string): string {
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

/** 5547933852630 → (47) 93385-2630 */
export function numeroLegivel(numero: string): string {
  const d = numero.replace(/\D/g, "").replace(/^55/, "");
  // Hífen e espaço que não quebram a linha no meio do número.
  return `(${d.slice(0, 2)})\u00a0${d.slice(2, -4)}\u2011${d.slice(-4)}`;
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
