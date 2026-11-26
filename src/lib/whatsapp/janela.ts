import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { interacoes } from "../../../db/schema";
import { db } from "@/lib/db";

const JANELA_24H_MS = 24 * 60 * 60 * 1000;

/**
 * Janela de atendimento de 24h do WhatsApp aberta = o CLIENTE mandou mensagem
 * pro número da Credios nas últimas 24h (só aí o Meta aceita texto livre).
 *
 * Conta só mensagens que chegaram pelo número automático (canal whatsapp_ia).
 * Um "WhatsApp" lançado à mão pelo consultor na timeline também é gravado como
 * `whatsapp_recebido`, mas foi no WhatsApp pessoal dele — não abre a janela do
 * número da Credios. Antes isso fazia o envio sair e o Meta rejeitar (131047).
 */
export async function janela24hAberta(leadId: string): Promise<boolean> {
  const [ult] = await db
    .select({ criadoEm: interacoes.criadoEm })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_recebido"),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  return !!ult && Date.now() - ult.criadoEm.getTime() < JANELA_24H_MS;
}
