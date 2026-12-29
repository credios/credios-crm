import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { getTableColumns } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { leads as leadsTable } from "../db/schema";

const RAIZ = path.resolve(__dirname, "..");
const ler = (p: string) => readFileSync(path.join(RAIZ, p), "utf8");
const EU = "00000000-0000-4000-8000-000000000001";
const SESSAO = "00000000-0000-4000-8000-0000000000aa";
const LEAD = "00000000-0000-4000-8000-0000000000b1";
const URL_MCP = "https://crm.credios.com.br/api/mcp";

const estado = vi.hoisted(() => ({
  claims: null as Record<string, unknown> | null,
  linhas: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getClaims: async () =>
        estado.claims ? { data: { claims: estado.claims }, error: null } : { data: null, error: new Error("x") },
    },
  }),
}));
vi.mock("@/lib/db", () => {
  const consulta: Record<string, unknown> = {};
  for (const m of ["from", "where", "leftJoin", "orderBy"]) consulta[m] = () => consulta;
  consulta.limit = async () => estado.linhas;
  return { db: { select: () => consulta } };
});
const consultas = vi.hoisted(() => ({ ficha: vi.fn() }));
vi.mock("@/lib/mcp/consultas", async () => {
  class ErroDoConector extends Error {}
  return {
    ErroDoConector,
    minhaMesa: vi.fn(async () => ({ agora: { total: 1 } })),
    buscarLeads: vi.fn(async () => ({ total: 0, leads: [] })),
    fichaDoLead: consultas.ficha,
    historicoDoLead: vi.fn(async () => ({ itens: [] })),
    conversasDoWhatsapp: vi.fn(async () => ({ total: 0, conversas: [] })),
    minhasReunioes: vi.fn(async () => ({ total: 0, reunioes: [] })),
  };
});

const { GET, POST } = await import("@/app/api/mcp/route");
const consultasMock = await import("@/lib/mcp/consultas");

const consultor = {
  id: EU,
  email: "c@credios.com.br",
  nome: "Consultor",
  perfil: "consultor",
  ativo: true,
  whatsapp: null,
  moduloParceiros: false,
  sessaoAtiva: true,
  tem2fa: false,
};

function chamar(corpo: unknown, comToken = true) {
  return POST(
    new Request(URL_MCP, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        ...(comToken ? { authorization: "Bearer token-de-teste" } : {}),
      },
      body: JSON.stringify(corpo),
    }),
  );
}
/** A resposta vem em JSON ou como um único evento SSE, conforme a versão do cliente. */
async function lerRpc(r: Response) {
  const texto = await r.text();
  return JSON.parse(/^data: (.+)$/m.exec(texto)?.[1] ?? texto);
}
const rpc = (method: string, params: unknown = {}) => ({ jsonrpc: "2.0", id: 1, method, params });

beforeEach(() => {
  vi.stubEnv("MCP_OAUTH_CLIENT_ID", "claude-1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://crm.credios.com.br");
  estado.claims = {
    iss: "https://x.supabase.co/auth/v1",
    role: "authenticated",
    client_id: "claude-1",
    sub: EU,
    session_id: SESSAO,
    exp: 2_000_000_000,
  };
  estado.linhas = [consultor];
  consultas.ficha.mockReset();
});

describe("/api/mcp — porta", () => {
  it("desligado sem MCP_OAUTH_CLIENT_ID", async () => {
    vi.stubEnv("MCP_OAUTH_CLIENT_ID", "");
    expect((await chamar(rpc("tools/list"))).status).toBe(404);
  });

  it("sem token ou com token recusado: 401 que leva ao login", async () => {
    const sem = await chamar(rpc("tools/list"), false);
    expect(sem.status).toBe(401);
    expect(sem.headers.get("www-authenticate")).toContain(
      'resource_metadata="https://crm.credios.com.br/.well-known/oauth-protected-resource/api/mcp"',
    );
    estado.claims = null;
    expect((await chamar(rpc("tools/list"))).status).toBe(401);
  });

  it("login comum do CRM não abre o conector", async () => {
    delete estado.claims!.client_id;
    expect((await chamar(rpc("tools/list"))).status).toBe(401);
  });

  it("conexão desfeita no Supabase para de valer na hora", async () => {
    estado.linhas = [{ ...consultor, sessaoAtiva: false }];
    expect((await chamar(rpc("tools/list"))).status).toBe(401);
  });

  it("outros perfis, inativo e quem tem 2FA: 403", async () => {
    for (const troca of [{ perfil: "admin" }, { perfil: "gerente" }, { perfil: "marketing" }, { ativo: false }, { tem2fa: true }]) {
      estado.linhas = [{ ...consultor, ...troca }];
      expect((await chamar(rpc("tools/list"))).status, JSON.stringify(troca)).toBe(403);
    }
  });

  it("GET autenticado não abre canal", async () => {
    const r = await GET(new Request(URL_MCP, { headers: { authorization: "Bearer t" } }));
    expect(r.status).toBe(405);
  });
});

