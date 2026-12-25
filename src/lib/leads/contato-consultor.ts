// O que conta como "o consultor falou com o cliente" (owner, 29/11/2026): a
// partir daí a Heloísa não atende mais. Vale igual para todos os perfis. Ter
// dono (roteamento automático ou troca à mão), ligação não atendida, anotação
// interna e trabalho de bastidor NÃO contam.
//
// Puro (sem banco). O espelho em SQL é `condicaoHumanoNoLead`
// (src/lib/whatsapp/handoff.ts) — mudou um, mude o outro.

export const TIPOS_CONTATO_DIRETO = [
  "whatsapp_enviado",
  "whatsapp_recebido",
  "email",
  "reuniao",
  "contato",
  "documento_recebido",
  // Mudança manual de status = o consultor está conduzindo o caso.
  "mudanca_status",
] as const;

/** Registro antigo do botão "Marcar último contato". */
export const ANOTACAO_ULTIMO_CONTATO = "Último contato registrado";
/** Evento da criação manual: quem cadastrou à mão trouxe o cliente. */
export const PREFIXO_CRIACAO_MANUAL = "Lead criado manualmente";

/** Para interações COM autor (as automáticas não têm). */
export function ehContatoDoConsultor(i: {
  tipo: string;
  conteudo?: string | null;
  metadata?: unknown;
}): boolean {
  const m = (i.metadata ?? {}) as { assumiu?: unknown; atendida?: unknown; atendeu?: unknown; contato?: unknown };
  const sim = (v: unknown) => String(v) === "true";
  if (sim(m.assumiu)) return true;
  if ((TIPOS_CONTATO_DIRETO as readonly string[]).includes(i.tipo)) return true;
  // Ligação conta, a menos que esteja dito que o cliente não atendeu.
  if (i.tipo === "ligacao") return String(m.atendida ?? m.atendeu ?? "true") !== "false";
  if (i.tipo === "anotacao") return sim(m.contato) || i.conteudo === ANOTACAO_ULTIMO_CONTATO;
  if (i.tipo === "evento_sistema") return !!i.conteudo?.startsWith(PREFIXO_CRIACAO_MANUAL);
  return false;
}
