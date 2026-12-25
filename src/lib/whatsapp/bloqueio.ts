import { and, desc, eq, sql } from "drizzle-orm";

import { contatosBloqueados, interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { ehTabelaAusente } from "@/lib/promessas/registrar";

// "Pare": o telefone não recebe mais mensagem automática (Heloísa, abertura,
// lembrete, encerramento, pedido de remarcação e e-mails automáticos). Pessoas
// da equipe continuam podendo falar. Vale para todo lead do mesmo telefone.
//
// O pedido fica em dois lugares: na tabela `contatos_bloqueados` (0066) e na
// própria conversa, na mensagem que confirma ao cliente (`parada_confirmada`).
// O segundo segura o pedido mesmo sem a tabela. A equipe desfaz pela ficha
// (`liberarContato`), só se o cliente pedir para voltar.

export function chaveTelefone(telefone: string | null | undefined): string | null {
  const d = (telefone ?? "").replace(/\D/g, "");
  return d.length >= 8 ? d.slice(-8) : null;
}

/** A última marca nas conversas deste telefone é um pedido de parada? */
async function paradaNaConversa(chave: string): Promise<boolean> {
  const [ultima] = await db
    .select({ liberado: sql<boolean>`${interacoes.metadata} ->> 'kind' = 'mensagens_liberadas'` })
    .from(interacoes)
    .innerJoin(leads, eq(leads.id, interacoes.leadId))
    .where(
      and(
        sql`public.wa_chave(${leads.whatsapp}) = ${chave}`,
        sql`(${interacoes.metadata} ->> 'parada_confirmada' = 'true'
          or ${interacoes.metadata} ->> 'kind' = 'mensagens_liberadas')`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  return ultima ? !ultima.liberado : false;
}

/** Erro na leitura = não bloqueado: não trava o atendimento. */
export async function contatoBloqueado(telefone: string | null | undefined): Promise<boolean> {
  const chave = chaveTelefone(telefone);
  if (!chave) return false;
  return (await naTabela(chave)) || (await paradaNaConversa(chave).catch((e) => {
    console.error("[bloqueio] leitura da conversa falhou:", e);
    return false;
  }));
}

async function naTabela(chave: string): Promise<boolean> {
  try {
    const r = await db
      .select({ chave: contatosBloqueados.chave })
      .from(contatosBloqueados)
      .where(eq(contatosBloqueados.chave, chave))
      .limit(1);
    return r.length > 0;
  } catch (e) {
    if (!ehTabelaAusente(e)) console.error("[bloqueio] leitura falhou:", e);
    return false;
  }
}

/** O cliente quer voltar a receber: a equipe libera pela ficha. */
export async function liberarContato(lead: {
  id: string;
  whatsapp: string | null;
}, autor: { id: string; nome: string }): Promise<void> {
  const chave = chaveTelefone(lead.whatsapp);
  if (chave) {
    await db
      .delete(contatosBloqueados)
      .where(eq(contatosBloqueados.chave, chave))
      .catch((e) => {
        if (!ehTabelaAusente(e)) throw e;
      });
  }
  await db.insert(interacoes).values({
    leadId: lead.id,
    autorId: autor.id,
    tipo: "evento_sistema",
    conteudo: `🔔 ${autor.nome} voltou a permitir as mensagens automáticas para este cliente.`,
    metadata: { kind: "mensagens_liberadas" } as never,
  });
}

/** Devolve true se o pedido ficou gravado na tabela. */
export async function bloquearContato(p: {
  telefone: string;
  leadId?: string | null;
  mensagem?: string;
}): Promise<boolean> {
  const chave = chaveTelefone(p.telefone);
  if (!chave) return false;
  try {
    await db
      .insert(contatosBloqueados)
      .values({
        chave,
        telefone: p.telefone.replace(/\D/g, ""),
        leadId: p.leadId ?? null,
        mensagem: p.mensagem?.replace(/\s+/g, " ").trim().slice(0, 300) || null,
      })
      .onConflictDoNothing();
    return true;
  } catch (e) {
    console.error("[bloqueio] gravação falhou:", e);
    return false;
  }
}
