import "server-only";

import { ehIdDoMeta } from "./conexao";

const GRAPH = "https://graph.facebook.com/v23.0";

export type NumeroDaConta = {
  id: string;
  telefone: string | null;
  nome: string | null;
  /** Celular e API ao mesmo tempo: é o que faz o CRM receber as mensagens. */
  ligado: boolean;
};

export type ContaLigada =
  | { ok: true; numeros: NumeroDaConta[] }
  /** `acesso`: falta liberar a conta para o usuário de sistema do CRM no Meta. */
  | { ok: false; motivo: "acesso" | "meta" };

type RespostaDoGraph = { data?: unknown; error?: { code?: number; message?: string } };

async function graph(caminho: string, metodo: "GET" | "POST", token: string) {
  const resp = await fetch(`${GRAPH}/${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await resp.json().catch(() => ({}))) as RespostaDoGraph;
  if (resp.ok && !json.error) return { ok: true as const, json };
  const codigo = json.error?.code ?? 0;
  console.error(`[whatsapp/conexao] ${metodo} recusado:`, resp.status, codigo, json.error?.message?.slice(0, 200));
  // 10, 100 e 200–299: o token não enxerga a conta (ativo não atribuído).
  return { ok: false as const, acesso: codigo === 10 || codigo === 100 || (codigo >= 200 && codigo < 300) };
}

/**
 * Faz o app do CRM receber as mensagens da conta recém-conectada e devolve os
 * números dela. Repetir não tem efeito colateral. Nada é enviado a ninguém.
 */
export async function ligarContaAoCrm(contaId: string): Promise<ContaLigada> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token || !ehIdDoMeta(contaId)) return { ok: false, motivo: "meta" };
  try {
    const assinatura = await graph(`${contaId}/subscribed_apps`, "POST", token);
    if (!assinatura.ok) return { ok: false, motivo: assinatura.acesso ? "acesso" : "meta" };
    const lista = await graph(
      `${contaId}/phone_numbers?fields=id,display_phone_number,verified_name,is_on_biz_app,platform_type`,
      "GET",
      token,
    );
    if (!lista.ok) return { ok: false, motivo: lista.acesso ? "acesso" : "meta" };
    const linhas = (Array.isArray(lista.json.data) ? lista.json.data : []) as Record<string, unknown>[];
    return {
      ok: true,
      numeros: linhas
        .filter((n) => ehIdDoMeta(n.id))
        .map((n) => ({
          id: n.id as string,
          telefone: typeof n.display_phone_number === "string" ? n.display_phone_number : null,
          nome: typeof n.verified_name === "string" ? n.verified_name : null,
          ligado: n.is_on_biz_app === true && n.platform_type === "CLOUD_API",
        })),
    };
  } catch (e) {
    console.error("[whatsapp/conexao] Meta não respondeu:", e);
    return { ok: false, motivo: "meta" };
  }
}
