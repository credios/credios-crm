import "server-only";

import { sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { db } from "@/lib/db";
import type { Perfil } from "@/lib/auth/types";

/**
 * Números mostrados no menu e nas abas das áreas "Leads" e "Relatórios":
 * leads sem dono, negociações abertas e possíveis duplicidades de CPF.
 *
 * Uma consulta só, com cache de 60 s, porque o layout do CRM roda em toda
 * navegação. O consultor vê só as negociações dele; "sem dono" e
 * "duplicidades" são do admin (e duplicidades do gerente).
 */
export type ContadoresNav = {
  semDono: number;
  emNegociacao: number;
  duplicidades: number;
};

const ZERADO: ContadoresNav = { semDono: 0, emNegociacao: 0, duplicidades: 0 };

async function buscar(perfil: Perfil, userId: string): Promise<ContadoresNav> {
  const soDele = perfil === "consultor";
  const rows = await db.execute<{
    sem_dono: number;
    em_negociacao: number;
    duplicidades: number;
  }>(sql`
    SELECT
      (SELECT count(*)::int FROM public.leads
        WHERE consultor_id IS NULL
          AND status NOT IN ('fechado', 'perdido', 'desqualificado')) AS sem_dono,
      (SELECT count(*)::int FROM public.leads
        WHERE status = 'em_negociacao'
          AND (${soDele} = false OR consultor_id = ${userId}::uuid)) AS em_negociacao,
      (SELECT count(*)::int FROM public.duplicidades_pendentes
        WHERE resolvido_em IS NULL) AS duplicidades
  `);
  const r = rows[0];
  if (!r) return ZERADO;
  return {
    semDono: perfil === "admin" ? Number(r.sem_dono ?? 0) : 0,
    emNegociacao: Number(r.em_negociacao ?? 0),
    duplicidades:
      perfil === "admin" || perfil === "gerente" ? Number(r.duplicidades ?? 0) : 0,
  };
}

/** Marketing não vê esses números: não precisa nem consultar. */
export async function getContadoresNav(
  perfil: Perfil,
  userId: string,
): Promise<ContadoresNav> {
  if (perfil === "marketing") return ZERADO;
  // Cache por perfil e, para o consultor, por usuário (o número é só dele).
  const chave = perfil === "consultor" ? `consultor:${userId}` : perfil;
  return unstable_cache(() => buscar(perfil, userId), ["nav:contadores", chave], {
    revalidate: 60,
  })().catch(() => ZERADO);
}
