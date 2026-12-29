import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { interacoes, whatsappAvulsas, whatsappConversas } from "../../../../db/schema";
import { db } from "@/lib/db";
import type { AssistenteDaTela } from "@/lib/whatsapp/inbox/tipos";

import { abrindoConversa, KIND_ASSISTENTE, ROTULO_PAUSA, type AcaoAssistente, type MotivoPausa } from "./regras";

// Liga/desliga do assistente por conversa. Fica como evento na ficha do lead
// (sem tabela nova): o mais recente do número + conversa é o que vale, e a
// linha do tempo mostra quem ligou, com qual orientação e por que parou.

export type EstadoAssistente = {
  numero: string;
  chave: string;
  leadId: string;
  acao: AcaoAssistente;
  orientacao: string;
  motivo: MotivoPausa | null;
  nota: string | null;
  em: Date;
};

/** Chave geral na Vercel: `ASSISTENTE_NUMERO=off` cala o assistente em todas as conversas. */
export function assistenteDisponivel(): boolean {
  return process.env.ASSISTENTE_NUMERO?.trim().toLowerCase() !== "off";
}

type Linha = { lead_id: string; metadata: Record<string, unknown> | null; criado_em: unknown };

function montar(r: Linha): EstadoAssistente | null {
  const m = r.metadata ?? {};
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  if (!texto(m.numero) || !texto(m.chave)) return null;
  return {
    numero: texto(m.numero),
    chave: texto(m.chave),
    leadId: r.lead_id,
    acao: texto(m.acao) as AcaoAssistente,
    orientacao: texto(m.orientacao),
    motivo: (texto(m.motivo) as MotivoPausa) || null,
    nota: texto(m.nota) || null,
    em: r.criado_em instanceof Date ? r.criado_em : new Date(String(r.criado_em)),
  };
}

/** O estado atual das conversas deste número (uma só, com `chave`). */
export async function estadosDoAssistente(numero: string, chave?: string): Promise<EstadoAssistente[]> {
  const rows = (await db.execute(sql`
    SELECT DISTINCT ON (i.metadata ->> 'chave') i.lead_id, i.metadata, i.criado_em
    FROM public.interacoes i
    WHERE i.tipo = 'evento_sistema'
      AND (i.metadata ->> 'kind') = ${KIND_ASSISTENTE}
      AND (i.metadata ->> 'numero') = ${numero}
      ${chave ? sql`AND (i.metadata ->> 'chave') = ${chave}` : sql``}
    ORDER BY i.metadata ->> 'chave', i.criado_em DESC
  `)) as unknown as Linha[];
  return rows.map(montar).filter((e): e is EstadoAssistente => !!e);
}

export async function estadoDaConversa(numero: string, chave: string): Promise<EstadoAssistente | null> {
  return (await estadosDoAssistente(numero, chave))[0] ?? null;
}

