import "server-only";

import { desc, eq, sql } from "drizzle-orm";

import { interacoes, leads, users } from "../../../../db/schema";
import { reagendarPorInteracao } from "@/lib/cadencia/engine";
import { db } from "@/lib/db";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { isSystemTerminal } from "@/lib/status/canonical";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";

import { emailDoNumero, numerosMonitorados, usuarioDoNumero } from "./numeros";
import {
  chaveRegistroDoDia,
  diaEmBrasilia,
  ehChaveValida,
  escolherLeadDaConversa,
  textoEnviosDoDia,
} from "./regras";

// O que o consultor manda pelo celular, no número acompanhado (ex.: o do
// Rodrigo), aparece na ficha do lead como UM registro de WhatsApp por dia
// (owner, 07/12/2026: "não quero 30 registros se ele mandar 30 mensagens").
// Conta como contato do consultor, igual a ele registrar o WhatsApp à mão
// (rota /api/leads/[id]/interacoes): último contato, SLA, cadência e a vez
// da Heloísa. Sem lead com esse telefone, a mensagem fica só na caixa.

/** Canal do registro: fica na Atividade da ficha, nunca na Conversa da Heloísa. */
export const CANAL_NUMERO_ACOMPANHADO = "whatsapp_acompanhado";

type MetaRegistro = {
  canal: string;
  numero: string;
  chave: string;
  dia: string;
  mensagens: number;
  primeira_em: string;
  ultima_em: string;
  client_id: string;
};

async function autorDoNumero(numeroId: string): Promise<string | null> {
  const numero = numerosMonitorados().find((n) => n.id === numeroId);
  if (!numero) return null;
  const todos = await db
    .select({ id: users.id, nome: users.nome, email: users.email, ativo: users.ativo })
    .from(users);
  const email = emailDoNumero(process.env.WHATSAPP_NUMEROS_MONITORADOS, numeroId);
  return usuarioDoNumero(numero, email, todos)?.id ?? null;
}

async function leadDaConversa(chave: string, autorId: string): Promise<string | null> {
  const rows = await db
    .select({ id: leads.id, status: leads.status, consultorId: leads.consultorId })
    .from(leads)
    .where(sql`public.wa_chave(${leads.whatsapp}) = ${chave}`)
    .orderBy(desc(leads.createdAt))
    .limit(20);
  const lead = escolherLeadDaConversa(
    rows.map((r) => ({ ...r, ativo: !isSystemTerminal(r.status) })),
    autorId,
  );
  return lead?.id ?? null;
}

/**
 * Soma uma mensagem enviada ao registro do dia do lead (cria se for a
 * primeira). Best-effort: nunca lança — a mensagem já está gravada na caixa.
 */
export async function registrarEnvioNaFicha(
  numeroId: string,
  chave: string,
  em: Date = new Date(),
): Promise<void> {
  if (!ehChaveValida(chave)) return;
  try {
    const autorId = await autorDoNumero(numeroId);
    if (!autorId) {
      console.warn("[whatsapp/ficha] número acompanhado sem usuário do CRM correspondente:", numeroId);
      return;
    }
    const leadId = await leadDaConversa(chave, autorId);
    if (!leadId) return;

    const dia = diaEmBrasilia(em);
    const clientId = chaveRegistroDoDia(numeroId, leadId, dia);
    await db.transaction(async (tx) => {
      const meta: MetaRegistro = {
        canal: CANAL_NUMERO_ACOMPANHADO,
        numero: numeroId,
        chave,
        dia,
        mensagens: 1,
        primeira_em: em.toISOString(),
        ultima_em: em.toISOString(),
        client_id: clientId,
      };
      const novo = await tx
        .insert(interacoes)
        .values({
          leadId,
          autorId,
          tipo: "whatsapp_enviado",
          conteudo: textoEnviosDoDia(1, em, em),
          metadata: meta as never,
          criadoEm: em,
        })
        // Já existe o registro do dia (índice único em metadata.client_id).
        .onConflictDoNothing()
        .returning({ id: interacoes.id });
      if (novo.length > 0) return;

      const [atual] = await tx
        .select({ id: interacoes.id, metadata: interacoes.metadata })
        .from(interacoes)
        .where(sql`(${interacoes.metadata} ->> 'client_id') = ${clientId}`)
        .limit(1)
        .for("update");
      if (!atual) return;
      const m = (atual.metadata ?? {}) as Partial<MetaRegistro>;
      const mensagens = (Number(m.mensagens) || 0) + 1;
      const primeira = new Date(Math.min(Date.parse(m.primeira_em ?? "") || em.getTime(), em.getTime()));
      const ultima = new Date(Math.max(Date.parse(m.ultima_em ?? "") || em.getTime(), em.getTime()));
      await tx
        .update(interacoes)
        .set({
          conteudo: textoEnviosDoDia(mensagens, primeira, ultima),
          metadata: {
            ...m,
            mensagens,
            primeira_em: primeira.toISOString(),
            ultima_em: ultima.toISOString(),
          } as never,
          // Na ficha, o registro fica na hora da última mensagem do dia.
          criadoEm: ultima,
        })
        .where(eq(interacoes.id, atual.id));
    });

    await db
      .update(leads)
      .set({ ultimoContato: sql`greatest(coalesce(${leads.ultimoContato}, ${em}), ${em})` })
      .where(eq(leads.id, leadId));
    // Mesmo efeito de o consultor registrar o WhatsApp na ficha.
    await cederVezAoHumano(leadId, "contato_manual");
    await reagendarPorInteracao(leadId);
    await resolveSlaAlertsForLead(leadId);
  } catch (e) {
    console.error("[whatsapp/ficha] registro do envio na ficha falhou:", e);
  }
}
