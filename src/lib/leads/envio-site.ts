import { and, asc, gte, or, sql } from "drizzle-orm";

import { leads } from "../../../db/schema";
import { db } from "@/lib/db";

/**
 * Reenvio do site (24/12/2026). Quando o CRM falha, o site manda o mesmo lead
 * de novo, às vezes minutos depois. `envio_id` é o número da simulação: vai
 * igual na 1ª etapa, na etapa final e em toda nova tentativa, e fica no
 * raw_payload do lead. Com ele o CRM reconhece o reenvio e não cria um segundo
 * lead (a trava por conteúdo do webhook só vale por 60 segundos).
 */

/** "criacao": 1ª etapa ou formulário único. "completo": cadastro final. */
export type EtapaEnvio = "criacao" | "completo";

export type LeadDoEnvio = {
  id: string;
  /** O cadastro final desta simulação já entrou. */
  completo: boolean;
};

/** Um envio só é refeito por alguns minutos; a aba do cliente pode durar mais. */
const JANELA_DIAS = 7;

export async function leadDoEnvio(envioId: string): Promise<LeadDoEnvio | null> {
  const desde = new Date(Date.now() - JANELA_DIAS * 24 * 60 * 60 * 1000);
  const [lead] = await db
    .select({
      id: leads.id,
      completo: sql<boolean>`coalesce(${leads.rawPayload}->'completo'->>'envio_etapa', ${leads.rawPayload}->>'envio_etapa', '') = 'completo'`,
    })
    .from(leads)
    .where(
      and(
        gte(leads.createdAt, desde),
        or(
          sql`${leads.rawPayload}->>'envio_id' = ${envioId}`,
          sql`${leads.rawPayload}->'completo'->>'envio_id' = ${envioId}`,
        ),
      ),
    )
    .orderBy(asc(leads.createdAt))
    .limit(1);
  return lead ?? null;
}

export type DecisaoEnvio =
  | { acao: "criar" }
  /** Atualiza o lead indicado (fluxo de enriquecimento). */
  | { acao: "atualizar"; leadId: string }
  /** Já está no CRM e este envio não traz nada novo. */
  | { acao: "repetido"; leadId: string };

/**
 * O que fazer com um envio, dado o lead que esta simulação já criou.
 *
 * Uma 1ª etapa atrasada nunca passa por cima do cadastro final: os valores
 * dela são os antigos.
 */
export function decidirEnvio(
  envio: { leadId?: string | null; etapa?: EtapaEnvio | null },
  anterior: LeadDoEnvio | null,
): DecisaoEnvio {
  if (anterior && envio.etapa !== "completo" && (!envio.leadId || anterior.completo)) {
    return { acao: "repetido", leadId: anterior.id };
  }
  const leadId = envio.leadId ?? anterior?.id;
  return leadId ? { acao: "atualizar", leadId } : { acao: "criar" };
}
