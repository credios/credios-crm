import "server-only";

import { nomeDeQuemAssina, prepararMensagem } from "@/lib/cadencia/render";
import { motivoParaSegurar } from "@/lib/leads/mensagem-pronta";

import type { LeadCompleto } from "./painel";

/** Tamanho máximo do texto que a tela manda de volta (o WhatsApp aceita 4096). */
export const TEXTO_MAX = 4000;

export type TextoFinal =
  | { ok: true; texto: string }
  | { ok: false; status: 409 | 404; corpo: { error: string; code?: string; itens?: string[]; texto?: string } };

/**
 * O texto que vai sair: o que a pessoa ajustou ou o do modelo, com os links do
 * cliente. Falta completar alguma coisa e ela ainda não confirmou → 409 com a
 * lista, sem registrar nada. Variável crua não sai nem com confirmação.
 */
export async function textoFinal(
  lead: LeadCompleto,
  usuario: { id: string; nome: string },
  pedido: { templateId: string; texto?: string | null; confirmar?: boolean },
): Promise<TextoFinal> {
  const texto =
    pedido.texto?.trim() ||
    (await prepararMensagem(lead, pedido.templateId, await nomeDeQuemAssina(lead.consultorId, usuario)));
  if (!texto) {
    return { ok: false, status: 404, corpo: { error: "Esta mensagem não existe mais. Atualize a página." } };
  }
  const segurar = motivoParaSegurar(texto, !!pedido.confirmar);
  return segurar
    ? {
        ok: false,
        status: 409,
        corpo: { error: segurar.mensagem, code: segurar.tipo, itens: segurar.itens, texto },
      }
    : { ok: true, texto };
}
