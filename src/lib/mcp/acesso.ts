import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { eq, sql } from "drizzle-orm";

import { users as usersTable } from "../../../db/schema";
import type { AppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import { clientesPermitidos, lerToken, motivoDeRecusa } from "@/lib/mcp/regras";

export const CAMINHO_MCP = "/api/mcp";

export function clientesDoConector(): string[] {
  return clientesPermitidos(process.env.MCP_OAUTH_CLIENT_ID);
}

/** Endereço público do CRM, sem barra no fim. */
export function urlDoCrm(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Quem emite o login: o Supabase Auth do projeto. */
export function emissorDoLogin(): string {
  return `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "")}/auth/v1`;
}

// Um cliente por instância: ele guarda as chaves públicas do Supabase e
// valida a assinatura do token sem ir à rede a cada chamada.
let cliente: SupabaseClient | null = null;
function supabase(): SupabaseClient {
  cliente ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
  return cliente;
}

export type Acesso =
  | { ok: true; usuario: AppUser }
  | { ok: false; status: 401 | 403; motivo: string };

const RECUSADO: Acesso = { ok: false, status: 401, motivo: "Login do conector inválido ou vencido." };

/**
 * Resolve o consultor por trás do token do conector. Lê o usuário e a sessão no
 * banco a cada chamada: desativar a pessoa, tirar o perfil ou desconectar o
 * Claude vale na hora, sem esperar o token vencer.
 */
export async function autenticarConector(authorization: string | null): Promise<Acesso> {
  const token = /^Bearer ([^\s]+)$/i.exec(authorization ?? "")?.[1];
  if (!token) return RECUSADO;

  const { data, error } = await supabase()
    .auth.getClaims(token)
    .catch(() => ({ data: null, error: true as const }));
  if (error || !data) return RECUSADO;

  const dados = lerToken(data.claims, { emissor: emissorDoLogin(), clientes: clientesDoConector() });
  if (!dados) return RECUSADO;

  const [row] = await db
    .select({
      id: usersTable.id,
      email: usersTable.email,
      nome: usersTable.nome,
      perfil: usersTable.perfil,
      ativo: usersTable.ativo,
      whatsapp: usersTable.whatsapp,
      moduloParceiros: usersTable.moduloParceiros,
      sessaoAtiva: sql<boolean>`exists (
        select 1 from auth.sessions s
        where s.id = ${dados.sessaoId}::uuid
          and s.user_id = ${dados.usuarioId}::uuid
          and (s.not_after is null or s.not_after > now())
      )`,
      tem2fa: sql<boolean>`exists (
        select 1 from auth.mfa_factors f
        where f.user_id = ${dados.usuarioId}::uuid and f.status = 'verified'
      )`,
    })
    .from(usersTable)
    .where(eq(usersTable.id, dados.usuarioId))
    .limit(1);
  if (!row || !row.sessaoAtiva) return RECUSADO;

  const motivo = motivoDeRecusa(row);
  if (motivo) return { ok: false, status: 403, motivo };

  return {
    ok: true,
    usuario: {
      id: row.id,
      email: row.email,
      nome: row.nome,
      perfil: row.perfil,
      ativo: row.ativo,
      whatsapp: row.whatsapp,
      moduloParceiros: row.moduloParceiros,
      authUser: { id: row.id, email: row.email, user_metadata: {} },
    },
  };
}
