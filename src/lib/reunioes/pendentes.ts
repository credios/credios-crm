import "server-only";

import { and, asc, eq, gt, gte, inArray, lte, notInArray } from "drizzle-orm";

import { leads, reunioes, users } from "../../../db/schema";
import type { AppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import { SYSTEM_TERMINAL_KEYS } from "@/lib/status/canonical";

import {
  FOLGA_OUTRA_REUNIAO_MIN,
  INICIO_OBRIGATORIO,
  momentoDaTrava,
  nivelDaPendencia,
  outraReuniaoPerto,
  progressoAteATrava,
  quandoFalado,
  travaLigada,
  type PendenciaReuniao,
} from "./desfecho";

/** Reunião que terminou, é da regra nova, o lead segue em andamento e ninguém registrou. */
const pendente = (agora: Date) =>
  and(
    eq(reunioes.status, "agendada"),
    gte(reunioes.inicio, INICIO_OBRIGATORIO),
    lte(reunioes.fim, agora),
    eq(leads.produto, "CGI"),
    notInArray(leads.status, [...SYSTEM_TERMINAL_KEYS]),
  );

const COLUNAS = {
  reuniaoId: reunioes.id,
  inicio: reunioes.inicio,
  fim: reunioes.fim,
  consultorId: reunioes.consultorId,
  consultorNome: users.nome,
  consultorAtivo: users.ativo,
  leadId: leads.id,
  leadConsultorId: leads.consultorId,
  leadNome: leads.nome,
  leadWhatsapp: leads.whatsapp,
};
type Linha = {
  reuniaoId: string;
  inicio: Date;
  fim: Date;
  consultorId: string | null;
  consultorNome: string | null;
  consultorAtivo: boolean | null;
  leadId: string;
  leadConsultorId: string | null;
  leadNome: string;
  leadWhatsapp: string | null;
};

type Quem = Pick<AppUser, "id" | "perfil">;
const ehGestao = (u: Quem) => u.perfil === "admin" || u.perfil === "gerente";

function paraTela(r: Linha, user: Quem, agora: Date): PendenciaReuniao {
  return {
    reuniaoId: r.reuniaoId,
    leadId: r.leadId,
    leadNome: r.leadNome,
    leadWhatsapp: r.leadWhatsapp,
    inicio: r.inicio.toISOString(),
    fim: r.fim.toISOString(),
    quando: quandoFalado(r.inicio, agora),
    nivel: nivelDaPendencia(r.fim, agora),
    travaQuando: quandoFalado(momentoDaTrava(r.fim), agora),
    progresso: progressoAteATrava(r.fim, agora),
    minha: r.consultorId === user.id,
    abreFicha: ehGestao(user) || r.leadConsultorId === user.id,
    consultorNome: r.consultorNome?.split(/\s+/)[0] ?? null,
  };
}

export type PendenciasDaTela = {
  /** Mais antiga primeiro. Admin e gerente recebem também as da equipe. */
  itens: PendenciaReuniao[];
  /** Reunião em curso ou começando: nada cobre a tela agora. */
  outraReuniaoPerto: boolean;
  trava: boolean;
};

export async function pendenciasDaTela(
  user: Quem,
  agora: Date = new Date(),
): Promise<PendenciasDaTela> {
  const vazio = { itens: [], outraReuniaoPerto: false, trava: travaLigada() };
  if (user.perfil === "marketing") return vazio;
  const equipe = ehGestao(user);
  const linhas = await db
    .select(COLUNAS)
    .from(reunioes)
    .innerJoin(leads, eq(leads.id, reunioes.leadId))
    .leftJoin(users, eq(users.id, reunioes.consultorId))
    .where(and(pendente(agora), equipe ? undefined : eq(reunioes.consultorId, user.id)))
    .orderBy(asc(reunioes.fim))
    .limit(50);
  const itens = linhas.map((r) => paraTela(r, user, agora));
  if (!itens.some((i) => i.minha)) return { ...vazio, itens };

  const proximas = await db
    .select({ inicio: reunioes.inicio, fim: reunioes.fim })
    .from(reunioes)
    .where(
      and(
        eq(reunioes.consultorId, user.id),
        eq(reunioes.status, "agendada"),
        gt(reunioes.fim, agora),
        lte(reunioes.inicio, new Date(agora.getTime() + FOLGA_OUTRA_REUNIAO_MIN * 60_000)),
      ),
    )
    .limit(5);
  return { itens, outraReuniaoPerto: outraReuniaoPerto(proximas, agora), trava: travaLigada() };
}

/**
 * O lead está congelado? Mudar a etapa ou encerrar espera o registro da reunião.
 * Admin e gerente passam quando a reunião é de outra pessoa (não sabem como foi),
 * e qualquer um passa quando quem esteve nela já saiu da equipe.
 * Falha de leitura nunca congela.
 */
export async function reuniaoQueCongela(
  leadId: string,
  user: Quem,
  agora: Date = new Date(),
): Promise<PendenciaReuniao | null> {
  if (!travaLigada()) return null;
  try {
    const [r] = await db
      .select(COLUNAS)
      .from(reunioes)
      .innerJoin(leads, eq(leads.id, reunioes.leadId))
      .leftJoin(users, eq(users.id, reunioes.consultorId))
      .where(and(pendente(agora), eq(reunioes.leadId, leadId)))
      .orderBy(asc(reunioes.fim))
      .limit(1);
    if (!r) return null;
    const deOutro = r.consultorId !== user.id;
    if (deOutro && (ehGestao(user) || !r.consultorAtivo)) return null;
    return paraTela(r, user, agora);
  } catch (e) {
    console.error("[reunioes] conferência do congelamento falhou:", e);
    return null;
  }
}

/**
 * Destes leads, quais têm reunião esperando registro? O encerramento automático
 * pula esses: encerrar apagaria a cobrança sem ninguém contar como foi.
 */
export async function leadsComReuniaoSemRegistro(ids: string[], agora: Date = new Date()): Promise<Set<string>> {
  if (ids.length === 0 || !travaLigada()) return new Set();
  const linhas = await db
    .select({ id: leads.id })
    .from(reunioes)
    .innerJoin(leads, eq(leads.id, reunioes.leadId))
    .innerJoin(users, and(eq(users.id, reunioes.consultorId), eq(users.ativo, true)))
    .where(and(pendente(agora), inArray(leads.id, ids)));
  return new Set(linhas.map((l) => l.id));
}

/** Corpo do 409 que faz a tela abrir o registro da reunião. */
export function corpoCongelado(p: PendenciaReuniao) {
  return {
    error: `Antes de mudar a etapa, registre como foi a reunião de ${p.quando}.`,
    code: "reuniao_sem_registro" as const,
    reuniao: p,
  };
}
