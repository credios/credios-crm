// Solta o `Lead` que ficou parado porque o valor do imóvel parecia digitado
// errado (`imovelAConferir`). Chamado quando o cliente confirma ou corrige pelo
// WhatsApp e quando a equipe confere, corrige ou edita o valor no CRM.

import { and, eq } from "drizzle-orm";

import { capiEventos, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { clienteConfirmouValores } from "@/lib/leads/confirmacao-valores";
import { ultimaConsultaScore } from "@/lib/score/directd";

import { capiEvento } from "./dispatch";
import { decidirMidia, type EventoMeta } from "./regras";

/** A Meta recusa evento com mais de 7 dias; a folga evita recusa na borda. */
const LIMITE_MS = 6.5 * 24 * 3_600_000;

/**
 * Seguro de chamar mais de uma vez: relê o lead, decide de novo com o valor
 * atual e cada evento sai uma única vez por lead. Nunca lança: é medição de
 * mídia e não pode derrubar o atendimento.
 */
export async function liberarLeadSegurado(leadId: string): Promise<void> {
  try {
    // Só quem terminou o cadastro no site: a hora do evento é a desse cadastro,
    // para a Meta ligar o resultado ao clique certo.
    const [cadastro] = await db
      .select({ em: capiEventos.criadoEm })
      .from(capiEventos)
      .where(and(eq(capiEventos.leadId, leadId), eq(capiEventos.evento, "SimDone")))
      .limit(1);
    if (!cadastro || Date.now() - cadastro.em.getTime() > LIMITE_MS) return;

    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!lead) return;
    const [consulta, clienteConfirmou] = await Promise.all([
      ultimaConsultaScore(leadId),
      clienteConfirmouValores(leadId),
    ]);
    const decisao = decidirMidia(lead, consulta?.score ?? null, { clienteConfirmou });
    const eventos: EventoMeta[] = [];
    if (decisao.lead) eventos.push("Lead");
    if (decisao.leadPlus) eventos.push("LeadPlus");
    for (const evento of eventos) {
      await capiEvento(lead, evento, { origem: "site", quando: cadastro.em });
    }
  } catch (e) {
    console.error(`[capi] liberar lead ${leadId} falhou:`, e);
  }
}