/** O que a tela mostra. Null = o assistente está desativado no sistema. */
export async function assistenteDaTela(numero: string, chave: string): Promise<AssistenteDaTela | null> {
  if (!assistenteDisponivel()) return null;
  const e = await estadoDaConversa(numero, chave);
  return {
    acao: e?.acao ?? "desligado",
    orientacao: e?.orientacao ?? "",
    motivo: e?.motivo ? ROTULO_PAUSA[e.motivo] : null,
    nota: e?.nota ?? null,
  };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * A tela da caixa atualiza ao vivo pelo gatilho desta tabela (0063/0064), que
 * dispara com a coluna citada no UPDATE, mesmo sem mudar o valor.
 */
async function avisarTela(tx: Tx, numero: string, chave: string): Promise<void> {
  await tx
    .insert(whatsappConversas)
    .values({ numero, chave })
    .onConflictDoUpdate({
      target: [whatsappConversas.numero, whatsappConversas.chave],
      set: { resolvidaEm: sql`${whatsappConversas.resolvidaEm}`, updatedAt: sql`now()` },
    });
}

/** Trava por conversa: dois processos ao mesmo tempo não registram duas vezes. */
async function comTrava<T>(
  numero: string,
  chave: string,
  f: (tx: Tx, atual: EstadoAssistente | null) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${KIND_ASSISTENTE}:${numero}:${chave}`}))`);
    const [r] = await tx
      .select({ lead_id: interacoes.leadId, metadata: interacoes.metadata, criado_em: interacoes.criadoEm })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = ${KIND_ASSISTENTE}`,
          sql`${interacoes.metadata} ->> 'numero' = ${numero}`,
          sql`${interacoes.metadata} ->> 'chave' = ${chave}`,
        ),
      )
      .orderBy(sql`${interacoes.criadoEm} desc`)
      .limit(1);
    return f(tx, r ? montar(r as unknown as Linha) : null);
  });
}

/** Liga (ou troca a orientação de uma conversa já ligada). */
export async function ligarAssistente(p: {
  numero: string;
  chave: string;
  leadId: string;
  orientacao: string;
  usuario: { id: string; nome: string };
}): Promise<void> {
  await comTrava(p.numero, p.chave, async (tx) => {
    await tx.insert(interacoes).values({
      leadId: p.leadId,
      autorId: p.usuario.id,
      tipo: "evento_sistema",
      conteudo: `🤖 ${p.usuario.nome} ligou o assistente nesta conversa do WhatsApp.${p.orientacao ? ` Orientação: ${p.orientacao}` : ""}`,
      metadata: {
        kind: KIND_ASSISTENTE,
        numero: p.numero,
        chave: p.chave,
        acao: "ligado",
        orientacao: p.orientacao,
      } as never,
    });
    await avisarTela(tx, p.numero, p.chave);
  });
}

/** Desligado à mão. False = já não estava ligado. */
export async function desligarAssistente(p: {
  numero: string;
  chave: string;
  usuario: { id: string; nome: string };
}): Promise<boolean> {
  return comTrava(p.numero, p.chave, async (tx, atual) => {
    if (!atual || atual.acao === "desligado") return false;
    await tx.insert(interacoes).values({
      leadId: atual.leadId,
      autorId: p.usuario.id,
      tipo: "evento_sistema",
      conteudo: `🤖 ${p.usuario.nome} desligou o assistente nesta conversa do WhatsApp.`,
      metadata: {
        kind: KIND_ASSISTENTE,
        numero: p.numero,
        chave: p.chave,
        acao: "desligado",
        orientacao: atual.orientacao,
      } as never,
    });
    await avisarTela(tx, p.numero, p.chave);
    return true;
  });
}

/**
 * O dono escreveu pelo celular: o assistente sai, a não ser que seja a primeira
 * mensagem de uma conversa que ele acabou de ligar.
 */
export async function pausarSeDonoAssumiu(numero: string, chave: string): Promise<void> {
  const estado = await estadoDaConversa(numero, chave);
  if (estado?.acao !== "ligado") return;
  const msgs = await db
    .select({
      em: whatsappAvulsas.criadoEm,
      direcao: whatsappAvulsas.direcao,
      ecoada: whatsappAvulsas.ecoada,
      autorId: whatsappAvulsas.autorId,
    })
    .from(whatsappAvulsas)
    .where(and(eq(whatsappAvulsas.numero, numero), eq(whatsappAvulsas.chave, chave)))
    .orderBy(desc(whatsappAvulsas.criadoEm))
    .limit(30);
  const conversa = msgs.reverse().map((m) => ({
    em: m.em,
    entrada: m.direcao === "recebida",
    doAssistente: m.direcao === "enviada" && !m.ecoada && !m.autorId,
  }));
  if (abrindoConversa(conversa, estado.em)) return;
  await pausarAssistente(numero, chave, "voce_respondeu");
}

/** O assistente parou sozinho. Null = já não estava ligado (outro processo pausou antes). */
export async function pausarAssistente(
  numero: string,
  chave: string,
  motivo: MotivoPausa,
  nota = "",
): Promise<EstadoAssistente | null> {
  return comTrava(numero, chave, async (tx, atual) => {
    if (atual?.acao !== "ligado") return null;
    await tx.insert(interacoes).values({
      leadId: atual.leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: `🤖 O assistente parou nesta conversa do WhatsApp: ${ROTULO_PAUSA[motivo]}.${nota ? ` ${nota}` : ""}`,
      metadata: {
        kind: KIND_ASSISTENTE,
        automatico: true,
        numero,
        chave,
        acao: "pausado",
        motivo,
        nota: nota || null,
        orientacao: atual.orientacao,
      } as never,
    });
    await avisarTela(tx, numero, chave);
    return atual;
  });
}
