"use server";

import { redirect } from "next/navigation";

import { voltaPermitida } from "@/lib/mcp/regras";
import { createClient } from "@/lib/supabase/server";

import { lerPedido } from "./autorizacao";

export async function decidirAutorizacao(formData: FormData): Promise<void> {
  const id = String(formData.get("authorization_id") ?? "");
  const autorizar = formData.get("decisao") === "autorizar";
  const aqui = `/oauth/consent?authorization_id=${encodeURIComponent(id)}`;

  const pedido = await lerPedido(id);
  if (pedido.tipo === "ja-autorizado") redirect(pedido.voltarPara);
  // A página refaz a mesma leitura e mostra o motivo.
  if (pedido.tipo === "recusado") redirect(aqui);

  const supabase = await createClient();
  const { data, error } = autorizar
    ? await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
  if (error || !data || !voltaPermitida(data.redirect_url)) {
    console.error("[mcp] autorização do conector falhou:", error?.message ?? "endereço de volta recusado");
    redirect(`${aqui}&erro=1`);
  }
  redirect(data.redirect_url);
}
