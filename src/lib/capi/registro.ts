// Um evento por lead (tabela capi_eventos). Reenvio só quando o anterior
// falhou — evita SubmitApplication repetido a cada troca de etapa e deixa a
// falha visível no banco.

import { and, eq, sql } from "drizzle-orm";

import { capiEventos } from "../../../db/schema";
import { db } from "@/lib/db";

import type { EventoMeta } from "./regras";
import type { CapiResult } from "./types";

export async function enviarEventoUmaVez(
  leadId: string,
  evento: EventoMeta,
  eventId: string,
  valor: number | null,
  enviar: () => Promise<CapiResult[]>,
): Promise<void> {
  let registroId: string | null = null;
  try {
    const [novo] = await db
      .insert(capiEventos)
      .values({ leadId, evento, eventId, valor })
      .onConflictDoNothing({ target: [capiEventos.leadId, capiEventos.evento] })
      .returning({ id: capiEventos.id });
    if (novo) {
      registroId = novo.id;
    } else {
      const [anterior] = await db
        .select({ id: capiEventos.id, status: capiEventos.status })
        .from(capiEventos)
        .where(and(eq(capiEventos.leadId, leadId), eq(capiEventos.evento, evento)))
        .limit(1);
      if (anterior?.status !== "falhou") return;
      registroId = anterior.id;
    }
  } catch (e) {
    // Sem o registro o evento ainda sai: perder o sinal é pior que repetir.
    console.error("[capi] registro indisponível:", e);
  }

  const [resultado] = await enviar();
  if (!registroId || !resultado) return;

  const status = resultado.ok ? "enviado" : resultado.skipped ? "pulado" : "falhou";
  await db
    .update(capiEventos)
    .set({
      status,
      erro: resultado.ok ? null : resultado.error.slice(0, 500),
      tentativas: sql`${capiEventos.tentativas} + 1`,
      enviadoEm: resultado.ok ? new Date() : null,
    })
    .where(eq(capiEventos.id, registroId))
    .catch((e) => console.error("[capi] atualização do registro falhou:", e));
}
