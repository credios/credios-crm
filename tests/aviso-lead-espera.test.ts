import { beforeEach, describe, expect, it, vi } from "vitest";

// Um aviso por cliente novo: o do lead A1/A2 espera a reunião da tela final.
// (Reunião marcada tira o lead da varredura no próprio SQL.)

const selects: unknown[][] = [];
const inseridos: { metadata: Record<string, unknown> }[] = [];

function chain(result: unknown) {
  const p = Promise.resolve(result);
  const proxy: unknown = new Proxy(function () {}, {
    get(_t, k) {
      if (k === "then") return p.then.bind(p);
      if (k === "values") {
        return (v: (typeof inseridos)[number]) => {
          inseridos.push(v);
          return proxy;
        };
      }
      return () => proxy;
    },
    apply: () => proxy,
  });
  return proxy;
}
const execute = vi.fn(async (..._a: unknown[]) => [{ id: "l1" }]);
vi.mock("@/lib/db", () => ({
  db: { execute, select: vi.fn(() => chain(selects.shift() ?? [])), insert: vi.fn(() => chain([])) },
}));
const enviarTemplateWhatsApp = vi.fn(async (..._a: unknown[]) => ({ ok: true, status: 200, id: "w1" }));
vi.mock("@/lib/whatsapp/meta", () => ({ enviarTemplateWhatsApp }));
const noPiloto = vi.fn(async () => false);
const ofereceAtendimentoIa = vi.fn(() => false);
vi.mock("@/lib/piloto/ia", () => ({ noPiloto, ofereceAtendimentoIa }));

const { varrerAvisosDeLeadA } = await import("@/lib/notifications/aviso-lead-consultor");

const AGORA = new Date("2026-12-28T14:20:00-03:00");
const ha = (min: number) => new Date(AGORA.getTime() - min * 60_000);
const lead = (criado: number, agenda: number | null) => ({
  id: "l1",
  nome: "Marina Souza",
  consultorId: "u1",
  perfilLead: "A1",
  status: "novo",
  origem: "Google",
  valorCreditoCentavos: 90_000_000,
  valorImovelCentavos: 155_000_000,
  createdAt: ha(criado),
  agendaOferecidaEm: agenda == null ? null : ha(agenda),
});
const CONSULTOR = [{ id: "u1", nome: "Ana Lima", whatsapp: "+5547900000000" }];

beforeEach(() => {
  vi.useFakeTimers({ now: AGORA, toFake: ["Date"] });
  selects.length = 0;
  inseridos.length = 0;
  vi.clearAllMocks();
  noPiloto.mockResolvedValue(false);
  ofereceAtendimentoIa.mockReturnValue(false);
});

describe("aviso de lead A1/A2", () => {
  it("espera 5 minutos, contados da tela final quando ela já apareceu", async () => {
    selects.push([lead(4, null)]);
    expect(await varrerAvisosDeLeadA()).toBe(0);
    selects.length = 0;
    selects.push([lead(9, 4)]);
    expect(await varrerAvisosDeLeadA()).toBe(0);
    expect(enviarTemplateWhatsApp).not.toHaveBeenCalled();
  });

  it("não marcou reunião: manda uma vez e registra", async () => {
    selects.push([lead(6, 5)], CONSULTOR, []);
    expect(await varrerAvisosDeLeadA()).toBe(1);
    expect(enviarTemplateWhatsApp).toHaveBeenCalledWith(
      "5547900000000",
      "aviso_lead_consultor",
      "pt_BR",
      ["Ana", "A1", "Marina Souza", "R$ 900.000", "R$ 1.550.000"],
      { botaoUrlSufixo: "l1" },
    );
    expect(inseridos[0]?.metadata).toMatchObject({ kind: "aviso_consultor_whatsapp", consultor_id: "u1" });
  });

  it("tela que oferece a Heloísa: espera 10 minutos e não avisa quem a escolheu", async () => {
    ofereceAtendimentoIa.mockReturnValue(true);
    selects.push([lead(9, 8)]);
    expect(await varrerAvisosDeLeadA()).toBe(0);
    noPiloto.mockResolvedValue(true);
    selects.length = 0;
    selects.push([lead(31, 30)]);
    expect(await varrerAvisosDeLeadA()).toBe(0);
    noPiloto.mockResolvedValue(false);
    selects.length = 0;
    selects.push([lead(12, 11)], CONSULTOR, []);
    expect(await varrerAvisosDeLeadA()).toBe(1);
  });
});
