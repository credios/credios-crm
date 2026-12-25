import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import {
  ANOTACAO_ULTIMO_CONTATO,
  PREFIXO_CRIACAO_MANUAL,
  TIPOS_CONTATO_DIRETO,
} from "@/lib/leads/contato-consultor";

/**
 * Condição SQL de "esta interação é contato do consultor com o cliente". Espelha
 * `ehContatoDoConsultor` (src/lib/leads/contato-consultor.ts).
 */
export function condicaoContatoHumano() {
  const tipos = sql.join(
    TIPOS_CONTATO_DIRETO.map((t) => sql`${t}`),
    sql`, `,
  );
  return and(
    isNotNull(interacoes.autorId),
    sql`(coalesce(${interacoes.metadata} ->> 'assumiu', '') = 'true'
      OR ${interacoes.tipo}::text IN (${tipos})
      OR (${interacoes.tipo}::text = 'ligacao'
        AND coalesce(${interacoes.metadata} ->> 'atendida', ${interacoes.metadata} ->> 'atendeu', 'true') <> 'false')
      OR (${interacoes.tipo}::text = 'anotacao'
        AND (coalesce(${interacoes.metadata} ->> 'contato', '') = 'true' OR ${interacoes.conteudo} = ${ANOTACAO_ULTIMO_CONTATO}))
      OR (${interacoes.tipo}::text = 'evento_sistema' AND ${interacoes.conteudo} LIKE ${PREFIXO_CRIACAO_MANUAL + "%"}))`,
  );
}

/** O consultor já fez contato com este cliente. */
export function condicaoHumanoNoLead(leadId: string) {
  return and(eq(interacoes.leadId, leadId), condicaoContatoHumano());
}

/** O consultor já fez contato? A partir daí a Heloísa não atende mais. */
export async function consultorFezContato(leadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(condicaoHumanoNoLead(leadId))
    .limit(1);
  return rows.length > 0;
}

/**
 * Estados em que o bot está ATIVO numa conversa — pode voltar a falar sozinho
 * (continuar a qualificação, ofertar horários, negociar remarcação).
 */
const ESTADOS_BOT_ATIVO = [
  "template_enviado",
  "em_andamento",
  "agendando",
  "remarcando",
  // Marcou reunião pelo site: qualificação curta antes dela.
  "agenda",
  // "Agora não" virou pausa (26/11/2026): se o cliente escrever depois, a
  // Heloísa retoma — então o consultor assumindo também precisa selar aqui.
  "optout",
];

/**
 * O consultor fez contato com o cliente → o bot CEDE A VEZ: encerra a
 * qualificação por WhatsApp. Se o cliente escrever depois, a Heloísa avisa UMA
 * vez que o atendimento é do consultor e não conduz mais nada (responder.ts →
 * respostaComConsultor; owner, 29/11/2026). Quem chama decide se a ação é
 * contato (`ehContatoDoConsultor`); ter dono ou ser reatribuído não é.
 *
 * PREEMPTIVO desde 17/07/2026 (caso Adriano): se a Heloísa ainda NEM abordou
 * (status null), o contato também sela o lead como "concluida" — o proativo
 * (webhook/cron) encontra o claim ocupado e nunca dispara.
 *
 * No-op só quando já concluiu. Best-effort: nunca lança.
 */
export async function cederVezAoHumano(
  leadId: string,
  motivo: "contato_manual" | "status_manual",
  // `assumiu`: a pessoa assumiu o atendimento de forma explícita (ex.: resposta
  // pela caixa de entrada do WhatsApp). Na regra de 29/11 qualquer contato já
  // basta; o sinal só fica registrado no evento.
  opts: { assumiu?: boolean } = {},
): Promise<boolean> {
  try {
    // 1ª tentativa: bot ATIVO em conversa → cede a vez.
    const updated = await db
      .update(leads)
      .set({ qualifWhatsappStatus: "concluida", qualifWhatsappEm: new Date() })
      .where(
        and(eq(leads.id, leadId), inArray(leads.qualifWhatsappStatus, ESTADOS_BOT_ATIVO)),
      )
      .returning({ id: leads.id });

    // 2ª tentativa: bot nunca abordou (null) → supressão preemptiva do proativo.
    let preemptivo = false;
    if (updated.length === 0) {
      const claimed = await db
        .update(leads)
        .set({ qualifWhatsappStatus: "concluida", qualifWhatsappEm: new Date() })
        .where(and(eq(leads.id, leadId), isNull(leads.qualifWhatsappStatus)))
        .returning({ id: leads.id });
      if (claimed.length === 0) return false; // já concluida
      preemptivo = true;
    }

    await db.insert(interacoes).values({
      leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: preemptivo
        ? "Heloísa não vai abordar este lead: atendimento manual em curso — abertura automática suprimida."
        : "Bot cedeu a vez: o consultor fez contato — a Heloísa não atende mais; se o cliente escrever, ela avisa uma vez que o atendimento é com o consultor.",
      metadata: {
        canal: "whatsapp_ia",
        automatico: true,
        handoff: motivo,
        preemptivo,
        ...(opts.assumiu ? { assumiu: true } : {}),
      } as never,
    });
    console.log(`[handoff] bot cedeu a vez no lead ${leadId} (${motivo})`);
    return true;
  } catch (e) {
    console.error("[handoff] falhou (não bloqueia a ação do consultor):", e);
    return false;
  }
}
