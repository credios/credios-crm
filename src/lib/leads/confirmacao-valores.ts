import { and, eq, sql } from "drizzle-orm";

import { interacoes } from "../../../db/schema";
import { db } from "@/lib/db";

/** O cliente confirmou os valores da simulação pelo WhatsApp (evento da Heloísa)? */
export async function clienteConfirmouValores(leadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'cliente_confirmou_valores'`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}
