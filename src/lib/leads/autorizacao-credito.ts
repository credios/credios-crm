import { and, eq, sql } from "drizzle-orm";

import { interacoes } from "../../../db/schema";
import { db } from "@/lib/db";
import type { AutorizacaoCredito } from "@/lib/validators/autorizacao-credito";

/**
 * Autorização de consulta ao SCR que o cliente dá ao concluir a simulação no
 * site (29/12/2026). Fica como evento na ficha, com tudo que serve de prova: o
 * texto que ele leu, a hora, o IP, o navegador, o CPF e a lista de instituições
 * parceiras publicada naquele dia (o texto não cita nenhuma). É o que a
 * Creditas pede em cada proposta enviada pela API.
 */
export const KIND_AUTORIZACAO_CREDITO = "autorizacao_credito";

type Aceite = {
  autorizacao: AutorizacaoCredito;
  cpf: string | null;
  ip: string | null;
  userAgent: string | null;
  /** Número da simulação: o mesmo aceite reenviado não vira dois registros. */
  envioId: string | null;
};

export function eventoAutorizacao(leadId: string, a: Aceite) {
  return {
    leadId,
    autorId: null,
    tipo: "evento_sistema" as const,
    conteudo: "Cliente autorizou a consulta do histórico de crédito no Banco Central (SCR), ao concluir a simulação no site.",
    metadata: {
      kind: KIND_AUTORIZACAO_CREDITO,
      origem: "site_simulador",
      ...a.autorizacao,
      cpf: a.cpf,
      ip: a.ip,
      user_agent: a.userAgent,
      envio_id: a.envioId,
    },
  };
}

/** Nunca derruba a entrada do lead: se falhar, o aceite continua no raw_payload. */
export async function registrarAutorizacaoCredito(leadId: string, a: Aceite): Promise<void> {
  try {
    if (a.envioId) {
      const [ja] = await db
        .select({ id: interacoes.id })
        .from(interacoes)
        .where(
          and(
            eq(interacoes.leadId, leadId),
            eq(interacoes.tipo, "evento_sistema"),
            sql`${interacoes.metadata}->>'kind' = ${KIND_AUTORIZACAO_CREDITO}`,
            sql`${interacoes.metadata}->>'envio_id' = ${a.envioId}`,
          ),
        )
        .limit(1);
      if (ja) return;
    }
    const evento = eventoAutorizacao(leadId, a);
    await db.insert(interacoes).values({ ...evento, metadata: evento.metadata as never });
  } catch (e) {
    console.error(`[autorizacao] registro do aceite falhou (lead ${leadId}):`, e);
  }
}
