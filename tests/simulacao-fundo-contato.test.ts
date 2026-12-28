import { beforeEach, describe, expect, it, vi } from "vitest";

// O PDF da simulação do fundo vai ao cliente: o contato é o número de TRABALHO
// de quem gerou, nunca o do cadastro (`users.whatsapp`), que pode ser pessoal.

const PESSOAL = "+5511988887777";
const usuario = vi.fn();
const render = vi.fn(async (sim: unknown) => (void sim, new Uint8Array([37, 80, 68, 70])));
const produto = { atual: "CGI" };

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));
vi.mock("@/lib/auth/get-app-user", () => ({ getAppUser: usuario }));
vi.mock("@/lib/audit", () => ({ logAction: vi.fn(), extractRequestMeta: vi.fn(() => ({})) }));
vi.mock("@/lib/condominio/persist", () => ({ buscarCondominio: vi.fn(async () => null) }));
vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [{ id: "l1", nome: "Marina Teste", consultorId: "u1", produto: produto.atual }],
        }),
      }),
    }),
    insert: () => ({ values: async () => undefined }),
  },
}));
vi.mock("@/lib/simulador/fundo-pdf", () => ({
  renderSimulacaoFundoPdf: render,
  nomeArquivoSimulacaoFundo: () => "teste.pdf",
}));

const { POST } = await import("@/app/api/leads/[id]/simulacao-fundo/route");

async function contatoNoPdf(email: string) {
  usuario.mockResolvedValue({ id: "u1", nome: "Pessoa Teste", email, whatsapp: PESSOAL, perfil: "admin", ativo: true });
  const pedido = new Request("http://localhost/api/leads/l1/simulacao-fundo", {
    method: "POST",
    body: JSON.stringify({ valorCredito: 500_000, prazos: [{ meses: 60, taxaAm: 2.3 }], indexacao: "pre", iof: "PF" }),
  });
  const r = await POST(pedido as never, { params: Promise.resolve({ id: "l1" }) });
  expect(r.status).toBe(200);
  const sim = render.mock.calls.at(-1)![0] as {
    iof: string;
    contato: { nome: string; email: string; whatsapp: string | null };
  };
  // O pedido traz IOF nos dois casos; o condomínio não paga.
  expect(sim.iof).toBe(produto.atual === "CONDOMINIO" ? "nenhum" : "PF");
  expect(JSON.stringify(sim)).not.toContain("88887777");
  return sim.contato;
}

beforeEach(() => {
  render.mockClear();
  produto.atual = "CGI";
});

describe("contato na simulação do fundo", () => {
  it.each(["CGI", "CONDOMINIO"])("%s: sai o número de trabalho de quem gerou", async (p) => {
    produto.atual = p;
    expect((await contatoNoPdf("rodrigo@credios.com.br")).whatsapp).toBe("+5547933852630");
    expect((await contatoNoPdf("gabriel.meirelles@credios.com.br")).whatsapp).toBe("+5547933894166");
  });

  it("quem não tem número de trabalho: sai só o e-mail", async () => {
    expect(await contatoNoPdf("outra@credios.com.br")).toEqual({
      nome: "Pessoa Teste",
      email: "outra@credios.com.br",
      whatsapp: null,
    });
  });
});
