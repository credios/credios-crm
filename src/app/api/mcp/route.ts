import { createMcpHandler } from "@modelcontextprotocol/server";

import type { AppUser } from "@/lib/auth/get-app-user";
import { autenticarConector, clientesDoConector, urlDoCrm } from "@/lib/mcp/acesso";
import { criarServidor } from "@/lib/mcp/servidor";
import { clientIp, rateLimit } from "@/lib/rate-limit";

// Conector do Claude (MCP), só leitura. Público no proxy: quem barra é o Bearer
// conferido aqui em toda chamada. Sem MCP_OAUTH_CLIENT_ID, responde 404.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UM_MINUTO = 60_000;

function erro(status: number, codigo: string, descricao: string, extra?: HeadersInit) {
  return Response.json(
    { error: codigo, error_description: descricao },
    { status, headers: { "Cache-Control": "no-store", ...extra } },
  );
}

/** 401 no formato que faz o Claude abrir a tela de login. */
function pedirLogin(descricao: string) {
  const metadados = `${urlDoCrm()}/.well-known/oauth-protected-resource/api/mcp`;
  return erro(401, "invalid_token", descricao, {
    "WWW-Authenticate": `Bearer error="invalid_token", resource_metadata="${metadados}"`,
  });
}

async function atender(request: Request): Promise<Response> {
  if (clientesDoConector().length === 0) return erro(404, "not_found", "Conector desligado.");
  if (!rateLimit(`mcp-ip:${clientIp(request.headers)}`, 300, UM_MINUTO)) {
    return erro(429, "rate_limited", "Muitas consultas seguidas. Aguarde um minuto.", { "Retry-After": "60" });
  }

  let usuario: AppUser;
  try {
    const acesso = await autenticarConector(request.headers.get("authorization"));
    if (!acesso.ok) {
      return acesso.status === 401 ? pedirLogin(acesso.motivo) : erro(403, "access_denied", acesso.motivo);
    }
    usuario = acesso.usuario;
  } catch (e) {
    console.error("[mcp] falha ao conferir o acesso:", e);
    return erro(503, "temporarily_unavailable", "CRM indisponível agora. Tente de novo em instantes.");
  }

  if (!rateLimit(`mcp:${usuario.id}`, 60, UM_MINUTO)) {
    return erro(429, "rate_limited", "Muitas consultas seguidas. Aguarde um minuto.", { "Retry-After": "60" });
  }

  // Um servidor por chamada, preso ao usuário do token: nada é compartilhado
  // entre consultores.
  const handler = createMcpHandler(() => criarServidor(usuario), {
    onerror: (e) => console.error("[mcp]", e.message),
  });
  const resposta = await handler.fetch(request);
  resposta.headers.set("Cache-Control", "no-store");
  return resposta;
}

export { atender as DELETE, atender as GET, atender as POST };
