// Conectar um número do aplicativo WhatsApp Business ao CRM sem intermediário
// (owner, 28/12/2026: o Kommo foi cancelado). Usa o "cadastro incorporado" do
// Meta pelo app "Credios - Conexão", separado do app da Heloísa de propósito:
// nada aqui mexe no atendimento. Estes dois números são públicos (vão no
// navegador); não há segredo do app no CRM. Testes: tests/whatsapp-conexao.test.ts.

export const CONEXAO_APP_ID = "2498472387648463";
export const CONEXAO_CONFIG_ID = "1189073603517414";
export const CONEXAO_VERSAO_SDK = "v27.0";

export type AvisoDoMeta =
  | { tipo: "concluido"; contaId: string }
  | { tipo: "cancelado"; etapa: string | null }
  | { tipo: "erro"; mensagem: string | null; codigo: string | null };

const ID = /^[0-9]{5,30}$/;

export function ehIdDoMeta(v: unknown): v is string {
  return typeof v === "string" && ID.test(v);
}

function origemDoMeta(origem: string): boolean {
  try {
    const u = new URL(origem);
    return u.protocol === "https:" && (u.hostname === "facebook.com" || u.hostname.endsWith(".facebook.com"));
  } catch {
    return false;
  }
}

const texto = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : typeof v === "number" ? String(v) : null;

/**
 * Lê o aviso que a janela do Meta manda ao terminar, cancelar ou falhar. Null
 * para qualquer outra mensagem (o SDK manda várias) ou de outra origem.
 */
export function lerAvisoDoMeta(origem: string, bruto: unknown): AvisoDoMeta | null {
  if (!origemDoMeta(origem) || typeof bruto !== "string") return null;
  let msg: { type?: unknown; event?: unknown; data?: Record<string, unknown> | null };
  try {
    msg = JSON.parse(bruto);
  } catch {
    return null;
  }
  if (!msg || msg.type !== "WA_EMBEDDED_SIGNUP" || typeof msg.event !== "string") return null;
  const d = msg.data ?? {};

  if (msg.event.startsWith("FINISH")) {
    // v4 manda `waba_id`; v5, `messaging_account_ids`.
    const lista = Array.isArray(d.messaging_account_ids) ? d.messaging_account_ids : [];
    const contaId = [d.waba_id, ...lista].find(ehIdDoMeta);
    return contaId
      ? { tipo: "concluido", contaId }
      : { tipo: "erro", mensagem: "O Meta concluiu, mas não informou a conta conectada.", codigo: null };
  }
  // Falha dentro da janela às vezes chega como CANCEL com a mensagem de erro.
  if (msg.event === "ERROR" || texto(d.error_message)) {
    return { tipo: "erro", mensagem: texto(d.error_message), codigo: texto(d.error_code) ?? texto(d.error_id) };
  }
  if (msg.event === "CANCEL") return { tipo: "cancelado", etapa: texto(d.current_step) };
  return null;
}