describe("/api/mcp — ferramentas", () => {
  it("inicia e lista seis ferramentas, todas marcadas como só leitura", async () => {
    const ini = await chamar(
      rpc("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "teste", version: "1" },
      }),
    );
    expect(ini.status).toBe(200);
    expect(ini.headers.get("cache-control")).toBe("no-store");
    expect((await lerRpc(ini)).result.instructions).toMatch(/só lê/);

    const { result } = await lerRpc(await chamar(rpc("tools/list")));
    expect(result.tools.map((t: { name: string }) => t.name).sort()).toEqual([
      "buscar_leads",
      "conversas_do_whatsapp",
      "ficha_do_lead",
      "historico_do_lead",
      "minha_mesa",
      "minhas_reunioes",
    ]);
    for (const t of result.tools) {
      expect(t.annotations, t.name).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    }
  });

  it("consulta sempre com o usuário do token", async () => {
    consultas.ficha.mockResolvedValue({ nome: "Ana" });
    const r = await lerRpc(await chamar(rpc("tools/call", { name: "ficha_do_lead", arguments: { lead_id: LEAD } })));
    expect(JSON.parse(r.result.content[0].text)).toEqual({ nome: "Ana" });
    expect(consultas.ficha).toHaveBeenCalledWith(expect.objectContaining({ id: EU, perfil: "consultor" }), LEAD);
  });

  it("lead_id inválido nem chega ao banco", async () => {
    const r = await lerRpc(
      await chamar(rpc("tools/call", { name: "ficha_do_lead", arguments: { lead_id: "x' or 1=1" } })),
    );
    expect(r.error ?? r.result.isError).toBeTruthy();
    expect(consultas.ficha).not.toHaveBeenCalled();
  });

  it("erro do banco não vaza; erro conhecido é repassado", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const pedir = async () =>
      (await lerRpc(await chamar(rpc("tools/call", { name: "ficha_do_lead", arguments: { lead_id: LEAD } })))).result;
    consultas.ficha.mockRejectedValueOnce(new Error("select cpf from leads where nome = 'Ana'"));
    const interno = await pedir();
    expect(interno.isError).toBe(true);
    expect(interno.content[0].text).not.toMatch(/cpf|Ana|select/);
    consultas.ficha.mockRejectedValueOnce(new consultasMock.ErroDoConector("Lead não encontrado entre os seus leads."));
    expect((await pedir()).content[0].text).toBe("Lead não encontrado entre os seus leads.");
    log.mockRestore();
  });
});

describe("conector só lê e não toca no que é restrito", () => {
  const arquivos = [
    ...readdirSync(path.join(RAIZ, "src/lib/mcp")).map((f) => `src/lib/mcp/${f}`),
    "src/app/api/mcp/route.ts",
    "src/app/.well-known/oauth-protected-resource/[[...caminho]]/route.ts",
  ];
  const reaproveitados = [
    "src/lib/leads/list-leads.ts",
    "src/lib/leads/busca.ts",
    "src/lib/minha-mesa/queries.ts",
    "src/lib/status/queries.ts",
    "src/lib/cadencia/config.ts",
  ];

  it("nenhuma gravação, nem auditoria", () => {
    for (const a of [...arquivos, ...reaproveitados]) {
      const fonte = ler(a);
      expect(fonte, a).not.toMatch(/\bdb\s*\.\s*(insert|update|delete|transaction|execute)\b/);
      expect(fonte, a).not.toMatch(/\.(insert|update|delete)\(\s*\w+(Table|s)\b/);
      expect(fonte, a).not.toMatch(/logAction|audit_log|auditLog/);
    }
  });

  it("as consultas da caixa do WhatsApp usadas aqui só leem", () => {
    // Elas usam db.execute com SQL escrito: o que não pode aparecer é o comando.
    const fonte = ler("src/lib/whatsapp/inbox/consultas.ts");
    expect(fonte).not.toMatch(/\bdb\s*\.\s*(insert|update|delete|transaction)\b/);
    expect(fonte).not.toMatch(/\b(INSERT\s+INTO|DELETE\s+FROM|UPDATE\s+public\.|TRUNCATE)\b/i);
  });

  it("nenhuma coluna restrita é lida nas consultas do conector", () => {
    const fonte = ler("src/lib/mcp/consultas.ts");
    const restritas = Object.keys(getTableColumns(leadsTable)).filter((c) =>
      /cpf|cnpj|score|cadastroPf|bancoAprovador|valorLiberado|comissao|rawPayload|dataFechamento/i.test(c),
    );
    // Garante que o teste acompanha o schema (se renomear, ele acusa).
    expect(restritas).toEqual(
      expect.arrayContaining(["cpf", "conjugeCpf", "bancoAprovador", "valorLiberadoCentavos", "comissaoCentavos", "rawPayload", "cadastroPf"]),
    );
    for (const c of restritas) expect(fonte, c).not.toMatch(new RegExp(`\\.${c}\\b`));
    expect(fonte).not.toMatch(/sindicoCpf/);
    // Nada de "select *": coluna nova não pode aparecer sozinha.
    expect(fonte).not.toMatch(/\.select\(\s*\)/);
  });
});
