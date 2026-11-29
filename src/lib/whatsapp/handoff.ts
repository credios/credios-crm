import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { ehPerfilA } from "@/lib/leads/perfil";

/**
 * Condição SQL de "um humano está atendendo este lead". Para o Perfil A só
 * contam os sinais de que o consultor assumiu (ver cederVezAoHumano).
 */
export function condicaoHumanoNoLead(leadId: string, perfil: string | null) {
  const base = [eq(interacoes.leadId, leadId), isNotNull(interacoes.autorId)];
  if (!ehPerfilA(perfil)) return and(...base);
  return and(
    ...base,
    sql`(${interacoes.tipo}::text IN ('reuniao', 'mudanca_status')
      OR ${interacoes.metadata} ->> 'atendida' = 'true'
      OR ${interacoes.metadata} ->> 'atendeu' = 'true'
      OR ${interacoes.metadata} ->> 'assumiu' = 'true')`,
  );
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
  // "Agora não" virou pausa (26/11/2026): se o cliente escrever depois, a
  // Heloísa retoma — então o consultor assumindo também precisa selar aqui.
  "optout",
];

/**
 * O consultor assumiu o atendimento (registrou contato, mudou o status ou
 * reatribuiu o lead manualmente) → o bot CEDE A VEZ: encerra a qualificação
 * por WhatsApp pra não conversar/ofertar horários por cima do atendimento
 * humano (caso Claudio/Geovana, auditoria de 2026-07-06). Se o cliente
 * escrever depois, a Heloísa não retoma o roteiro: responde só dúvidas gerais
 * (no máx. 1 mensagem a cada 3h) e avisa o consultor (responder.ts →
 * conversaPosQualificacao, desde 26/11/2026).
 *
 * PREEMPTIVO desde 17/07/2026 (caso Adriano): se a Heloísa ainda NEM abordou
 * (status null), a ação manual também sela o lead como "concluida" — o
 * proativo (webhook/cron) encontra o claim ocupado e nunca dispara. Cliente
 * atendido por humano não recebe abertura automática depois.
 *
 * PERFIL A (plano da campanha, 29/11/2026): o consultor fala em minutos e a
 * Heloísa é quem valida o lead — então ela só cede quando o consultor MUDA O
 * STATUS ou ASSUME de fato (`assumiu`: ligação atendida, reunião ou o botão
 * "Assumi o atendimento"). Ligação sem resposta, mensagem enviada e
 * reatribuição não a desligam.
 *
 * No-op só quando já concluiu. Best-effort: nunca lança.
 */
export async function cederVezAoHumano(
  leadId: string,
  motivo: "contato_manual" | "status_manual" | "atribuicao_manual",
  opts: { assumiu?: boolean } = {},
): Promise<boolean> {
  try {
    if (motivo !== "status_manual" && !opts.assumiu) {
      const [lead] = await db
        .select({ perfil: leads.perfilLead })
        .from(leads)
        .where(eq(leads.id, leadId))
        .limit(1);
      if (ehPerfilA(lead?.perfil)) return false;
    }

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
        : "Bot cedeu a vez: consultor assumiu o atendimento — a Heloísa não conduz mais a conversa; se o cliente escrever, ela só responde dúvidas gerais e avisa o consultor.",
      metadata: { canal: "whatsapp_ia", automatico: true, handoff: motivo, preemptivo } as never,
    });
    console.log(`[handoff] bot cedeu a vez no lead ${leadId} (${motivo})`);
    return true;
  } catch (e) {
    console.error("[handoff] falhou (não bloqueia a ação do consultor):", e);
    return false;
  }
}
