// Botão "Aplicar correção (÷1000)" da ficha: nunca troca um valor já corrigido.
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  lead: {} as Record<string, unknown>,
  gravado: null as Record<string, unknown> | null,
  eventos: [] as string[],
  outroChegouAntes: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}));
vi.mock("@/lib/auth/get-app-user", () => ({
  getAppUser: async () => ({ id: "u1", nome: "Gerente", perfil: "gerente", ativo: true }),
}));
vi.mock("@/lib/audit", () => ({ logAction: vi.fn(), extractRequestMeta: vi.fn() }));
vi.mock("@/lib/capi/liberar", () => ({ liberarLeadSegurado: vi.fn() }));
vi.mock("@/lib/db", () => {
  const tx = {
    update: () => ({
      set: (v: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => {
            if (estado.outroChegouAntes) return [];
            estado.gravado = v;
            return [{ id: "l1" }];
          },
        }),
      }),
    }),
    insert: () => ({
      values: async (v: { conteudo: string }) => {
        estado.eventos.push(v.conteudo);
      },
    }),
  };
  return {
    db: {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [estado.lead] }) }) }),
      transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    },
  };
});

import { NextRequest } from "next/server";

import { POST } from "@/app/api/leads/[id]/revisar-valores/route";
import { detectarValoresSuspeitos } from "@/lib/leads/valores-suspeitos";

const enviar = (acao: string) =>
  POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ acao }) }), {
    params: Promise.resolve({ id: "l1" }),
  });

beforeEach(() => {
  estado.gravado = null;
  estado.eventos = [];
  estado.outroChegouAntes = false;
  estado.lead = {
    id: "l1",
    rendaMensalCentavos: 1_500_000_000,
    valorImovelCentavos: 4_000_000_000,
    saldoDevedorCentavos: null,
    valorCreditoCentavos: 25_000_000,
    valoresSuspeitos: detectarValoresSuspeitos({ rendaMensal: 15_000_000, valorImovel: 40_000_000 }),
    valoresRevisadoEm: null,
  };
});

describe("revisar valores", () => {
  it("nada corrigido ainda: divide os dois, como sempre", async () => {
    expect((await enviar("aceitar")).status).toBe(200);
    expect(estado.gravado).toMatchObject({ rendaMensalCentavos: 1_500_000, valorImovelCentavos: 4_000_000 });
  });

  it("imóvel já corrigido: só a renda é dividida", async () => {
    estado.lead.valorImovelCentavos = 42_000_000;
    expect((await enviar("aceitar")).status).toBe(200);
    expect(estado.gravado).toMatchObject({ rendaMensalCentavos: 1_500_000 });
    expect(estado.gravado).not.toHaveProperty("valorImovelCentavos");
    expect(estado.eventos[0]).not.toContain("imóvel");
  });

  it("tudo já corrigido (página aberta antes): recusa e não grava", async () => {
    estado.lead.valorImovelCentavos = 42_000_000;
    estado.lead.rendaMensalCentavos = 1_500_000;
    expect((await enviar("aceitar")).status).toBe(409);
    expect(estado.gravado).toBeNull();
    expect(estado.eventos).toEqual([]);
  });

  it("alguém corrigiu no mesmo instante: vale quem chegou antes", async () => {
    estado.outroChegouAntes = true;
    expect((await enviar("aceitar")).status).toBe(409);
    expect(estado.eventos).toEqual([]);
  });
});
