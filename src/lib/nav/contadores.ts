import "server-only";

import { sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { db } from "@/lib/db";
import type { Perfil } from "@/lib/auth/types";
import { alertasDeParceiros, escopoDoUsuario } from "@/lib/parceiros/alertas";
import { contarEsperandoPorNumero } from "@/lib/whatsapp/inbox/consultas";

/**
 * Números mostrados no menu e nas abas das áreas "Leads" e "Relatórios":
 * leads sem dono, negociações abertas, possíveis duplicidades de CPF e
 * conversas do WhatsApp esperando resposta.
 *
 * Uma consulta só, com cache de 60 s, porque o layout do CRM roda em toda
 * navegação. O consultor vê só as negociações dele; "sem dono" e
 * "duplicidades" são do admin (e duplicidades do gerente).
 */
export type ContadoresNav = {
  semDono: number;
  emNegociacao: number;
  duplicidades: number;
  /** Parceiros com algo pedindo ação ("Precisa de você"). */
  parceiros: number;
  /** Conversas do WhatsApp esperando resposta (só admin; caixa de entrada). */
  whatsapp: number;
};

export const ZERADO: ContadoresNav = {
  semDono: 0,
  emNegociacao: 0,
  duplicidades: 0,
  parceiros: 0,
  whatsapp: 0,
};

async function contarParceiros(perfil: Perfil, userId: string, modulo: boolean): Promise<number> {
  const comModulo = perfil === "admin" || perfil === "gerente" || (modulo && perfil !== "marketing");
  if (!comModulo) return 0;
  const alertas = await alertasDeParceiros(escopoDoUsuario({ id: userId, perfil })).catch(() => []);
  // Por endereço: quem ainda não tem cadastro não tem parceiroId, mas tem a própria conversa.
  return new Set(alertas.map((a) => a.href)).size;
}

async function buscar(perfil: Perfil, userId: string, modulo: boolean): Promise<ContadoresNav> {
  const parceirosAtencao = contarParceiros(perfil, userId, modulo);
  // Falha no contador do WhatsApp não derruba os outros números do menu.
  const whatsappEsperando =
    perfil === "admin"
      ? contarEsperandoPorNumero()
          .then((r) => r.total)
          .catch((e) => {
            console.error("[nav] contador do WhatsApp falhou:", e);
            return 0;
          })
      : Promise.resolve(0);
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
  if (!r) return { ...ZERADO, parceiros: await parceirosAtencao, whatsapp: await whatsappEsperando };
  return {
    parceiros: await parceirosAtencao,
    semDono: perfil === "admin" ? Number(r.sem_dono ?? 0) : 0,
    emNegociacao: Number(r.em_negociacao ?? 0),
    duplicidades:
      perfil === "admin" || perfil === "gerente" ? Number(r.duplicidades ?? 0) : 0,
    whatsapp: await whatsappEsperando,
  };
}

/** Marketing não vê esses números: não precisa nem consultar. */
export async function getContadoresNav(
  perfil: Perfil,
  userId: string,
  moduloParceiros = false,
): Promise<ContadoresNav> {
  if (perfil === "marketing") return ZERADO;
  // Cache por perfil e, para o consultor, por usuário (o número é só dele).
  const chave = perfil === "consultor" ? `consultor:${userId}:${moduloParceiros ? 1 : 0}` : perfil;
  return unstable_cache(() => buscar(perfil, userId, moduloParceiros), ["nav:contadores:v2", chave], {
    revalidate: 60,
  })().catch(() => ZERADO);
}
