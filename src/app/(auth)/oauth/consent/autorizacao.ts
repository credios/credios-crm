import "server-only";

import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";

import { users as usersTable } from "../../../../../db/schema";
import { getAppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import { clientesDoConector } from "@/lib/mcp/acesso";
import { motivoDeRecusa, voltaPermitida } from "@/lib/mcp/regras";
import { createClient } from "@/lib/supabase/server";

const PEDIDO_INVALIDO =
  "Esta solicitação de conexão não vale mais. Volte ao Claude e clique em conectar de novo.";

export type Pedido =
  | { tipo: "recusado"; motivo: string }
  | { tipo: "ja-autorizado"; voltarPara: string }
  | { tipo: "pendente"; id: string; nome: string; email: string };

/**
 * Lê o pedido de conexão do Claude e confere quem está logado. Usado pela
 * página e de novo no clique: entre um e outro o acesso pode ter mudado.
 */
export async function lerPedido(id: string | undefined): Promise<Pedido> {
  if (!id || !/^[\w-]{8,128}$/.test(id) || clientesDoConector().length === 0) {
    return { tipo: "recusado", motivo: PEDIDO_INVALIDO };
  }
  const aqui = `/oauth/consent?authorization_id=${encodeURIComponent(id)}`;

  const user = await getAppUser();
  if (!user) redirect(`/login?redirectTo=${encodeURIComponent(aqui)}`);

  const [{ tem2fa } = { tem2fa: true }] = await db
    .select({
      tem2fa: sql<boolean>`exists (
        select 1 from auth.mfa_factors f
        where f.user_id = ${user.id}::uuid and f.status = 'verified'
      )`,
    })
    .from(usersTable)
    .where(eq(usersTable.id, user.id))
    .limit(1);
  const motivo = motivoDeRecusa({ ...user, tem2fa });
  if (motivo) return { tipo: "recusado", motivo };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error || !data) return { tipo: "recusado", motivo: PEDIDO_INVALIDO };

  // Já autorizou antes: o Supabase devolve direto o endereço de volta.
  if ("redirect_url" in data) {
    return voltaPermitida(data.redirect_url)
      ? { tipo: "ja-autorizado", voltarPara: data.redirect_url }
      : { tipo: "recusado", motivo: PEDIDO_INVALIDO };
  }
  if (!clientesDoConector().includes(data.client.id) || !voltaPermitida(data.redirect_uri)) {
    return { tipo: "recusado", motivo: "Só o conector do Claude cadastrado pela Credios pode ser autorizado." };
  }
  return { tipo: "pendente", id, nome: user.nome, email: user.email };
}
