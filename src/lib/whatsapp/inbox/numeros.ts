// Números da Credios na caixa de entrada do WhatsApp.
//
// "principal" = o número da Heloísa (WHATSAPP_PHONE_NUMBER_ID): conversa com
// a Heloísa, resposta pelo CRM. Os demais são números de consultores que o
// admin ACOMPANHA: o consultor responde pelo celular e o Meta manda ao CRM uma
// cópia do que chega e do que ele envia (coexistência, webhook
// `smb_message_echoes`). Pelo CRM, só o próprio dono responde por eles (owner,
// 28/12/2026); para os outros é somente leitura. Configuração na Vercel:
//   WHATSAPP_NUMEROS_MONITORADOS="<phone_number_id>:<Nome>[:<e-mail>],..."
// (hoje, Rodrigo e Gabriel; ligados ao Meta pelo Kommo). O e-mail (opcional)
// diz qual usuário do CRM é o dono do número; sem ele, o registro na ficha vai
// para o usuário ativo cujo primeiro nome é o <Nome> — se houver um só (ver
// usuarioDoNumero) — e ninguém responde por esse número pelo CRM.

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
    const [bruto = "", nome = ""] = parte.split(":");
    const id = bruto.trim();
    const rotulo = nome.trim();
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

/**
 * Todos os números da tela: o da Heloísa primeiro. Com o e-mail de quem está
 * usando, o número dele deixa de ser só leitura.
 */
export function numerosDaCaixa(emailDoUsuario?: string | null): NumeroInbox[] {
  const email = emailDoUsuario?.trim().toLowerCase() || null;
  return [
    { id: NUMERO_PRINCIPAL, rotulo: "Credios", somenteLeitura: false },
    ...numerosMonitorados().map((n) => ({
      ...n,
      somenteLeitura: !email || emailDoNumero(process.env.WHATSAPP_NUMEROS_MONITORADOS, n.id) !== email,
    })),
  ];
}

/** Número válido para a tela (o da Heloísa se vier vazio ou desconhecido). */
export function numeroDaCaixa(id: string | null | undefined, emailDoUsuario?: string | null): NumeroInbox {
  const todos = numerosDaCaixa(emailDoUsuario);
  return todos.find((n) => n.id === id) ?? todos[0]!;
}

/**
 * Por qual número esta pessoa pode ENVIAR: o da Heloísa ou o dela. Diferente de
 * `numeroDaCaixa`, um número desconhecido ou de outra pessoa nunca vira o da
 * Heloísa: a mensagem sairia do lugar errado.
 */
export function numeroParaEnviar(id: string | null | undefined, emailDoUsuario: string): NumeroInbox | null {
  const numero = numerosDaCaixa(emailDoUsuario).find((n) => n.id === (id || NUMERO_PRINCIPAL));
  return numero && !numero.somenteLeitura ? numero : null;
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

/** E-mail do dono do número acompanhado (3º campo da configuração), se houver. */
export function emailDoNumero(valor: string | undefined | null, id: string): string | null {
  for (const parte of (valor ?? "").split(",")) {
    const [bruto = "", , email = ""] = parte.split(":");
    if (bruto.trim() !== id) continue;
    const e = email.trim().toLowerCase();
    return /^[^@\s]+@[^@\s]+$/.test(e) ? e : null;
  }
  return null;
}

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/**
 * Usuário dono do número acompanhado: pelo e-mail configurado ou, sem ele,
 * o único usuário ativo cujo primeiro nome é o rótulo do número. Ambíguo ou
 * ninguém → null (o envio fica só na caixa de entrada, sem ir para a ficha).
 */
export function usuarioDoNumero<T extends { id: string; nome: string; email: string; ativo: boolean }>(
  numero: { rotulo: string },
  email: string | null,
  usuarios: T[],
): T | null {
  const ativos = usuarios.filter((u) => u.ativo);
  if (email) return ativos.find((u) => u.email.toLowerCase() === email) ?? null;
  const alvo = semAcento(numero.rotulo);
  if (!alvo) return null;
  const achados = ativos.filter((u) => semAcento(u.nome.split(/\s+/)[0] ?? "") === alvo);
  return achados.length === 1 ? achados[0]! : null;
}

/** Os números acompanhados deste usuário (mesma régua de `usuarioDoNumero`). */
export function numerosDoUsuario<T extends { id: string; nome: string; email: string; ativo: boolean }>(
  usuarioId: string,
  usuarios: T[],
): string[] {
  const valor = process.env.WHATSAPP_NUMEROS_MONITORADOS;
  return numerosMonitorados()
    .filter((n) => usuarioDoNumero(n, emailDoNumero(valor, n.id), usuarios)?.id === usuarioId)
    .map((n) => n.id);
}
