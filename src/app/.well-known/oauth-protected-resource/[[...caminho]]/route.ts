import { CAMINHO_MCP, clientesDoConector, emissorDoLogin, urlDoCrm } from "@/lib/mcp/acesso";

// Diz ao Claude onde fazer o login do conector (RFC 9728). Não expõe dado: só
// o endereço do conector e o do Supabase Auth, que já é público.

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ caminho?: string[] }> }) {
  const caminho = `/${((await params).caminho ?? []).join("/")}`;
  if (clientesDoConector().length === 0 || (caminho !== "/" && caminho !== CAMINHO_MCP)) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  return Response.json(
    {
      resource: `${urlDoCrm()}${CAMINHO_MCP}`,
      resource_name: "CRM Credios",
      authorization_servers: [emissorDoLogin()],
      bearer_methods_supported: ["header"],
      scopes_supported: ["email"],
    },
    { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } },
  );
}
