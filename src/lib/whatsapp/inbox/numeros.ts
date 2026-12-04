// Números da Credios na caixa de entrada do WhatsApp.
//
// "principal" = o número da Heloísa (WHATSAPP_PHONE_NUMBER_ID): conversa com
// a Heloísa, resposta pelo CRM. Os demais são números de consultores que o
// admin só ACOMPANHA (somente leitura): o consultor responde pelo celular e o
// Meta manda ao CRM uma cópia do que chega e do que ele envia (coexistência,
// webhook `smb_message_echoes`). Configuração na Vercel:
//   WHATSAPP_NUMEROS_MONITORADOS="<phone_number_id>:<Nome>,<phone_number_id>:<Nome>"
// (owner, 04/12/2026: o do Rodrigo, para desligar o Kommo).

export const NUMERO_PRINCIPAL = "principal";

export type NumeroInbox = {
  /** "principal" ou o phone_number_id do Meta. */
  id: string;
  rotulo: string;
  somenteLeitura: boolean;
};

/** Lê a lista da variável de ambiente (ignora entradas malformadas). */
export function lerNumerosMonitorados(valor: string | undefined | null): NumeroInbox[] {
  const vistos = new Set<string>();
  const saida: NumeroInbox[] = [];
  for (const parte of (valor ?? "").split(",")) {
    const i = parte.indexOf(":");
    const id = (i >= 0 ? parte.slice(0, i) : parte).trim();
    const rotulo = (i >= 0 ? parte.slice(i + 1) : "").trim();
    if (!/^[0-9]{5,30}$/.test(id) || vistos.has(id)) continue;
    vistos.add(id);
    saida.push({ id, rotulo: rotulo.slice(0, 40) || `Número ${id.slice(-4)}`, somenteLeitura: true });
  }
  return saida;
}

export function numerosMonitorados(): NumeroInbox[] {
  const principal = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  // O número da Heloísa nunca entra como "monitorado" (seria tratado duas vezes).
  return lerNumerosMonitorados(process.env.WHATSAPP_NUMEROS_MONITORADOS).filter((n) => n.id !== principal);
}

/** Todos os números da tela: o da Heloísa primeiro. */
export function numerosDaCaixa(): NumeroInbox[] {
  return [{ id: NUMERO_PRINCIPAL, rotulo: "Credios", somenteLeitura: false }, ...numerosMonitorados()];
}

/** Número válido para a tela (o da Heloísa se vier vazio ou desconhecido). */
export function numeroDaCaixa(id: string | null | undefined): NumeroInbox {
  const todos = numerosDaCaixa();
  return todos.find((n) => n.id === id) ?? todos[0]!;
}

/** Como o webhook trata um evento, pelo número que o recebeu. */
export function papelDoNumero(
  phoneNumberId: string | null | undefined,
): { tipo: "principal" } | { tipo: "monitorado"; numero: NumeroInbox } | { tipo: "desconhecido" } {
  const principal = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  // Sem o dado (payload antigo) ou sem configuração: comportamento de sempre.
  if (!phoneNumberId || !principal || phoneNumberId === principal) return { tipo: "principal" };
  const numero = numerosMonitorados().find((n) => n.id === phoneNumberId);
  return numero ? { tipo: "monitorado", numero } : { tipo: "desconhecido" };
}
