// Solta o `Lead` que ficou parado (`leadSegurado`): o valor do imóvel parecia
// digitado errado, ou o terreno ainda não estava confirmado em condomínio.
// Chamado quando o cliente responde pelo WhatsApp e quando a equipe confere,
// corrige ou edita o imóvel no CRM.

import { and, eq } from "drizzle-orm";

import { capiEventos, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { clienteConfirmouValores } from "@/lib/leads/confirmacao-valores";

import { capiEvento } from "./dispatch";
import { decidirMidia } from "./regras";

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
    const clienteConfirmou = await clienteConfirmouValores(leadId);
    if (decidirMidia(lead, { clienteConfirmou }).lead) {
      await capiEvento(lead, "Lead", { origem: "site", quando: cadastro.em });
    }
  } catch (e) {
    console.error(`[capi] liberar lead ${leadId} falhou:`, e);
  }
}
