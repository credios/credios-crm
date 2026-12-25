import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { leads } from "../../../db/schema";
import { cadenciaDoStatus } from "@/lib/cadencia/config";
import { proximaDataAposExecutar } from "@/lib/cadencia/tipos";
import { startOfDayBrt, todayYmdBrt } from "@/lib/datetime/brt";
import { db } from "@/lib/db";

export { proximaDataAposExecutar };

// Motor da cadência de follow-up. Estado mínimo no lead (passo atual + quando
// vence + contadores); os passos vêm da cadencia_config. Filosofia: o sistema
// decide o próximo passo, o consultor executa em 1 toque — e travar, nunca.

/** Interação (cliente respondeu / consultor agiu fora da Mesa) → o próximo
 *  lembrete da cadência é empurrado pra daqui a N dias, sem mudar de passo. */
const REATIVACAO_DIAS = 2;

const DIA_MS = 24 * 60 * 60 * 1000;

function emDias(dias: number, aPartirDe: Date = new Date()): Date {
  return new Date(aPartirDe.getTime() + dias * DIA_MS);
}

/**
 * Inicia (ou reinicia) a cadência do status do lead. No-op se o status não tem
 * cadência ativa — nesse caso LIMPA o estado (lead saiu de um status com
 * cadência pra um sem).
 */
export async function iniciarCadencia(
  leadId: string,
  statusKey: string,
  opts?: { primeiraEm?: Date },
): Promise<boolean> {
  const [alvo] = await db
    .select({ produto: leads.produto })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  const cad = await cadenciaDoStatus(statusKey, alvo?.produto);
  if (!cad) {
    await encerrarCadencia(leadId);
    return false;
  }
  const agora = new Date();
  let primeira = opts?.primeiraEm ?? emDias(cad.passos[0]!.deltaDias, agora);
  if (!opts?.primeiraEm) {
    // Quem acabou de falar com o cliente e mudou a etapa não é cobrado no mesmo
    // dia: com contato nas últimas 24h, a primeira tarefa é no mínimo amanhã
    // (caso Heron). Quem precisa da tarefa na hora (registro de reunião) manda
    // `primeiraEm`.
    const [l] = await db
      .select({ ultimoContato: leads.ultimoContato })
      .from(leads)
      .where(eq(leads.id, leadId))
      .limit(1);
    if (l?.ultimoContato && agora.getTime() - l.ultimoContato.getTime() < DIA_MS) {
      const amanha = emDias(1, agora);
      if (amanha > primeira) primeira = amanha;
    }
  }
  await db
    .update(leads)
    .set({
      cadenciaPasso: 0,
      cadenciaProximaEm: primeira,
      cadenciaInicioEm: agora,
      cadenciaAdiamentos: 0,
      cadenciaPulos: 0,
    })
    .where(eq(leads.id, leadId));
  return true;
}

export async function encerrarCadencia(leadId: string): Promise<void> {
  await db
    .update(leads)
    .set({ cadenciaPasso: null, cadenciaProximaEm: null, cadenciaInicioEm: null })
    .where(eq(leads.id, leadId));
}

/** Hook de mudança de status (rota de status, desfecho de reunião, decisões). */
export async function aoMudarStatusCadencia(
  leadId: string,
  novoStatus: string,
  opts?: { primeiraEm?: Date },
): Promise<void> {
  try {
    await iniciarCadencia(leadId, novoStatus, opts);
  } catch (e) {
    console.error("[cadencia] aoMudarStatus falhou (não bloqueia):", e);
  }
}

/**
 * Lead recém-criado: a cadência do status "novo" (se o produto tiver uma)
 * começa já. Hoje só condomínio tem — no CGI o 1º contato é da Heloísa/SLA.
 */
export async function aoCriarLeadCadencia(lead: { id: string; status: string }): Promise<void> {
  if (lead.status !== "novo") return;
  await aoMudarStatusCadencia(lead.id, "novo");
}

/**
 * Interação real aconteceu (cliente respondeu no bot, consultor registrou
 * contato fora da Mesa) → conversa viva: empurra o próximo lembrete pra
 * +2 dias (se estava mais perto), sem mudar de passo. A cadência se adapta
 * ao trabalho real em vez de brigar com ele.
 */
