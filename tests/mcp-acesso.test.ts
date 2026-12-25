import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Assinatura do token conferida de verdade: um servidor local faz o papel do
// Supabase Auth e publica a chave pública (ES256, como em produção).

const EU = "00000000-0000-4000-8000-000000000001";
const SESSAO = "00000000-0000-4000-8000-0000000000aa";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => {
  const consulta: Record<string, unknown> = {};
  consulta.from = () => consulta;
  consulta.where = () => consulta;
  consulta.limit = async () => [
    { id: EU, email: "c@x.co", nome: "C", perfil: "consultor", ativo: true, whatsapp: null, moduloParceiros: false, sessaoAtiva: true, tem2fa: false },
  ];
  return { db: { select: () => consulta } };
});

const boa = generateKeyPairSync("ec", { namedCurve: "P-256" });
const outra = generateKeyPairSync("ec", { namedCurve: "P-256" });
let servidor: Server;
let base = "";
let autenticar: (h: string | null) => Promise<{ ok: boolean; status?: number }>;

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(troca: Record<string, unknown> = {}, chave: KeyObject = boa.privateKey, cabecalho = {}) {
  const corpo = `${b64({ alg: "ES256", typ: "JWT", kid: "k1", ...cabecalho })}.${b64({
    iss: `${base}/auth/v1`,
    aud: "authenticated",
    role: "authenticated",
    sub: EU,
    session_id: SESSAO,
    client_id: "claude-1",
    exp: Math.floor(Date.now() / 1000) + 600,
    ...troca,
  })}`;
  return `Bearer ${corpo}.${sign("sha256", Buffer.from(corpo), { key: chave, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

beforeAll(async () => {
  servidor = createServer((req, res) => {
    const jwks = req.url?.startsWith("/auth/v1/.well-known/jwks.json");
    res.writeHead(jwks ? 200 : 401, { "content-type": "application/json" });
    const jwk = { ...boa.publicKey.export({ format: "jwk" }), kid: "k1", alg: "ES256", use: "sig", key_ops: ["verify"] };
    res.end(JSON.stringify(jwks ? { keys: [jwk] } : { msg: "invalid" }));
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", base);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("MCP_OAUTH_CLIENT_ID", "claude-1");
  autenticar = (await import("@/lib/mcp/acesso")).autenticarConector;
});
afterAll(() => {
  servidor.close();
  vi.unstubAllEnvs();
});

describe("assinatura do token do conector", () => {
  it("aceita o token assinado pelo Supabase para o Claude", async () => {
    expect(await autenticar(token())).toMatchObject({ ok: true, usuario: { id: EU, perfil: "consultor" } });
  });

  it("recusa assinatura de outra chave, conteúdo trocado e token vencido", async () => {
    expect(await autenticar(token({}, outra.privateKey))).toMatchObject({ ok: false, status: 401 });
    const [cab, , ass] = token().split(".");
    expect(await autenticar(`${cab}.${b64({ sub: EU, client_id: "claude-1" })}.${ass}`)).toMatchObject({ ok: false });
    expect(await autenticar(token({ exp: Math.floor(Date.now() / 1000) - 60 }))).toMatchObject({ ok: false });
  });

  it("recusa token sem assinatura, login comum e cabeçalho torto", async () => {
    expect(await autenticar(token({}, boa.privateKey, { alg: "none" }))).toMatchObject({ ok: false });
    expect(await autenticar(token({ client_id: undefined }))).toMatchObject({ ok: false });
    for (const h of [null, "", "Bearer", "Basic abc", "Bearer a b"]) {
      expect(await autenticar(h), String(h)).toMatchObject({ ok: false, status: 401 });
    }
  });
});
