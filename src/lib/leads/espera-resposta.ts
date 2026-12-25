import { and, eq, inArray, lt, or, sql } from "drizzle-orm";

import { leadDocumentos, reunioes } from "../../../db/schema";
import { db } from "@/lib/db";

/**
 * O cliente já investiu tempo (fez reunião ou mandou documentos)? Então a
 * resposta sobre o pedido dele é de uma pessoa, nunca uma mensagem automática
 * (owner, 24/12/2026).
 */
export async function clienteEsperaResposta(leadId: string): Promise<boolean> {
  const [reuniao, doc] = await Promise.all([
    db
      .select({ id: reunioes.id })
      .from(reunioes)
      .where(
        and(
          eq(reunioes.leadId, leadId),
          or(
            // "consultor_ausente": o cliente veio, quem faltou fomos nós.
            inArray(reunioes.status, ["realizada", "consultor_ausente"]),
            // Já passou e ninguém registrou o desfecho: na dúvida, aconteceu.
            and(eq(reunioes.status, "agendada"), lt(reunioes.inicio, new Date())),
          ),
        ),
      )
      .limit(1),
    db
      .select({ id: leadDocumentos.id })
      .from(leadDocumentos)
      .where(
        and(
          eq(leadDocumentos.leadId, leadId),
          inArray(leadDocumentos.origem, ["portal", "whatsapp"]),
          sql`${leadDocumentos.tipo} <> 'whatsapp_outro'`,
        ),
      )
      .limit(1),
  ]);
  return reuniao.length > 0 || doc.length > 0;
}
