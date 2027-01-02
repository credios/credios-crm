import "server-only";

// Solicitação de avaliação no Google, um cliente por vez e só quando alguém
// manda (teste com 5 clientes, owner, 02/01/2027). Nada aqui roda sozinho.

import { and, eq, ne, sql } from "drizzle-orm";

import { interacoes, leads, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { aceitaContatoAutomatizado } from "@/lib/produtos";
import { chaveTelefone, contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { consultorFezContato } from "@/lib/whatsapp/handoff";
import { enviarTemplateWhatsApp } from "@/lib/whatsapp/meta";

import { textoAvaliacao, variaveisAvaliacao } from "./texto";

const MODELO = "avaliacao_google_ano_novo";
const KIND = "solicitacao_avaliacao";

export type ResultadoAvaliacao =
  | { ok: true; enviado: boolean; telefone: string; texto: string }
  | { ok: false; motivo: string };

/** `simular`: confere tudo e devolve o texto, sem enviar nem gravar. */
export async function solicitarAvaliacao(leadId: string, simular: boolean): Promise<ResultadoAvaliacao> {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) return { ok: false, motivo: "lead não encontrado" };
  if (!aceitaContatoAutomatizado(lead)) return { ok: false, motivo: "lead sem contato automatizado" };
  if (lead.status === "desqualificado") return { ok: false, motivo: "lead desqualificado" };

  const [consultor] = lead.consultorId
    ? await db
        .select({ nome: users.nome })
        .from(users)
        .where(and(eq(users.id, lead.consultorId), eq(users.ativo, true)))
        .limit(1)
    : [];
  if (!consultor) return { ok: false, motivo: "lead sem consultor ativo" };
  // Sem contato do consultor a Heloísa ainda atende: a resposta do cliente à
  // avaliação viraria qualificação.
  if (!(await consultorFezContato(lead.id))) return { ok: false, motivo: "o consultor ainda não fez contato" };

  const fone = lead.whatsapp?.replace(/\D/g, "") ?? "";
  const chave = chaveTelefone(fone);
  if (fone.length < 10 || !chave) return { ok: false, motivo: "lead sem WhatsApp" };
  if (await contatoBloqueado(fone)) return { ok: false, motivo: "o cliente não quer receber mensagens" };

  // Telefone em dois cadastros: a resposta cairia no outro, com o nome do outro.
  const [outro] = await db
    .select({ id: leads.id })
    .from(leads)
    .where(and(sql`public.wa_chave(${leads.whatsapp}) = ${chave}`, ne(leads.id, lead.id)))
    .limit(1);
  if (outro) return { ok: false, motivo: `telefone também está no lead ${outro.id}` };

  const vars = variaveisAvaliacao({ leadNome: lead.nome, consultorNome: consultor.nome });
  const texto = textoAvaliacao(vars);

  // Uma vez por telefone: o índice único de `client_id` segura até chamada dupla.
  const clientId = `${KIND}:${chave}`;
  if (simular) {
    const [ja] = await db
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(sql`${interacoes.metadata} ->> 'client_id' = ${clientId}`)
      .limit(1);
    if (ja) return { ok: false, motivo: "avaliação já solicitada a este cliente" };
    return { ok: true, enviado: false, telefone: fone, texto };
  }

  // `aviso_consultor_assumiu`: se o cliente responder, a Heloísa fica quieta e a
  // mensagem vai para o consultor. Sem isso, quem dissesse "já avaliei" ouviria
  // "o seu atendimento agora é com o Rodrigo".
  const metadata = {
    canal: "whatsapp_ia",
    automatico: true,
    kind: KIND,
    client_id: clientId,
    aviso_consultor_assumiu: true,
  };
  const [registro] = await db
    .insert(interacoes)
    .values({
      leadId: lead.id,
      autorId: null,
      tipo: "whatsapp_enviado",
      conteudo: texto,
      metadata: { ...metadata, entrega: "enviando" } as never,
    })
    .onConflictDoNothing()
    .returning({ id: interacoes.id });
  if (!registro) return { ok: false, motivo: "avaliação já solicitada a este cliente" };

  const env = await enviarTemplateWhatsApp(fone, MODELO, "pt_BR", vars);
  if (!env.ok) {
    // O Meta recusou (ou nem foi chamado): dá para tentar de novo. Sem resposta
    // dele não se sabe se saiu, então o registro fica e trava a repetição.
    const semResposta = env.status === 0 && !env.error?.startsWith("credenciais ausentes");
    if (semResposta) {
      await db
        .update(interacoes)
        .set({ metadata: { ...metadata, entrega: "failed", entrega_erro: env.error ?? "sem resposta" } as never })
        .where(eq(interacoes.id, registro.id));
      return { ok: false, motivo: "sem resposta do Meta: conferir na conversa antes de repetir" };
    }
    await db.delete(interacoes).where(eq(interacoes.id, registro.id));
    return { ok: false, motivo: env.error ?? "o Meta recusou o envio" };
  }
  await db
    .update(interacoes)
    .set({ metadata: { ...metadata, wamid: env.id ?? null } as never })
    .where(eq(interacoes.id, registro.id));
  return { ok: true, enviado: true, telefone: fone, texto };
}
