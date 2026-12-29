import { beforeEach, describe, expect, it, vi } from "vitest";

import { SIMULACAO_FAIXA_DEFAULTS } from "@/lib/simulador/faixa-config";

// O PDF do botão "Gerar proposta" é remontado pelo número dela: mesma taxa,
// mesmo valor e mesma data de quando foi gerada, com o contato de quem atende.

const selects: unknown[][] = [];
function chain(result: unknown) {
  const p = Promise.resolve(result);
  const proxy: unknown = new Proxy(function () {}, {
    get: (_t, k) => (k === "then" ? p.then.bind(p) : () => proxy),
    apply: () => proxy,
  });
  return proxy;
}
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: { select: vi.fn(() => chain(selects.shift() ?? [])) } }));
const config = vi.fn();
vi.mock("@/lib/simulador/config", () => ({ getSimulacaoConfig: config }));

const { propostaDoLead } = await import("@/lib/simulador/proposta-do-lead");

type User = Parameters<typeof propostaDoLead>[0];
const consultor = {
  id: "u1",
  nome: "Rodrigo Teste",
  email: "rodrigo@credios.com.br",
  perfil: "consultor",
  ativo: true,
} as unknown as User;
const lead = { nome: "Marina Teste", cpf: null, tipoPessoa: null, produto: "CGI", consultorId: "u1" };
const evento = {
  criadoEm: new Date("2026-12-20T15:00:00Z"),
  metadata: {
    credit_amount: 300_000,
    property_value: 900_000,
    indexation: "pos",
    taxa_min_am: 1.09,
    taxa_max_am: 1.59,
    prazos: [60, 120, 180, 240],
    prazo_destaque: 240,
    validade_dias: 30,
    renda_pct: 30,
    seguros: { mipPctMes: 0.02, dfiPctMes: 0.01 },
  },
};
const NUMERO = "HE-2026-0427";

beforeEach(() => {
  selects.length = 0;
  config.mockResolvedValue(SIMULACAO_FAIXA_DEFAULTS);
});

describe("propostaDoLead", () => {
  it("mantém taxa, prazos, seguros e data mesmo se a configuração mudar depois", async () => {
    config.mockResolvedValue({
      ...SIMULACAO_FAIXA_DEFAULTS,
      pos: { taxaMinAm: 1.29, taxaMaxAm: 1.89 },
      prazos: [36, 120, 240],
      prazoDestaque: 120,
      validadeDias: 5,
      comprometimentoRendaPct: 20,
      seguros: { mipPctMes: 0, dfiPctMes: 0 },
    });
    selects.push([lead], [evento]);
    const p = await propostaDoLead(consultor, "l1", NUMERO);
    if (!p.ok) throw new Error("devia montar");
    expect(Math.round(p.sim.parcelaDestaque.min)).toBe(3803);
    expect(Math.round(p.sim.parcelaDestaque.max)).toBe(5198);
    expect(p.sim.linhas.map((l) => l.prazo)).toEqual([60, 120, 180, 240]);
    expect(p.sim.generatedAt).toBe("2026-12-20");
    expect(p.sim.validUntil).toBe("2027-01-19");
    expect(p.sim.prazoDestaque).toBe(240);
    expect(p.sim.comprometimentoRendaPct).toBe(30);
    expect(p.sim.simulationId).toBe(NUMERO);
  });

  it("avaliação e cartório: valem os da proposta; a que saiu antes de existirem continua sem", async () => {
    selects.push([lead], [evento]);
    const antiga = await propostaDoLead(consultor, "l1", NUMERO);
    expect(antiga.ok && antiga.sim.despesas).toBe(0);
    selects.push([lead], [{ ...evento, metadata: { ...evento.metadata, despesas_pct: 2 } }]);
    config.mockResolvedValue({ ...SIMULACAO_FAIXA_DEFAULTS, despesasPct: 5 });
    const nova = await propostaDoLead(consultor, "l1", NUMERO);
    expect(nova.ok && nova.sim.despesas).toBe(6000);
  });

  it("evento antigo, sem os seguros guardados: usa a configuração de hoje", async () => {
    const { seguros: _s, ...antigo } = evento.metadata;
    void _s;
    selects.push([lead], [{ ...evento, metadata: antigo }]);
    const p = await propostaDoLead(consultor, "l1", NUMERO);
    expect(p.ok && p.sim.seguros.total).toBeGreaterThan(0);
  });

  it("contato é o número de trabalho de quem atende, nunca o do cadastro", async () => {
    selects.push([lead], [evento]);
    const p = await propostaDoLead(consultor, "l1", NUMERO);
    expect(p.ok && p.contato.whatsapp).toBe("+5547933852630");

    const admin = { ...consultor, id: "u9", perfil: "admin", email: "outra@credios.com.br", whatsapp: "+5511988887777" } as User;
    selects.push([{ ...lead, consultorId: null }], [evento]);
    const semDono = await propostaDoLead(admin, "l1", NUMERO);
    expect(semDono.ok && semDono.contato).toEqual({ nome: "Rodrigo Teste", email: "outra@credios.com.br", whatsapp: null });
  });

  it("não abre para marketing, lead de outro consultor, outro produto ou número não registrado", async () => {
    expect(await propostaDoLead({ ...consultor, perfil: "marketing" } as User, "l1", NUMERO)).toEqual({ ok: false, status: 403 });
    selects.push([{ ...lead, consultorId: "u2" }]);
    expect(await propostaDoLead(consultor, "l1", NUMERO)).toEqual({ ok: false, status: 403 });
    selects.push([{ ...lead, produto: "CONDOMINIO" }]);
    expect(await propostaDoLead(consultor, "l1", NUMERO)).toEqual({ ok: false, status: 404 });
    selects.push([lead], []);
    expect(await propostaDoLead(consultor, "l1", NUMERO)).toEqual({ ok: false, status: 404 });
    expect(await propostaDoLead(consultor, "l1", "../x")).toEqual({ ok: false, status: 404 });
  });
});
