import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { interacoes } from "../../../db/schema";
import { db } from "@/lib/db";
import { etiquetaIa, type EtiquetaIa, type MotivoSaida } from "@/lib/piloto/regras";
import { chaveLigadaPara } from "@/lib/whatsapp/chaves";

type LeadDaLista = { id: string; whatsapp: string | null; status: string };

/**
 * Lista e kanban: quem escolheu a Heloísa, e se ela ainda conduz. Uma consulta
 * para a página inteira; quem nunca escolheu fica fora do mapa.
 */
export async function etiquetasIa(leads: LeadDaLista[]): Promise<Map<string, EtiquetaIa>> {
  if (!leads.length) return new Map();
  const kind = sql<string>`${interacoes.metadata} ->> 'kind'`;
  const ultimos = await db
    .selectDistinctOn([interacoes.leadId], {
      leadId: interacoes.leadId,
      kind,
      motivo: sql<string | null>`${interacoes.metadata} ->> 'motivo'`,
      em: interacoes.criadoEm,
    })
    .from(interacoes)
    .where(
      and(
        inArray(interacoes.leadId, leads.map((l) => l.id)),
        eq(interacoes.tipo, "evento_sistema"),
        inArray(kind, ["piloto_ia", "piloto_ia_saiu"]),
      ),
    )
    .orderBy(interacoes.leadId, desc(interacoes.criadoEm));
  const porId = new Map(leads.map((l) => [l.id, l]));
  return new Map(
    ultimos.map((u) => {
      const lead = porId.get(u.leadId)!;
      const etiqueta = etiquetaIa({
        saiu: u.kind === "piloto_ia_saiu",
        motivo: u.motivo as MotivoSaida | null,
        em: u.em,
        status: lead.status,
        ligado: chaveLigadaPara(process.env.PILOTO_IA, lead.whatsapp ?? ""),
      });
      return [u.leadId, etiqueta];
    }),
  );
}
