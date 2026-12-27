import "server-only";

import { asc, eq, sql } from "drizzle-orm";

import { leadBancos, type leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { noPiloto, pilotoLigado } from "@/lib/piloto/ia";

/**
 * O que a página do cliente precisa saber do piloto. Null = nunca escolheu o
 * atendimento por IA (a página fica como sempre foi). Quem escolheu e depois
 * pediu uma pessoa continua vendo o andamento.
 */
export async function pilotoDaPagina(lead: typeof leads.$inferSelect) {
  if (!pilotoLigado(lead.whatsapp)) return null;
  const [marcos] = (await db.execute(sql`
    SELECT
      min(criado_em) FILTER (WHERE metadata ->> 'kind' = 'piloto_ia')::text AS escolheu,
      min(criado_em) FILTER (WHERE metadata ->> 'piloto_explicacao' = 'true')::text AS conversa,
      min(criado_em) FILTER (WHERE metadata ->> 'kind' = 'alerta_documentos_completos')::text AS completo
    FROM public.interacoes
    WHERE lead_id = ${lead.id}
  `)) as unknown as { escolheu: string | null; conversa: string | null; completo: string | null }[];
  if (!marcos?.escolheu) return null;
  const [ativo, bancos] = await Promise.all([
    noPiloto(lead),
    db
      .select({
        banco: leadBancos.banco,
        status: leadBancos.status,
        enviadoEm: leadBancos.enviadoEm,
        atualizadoEm: leadBancos.atualizadoEm,
      })
      .from(leadBancos)
      .where(eq(leadBancos.leadId, lead.id))
      .orderBy(asc(leadBancos.enviadoEm)),
  ]);
  return {
    ativo,
    conversaEm: marcos.conversa ? new Date(marcos.conversa) : null,
    completoEm: marcos.completo ? new Date(marcos.completo) : null,
    bancos,
  };
}