export async function reagendarPorInteracao(leadId: string): Promise<void> {
  try {
    await db
      .update(leads)
      .set({
        cadenciaProximaEm: sql`greatest(${leads.cadenciaProximaEm}, now() + interval '${sql.raw(String(REATIVACAO_DIAS))} days')`,
      })
      .where(
        sql`${leads.id} = ${leadId} and ${leads.cadenciaPasso} is not null and ${leads.cadenciaProximaEm} is not null`,
      );
  } catch (e) {
    console.error("[cadencia] reagendar falhou (não bloqueia):", e);
  }
}

type LeadCadencia = {
  id: string;
  status: string;
  produto?: string | null;
  cadenciaPasso: number | null;
  cadenciaInicioEm?: Date | null;
};

/** A tarefa ainda é a mesma que foi lida (ninguém concluiu nem mudou a etapa). */
function mesmaTarefa(lead: LeadCadencia) {
  return and(
    eq(leads.id, lead.id),
    eq(leads.status, lead.status),
    eq(leads.cadenciaPasso, lead.cadenciaPasso!),
    lead.cadenciaInicioEm
      ? sql`date_trunc('milliseconds', ${leads.cadenciaInicioEm}) = ${lead.cadenciaInicioEm.toISOString()}::timestamptz`
      : undefined,
  );
}

/**
 * Avança pro próximo passo (após executar OU pular). Só avança a tarefa que foi
 * lida: dois cliques, duas abas ou o clique mais a cópia do celular contam uma
 * vez. Devolve se avançou.
 */
export async function avancarPasso(
  lead: LeadCadencia,
  motivo: "executou" | "pulou",
): Promise<boolean> {
  const cad = await cadenciaDoStatus(lead.status, lead.produto);
  if (!cad || lead.cadenciaPasso == null) return false;
  const prox = proximaDataAposExecutar(cad.passos, lead.cadenciaPasso);
  let patch: Record<string, unknown>;
  if (prox) {
    patch = { cadenciaPasso: prox.proximoPasso, cadenciaProximaEm: prox.proximaEm };
    if (motivo === "pulou") patch.cadenciaPulos = sql`${leads.cadenciaPulos} + 1`;
  } else if (cad.passos[lead.cadenciaPasso]?.tipo !== "decisao") {
    // Cadência sem passo de decisão no fim (admin pode montar assim): o
    // último passo executado encerra — senão ele voltaria pra Mesa todo dia.
    patch = { cadenciaPasso: null, cadenciaProximaEm: null, cadenciaInicioEm: null };
  } else {
    // A decisão não avança: sai com "Manter", "Adiar" ou "Encerrar".
    return false;
  }
  const mudou = await db
    .update(leads)
    .set(patch)
    .where(mesmaTarefa(lead))
    .returning({ id: leads.id });
  return mudou.length > 0;
}

/**
 * Adia a tarefa atual (contado — visível pro gestor): N dias a partir de hoje,
 * ou o dia que o cliente deu ("o habite-se sai dia 20"). Vence no começo do dia,
 * para já aparecer de manhã.
 */
export async function adiarPasso(
  leadId: string,
  ate: { dias: number } | { dia: string } = { dias: 1 },
): Promise<Date> {
  const inicio =
    "dia" in ate ? startOfDayBrt(ate.dia) : emDias(ate.dias, startOfDayBrt(todayYmdBrt()));
  const quando = new Date(inicio.getTime() + 8 * 60 * 60 * 1000);
  await db
    .update(leads)
    .set({ cadenciaProximaEm: quando, cadenciaAdiamentos: sql`${leads.cadenciaAdiamentos} + 1` })
    .where(and(eq(leads.id, leadId), sql`${leads.cadenciaPasso} is not null`));
  return quando;
}

/** "Manter por mais 7 dias" na última tarefa da etapa. */
export async function manterMaisSete(leadId: string): Promise<void> {
  await db
    .update(leads)
    .set({ cadenciaProximaEm: emDias(7) })
    .where(eq(leads.id, leadId));
}
