import "server-only";

import { desc, eq, sql } from "drizzle-orm";

import { interacoes, leads, users } from "../../../../db/schema";
import { avancarPasso, reagendarPorInteracao } from "@/lib/cadencia/engine";
import { db } from "@/lib/db";
import { envioRecente, mensagemReconhecida, tarefaDaMensagem } from "@/lib/mensagens/envio";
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
import type { Reconhecida } from "./reconhecer";

// O que o consultor manda pelo celular, no número acompanhado (ex.: o do
// Rodrigo), aparece na ficha do lead como UM registro de WhatsApp por dia
// (owner, 07/12/2026: "não quero 30 registros se ele mandar 30 mensagens").
// Conta como contato do consultor, igual a ele registrar o WhatsApp à mão
// (rota /api/leads/[id]/interacoes): último contato, SLA, cadência e a vez
// da Heloísa. Sem lead com esse telefone, a mensagem fica só na caixa.
//
// Se o texto é o de uma mensagem pronta (reconhecer.ts), o registro diz qual, e
// a tarefa que ela cumpre fica feita: ninguém precisa voltar ao CRM para marcar
// (owner, 25/12/2026). A mesma mensagem já registrada pelo CRM não soma outro.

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
  /** Mensagens prontas reconhecidas no dia. */
  modelos?: (Reconhecida & { em: string })[];
};

/** O usuário do CRM dono do número acompanhado. */
export async function autorDoNumero(numeroId: string): Promise<string | null> {
  const numero = numerosMonitorados().find((n) => n.id === numeroId);
  if (!numero) return null;
  const todos = await db
    .select({ id: users.id, nome: users.nome, email: users.email, ativo: users.ativo })
    .from(users);
  const email = emailDoNumero(process.env.WHATSAPP_NUMEROS_MONITORADOS, numeroId);
  return usuarioDoNumero(numero, email, todos)?.id ?? null;
}

/** O lead desta conversa: o em andamento do próprio consultor primeiro. */
export async function leadDaConversa(chave: string, autorId: string) {
  const rows = await db
    .select()
    .from(leads)
    .where(sql`public.wa_chave(${leads.whatsapp}) = ${chave}`)
    .orderBy(desc(leads.createdAt))
    .limit(20);
  const lead = escolherLeadDaConversa(
    rows.map((r) => ({ ...r, ativo: !isSystemTerminal(r.status) })),
    autorId,
  );
  return rows.find((r) => r.id === lead?.id) ?? null;
}

/**
 * Soma uma mensagem enviada ao registro do dia do lead (cria se for a
 * primeira). Best-effort: nunca lança — a mensagem já está gravada na caixa.
 */
export async function registrarEnvioNaFicha(
  numeroId: string,
  chave: string,
  /** O texto digitado; null para áudio, foto e arquivo. */
  texto: string | null = null,
  em: Date = new Date(),
): Promise<void> {
  if (!ehChaveValida(chave)) return;
  try {
    const autorId = await autorDoNumero(numeroId);
    if (!autorId) {
      console.warn("[whatsapp/ficha] número acompanhado sem usuário do CRM correspondente:", numeroId);
      return;
    }
    const lead = await leadDaConversa(chave, autorId);
    if (!lead) return;
    const leadId = lead.id;
    const pronta = await mensagemReconhecida(texto, lead.produto);
    const antes = pronta ? await envioRecente(leadId, pronta.id) : null;
    if (antes === "ficha") {
      // Aberta pelo CRM, que já registrou e concluiu a tarefa: esta é a cópia.
      await atualizarUltimoContato(leadId, em);
      return;
    }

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
        ...(pronta ? { modelos: [{ ...pronta, em: em.toISOString() }] } : {}),
      };
      const novo = await tx
        .insert(interacoes)
        .values({
          leadId,
          autorId,
          tipo: "whatsapp_enviado",
          conteudo: textoEnviosDoDia(1, em, em, pronta ? [pronta.nome] : []),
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
      const modelos = [
        ...(Array.isArray(m.modelos) ? m.modelos : []),
        ...(pronta ? [{ ...pronta, em: em.toISOString() }] : []),
      ];
      await tx
        .update(interacoes)
        .set({
          conteudo: textoEnviosDoDia(mensagens, primeira, ultima, modelos.map((x) => x.nome)),
          metadata: {
            ...m,
            mensagens,
            primeira_em: primeira.toISOString(),
            ultima_em: ultima.toISOString(),
            ...(modelos.length > 0 ? { modelos } : {}),
          } as never,
          // Na ficha, o registro fica na hora da última mensagem do dia.
          criadoEm: ultima,
        })
        .where(eq(interacoes.id, atual.id));
    });

    await atualizarUltimoContato(leadId, em);
    // Mesmo efeito de o consultor registrar o WhatsApp na ficha.
    await cederVezAoHumano(leadId, "contato_manual");
    await resolveSlaAlertsForLead(leadId);

    // Era a mensagem da tarefa: está feita. Repetida no mesmo dia (ou mandada em
    // duas partes), não adianta mais uma.
    const tarefa = pronta && !antes ? await tarefaDaMensagem(lead, pronta.id) : null;
    if (tarefa && (await avancarPasso(lead, "executou"))) {
      await db
        .update(interacoes)
        .set({
          metadata: sql`${interacoes.metadata} || jsonb_build_object('cadencia', true, 'cadencia_passo', ${tarefa.passo}::int, 'passo_titulo', ${tarefa.titulo}::text)`,
        })
        .where(sql`(${interacoes.metadata} ->> 'client_id') = ${clientId}`);
    } else {
      await reagendarPorInteracao(leadId);
    }
  } catch (e) {
    console.error("[whatsapp/ficha] registro do envio na ficha falhou:", e);
  }
}

async function atualizarUltimoContato(leadId: string, em: Date): Promise<void> {
  const quando = em.toISOString();
  await db
    .update(leads)
    .set({
      ultimoContato: sql`greatest(coalesce(${leads.ultimoContato}, ${quando}::timestamptz), ${quando}::timestamptz)`,
    })
    .where(eq(leads.id, leadId));
}
