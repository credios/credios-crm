import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O registro em banco (um envio por lead+evento) é testado à parte: aqui ele
// só repassa o envio.
vi.mock("@/lib/capi/registro", () => ({
  enviarEventoUmaVez: async (
    _leadId: string,
    _evento: string,
    _eventId: string,
    _valor: number | null,
    enviar: () => Promise<unknown>,
  ) => {
    await enviar();
  },
}));

import { capiOnLeadCreated, capiOnStageChange } from "@/lib/capi/dispatch";
import { metaCapiAdapter } from "@/lib/capi/meta";

// ============================================================================
// Conversions API do Meta — o contrato que decide se a campanha aprende.
// ============================================================================
// Cada bloco cobre um erro que transformaria o retorno em ruído:
//   1. event_id divergente do browser        → conversão contada 2x
//   2. fbclid cru em vez do formato fbc      → correspondência descartada
//   3. action_source errado                  → evento de site vira "sistema"
//   4. Lead no cadastro parcial/fora do alvo → ensina o público errado
//   5. valor real (comissão) enviado         → receita vaza pra plataforma
// ============================================================================

const PIXEL = "621720830339753";

type Evento = {
  event_name: string;
  event_id: string;
  action_source: string;
  event_source_url?: string;
  user_data: Record<string, string>;
  custom_data?: Record<string, unknown>;
};

let fetchMock: ReturnType<typeof vi.fn>;

const enviados = (): Evento[] =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string).data[0]);
const ultimo = () => enviados().at(-1)!;
const nomes = () => enviados().map((e) => e.event_name).sort();

const baseInput = {
  event: "Lead" as const,
  origem: "site" as const,
  eventId: "evt",
  eventTime: new Date("2026-08-09T12:00:00.000Z"),
  email: "cliente@exemplo.com",
  phone: "+5511999999999",
  value: null,
  currency: "BRL",
};

beforeEach(() => {
  process.env.META_PIXEL_ID = PIXEL;
  process.env.META_ACCESS_TOKEN = "token-de-teste";
  delete process.env.META_TEST_EVENT_CODE;
  fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => "" });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.META_PIXEL_ID;
  delete process.env.META_ACCESS_TOKEN;
});

describe("fbc — formato exigido pela CAPI", () => {
  it("reconstrói fb.1.<ts>.<fbclid> quando o cookie _fbc não veio", async () => {
    await metaCapiAdapter.send({ ...baseInput, fbclid: "IwAR0abc" });
    expect(ultimo().user_data.fbc).toBe(`fb.1.${baseInput.eventTime.getTime()}.IwAR0abc`);
  });

  it("prefere o cookie _fbc do browser", async () => {
    const cookie = "fb.1.1754700000000.IwAR0abc";
    await metaCapiAdapter.send({ ...baseInput, fbclid: "IwAR0abc", fbc: cookie });
    expect(ultimo().user_data.fbc).toBe(cookie);
  });

  it("manda fbp e fbc CRUS, e contato hasheado", async () => {
    await metaCapiAdapter.send({
      ...baseInput,
      fbp: "fb.1.1754700000000.987654321",
      fbc: "fb.1.1754700000000.IwAR0abc",
    });
    const { user_data: ud } = ultimo();
    expect(ud.fbp).toBe("fb.1.1754700000000.987654321");
    expect(ud.em).toMatch(/^[a-f0-9]{64}$/);
    expect(ud.ph).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("correspondência e action_source", () => {
  it("evento de site com navegador: website, IP, user agent e external_id", async () => {
    await metaCapiAdapter.send({
      ...baseInput,
      clientIp: "200.1.2.3",
      clientUserAgent: "Mozilla/5.0",
      externalId: "abc",
      city: "São José dos Campos",
      eventSourceUrl: "https://www.credios.com.br/lp-cgi",
    });
    const ev = ultimo();
    expect(ev.action_source).toBe("website");
    expect(ev.event_source_url).toBe("https://www.credios.com.br/lp-cgi");
    expect(ev.user_data.client_ip_address).toBe("200.1.2.3");
    expect(ev.user_data.client_user_agent).toBe("Mozilla/5.0");
    expect(ev.user_data.external_id).toMatch(/^[a-f0-9]{64}$/);
    // Cidade normalizada antes do hash: minúsculas, sem acento nem espaço.
    const { createHash } = await import("node:crypto");
    expect(ev.user_data.ct).toBe(createHash("sha256").update("saojosedoscampos").digest("hex"));
  });

  it("sem user agent não declara website (o Meta recusaria)", async () => {
    await metaCapiAdapter.send(baseInput);
    expect(ultimo().action_source).toBe("system_generated");
    expect(ultimo().user_data.client_ip_address).toBeUndefined();
  });

  it("evento de etapa vai no formato de CRM", async () => {
    await metaCapiAdapter.send({ ...baseInput, event: "Purchase", origem: "crm", value: 20_000 });
    expect(ultimo()).toMatchObject({
      event_name: "Purchase",
      action_source: "system_generated",
      custom_data: {
        currency: "BRL",
        value: 20_000,
        event_source: "crm",
        lead_event_source: "Credios CRM",
      },
    });
  });
});

const leadAlvo = {
  id: "11111111-1111-1111-1111-111111111111",
  produto: "CGI",
  status: "novo",
  email: "cliente@exemplo.com",
  whatsapp: "+5511999999999",
  nome: "Fulano de Tal",
  objetivoCredito: "Investir",
  valoresRevisadoEm: null,
    valorImovelCentavos: 150_000_000,
  valorCreditoCentavos: 60_000_000,
  tipoImovel: "Apartamento",
  clientUserAgent: "Mozilla/5.0",
  paginaEntrada: "https://www.credios.com.br/lp-cgi",
};

describe("capiOnLeadCreated — o que sai do cadastro", () => {
  it("parcial manda só PartialLead", async () => {
    await capiOnLeadCreated({ ...leadAlvo, objetivoCredito: null }, null);
    expect(nomes()).toEqual(["PartialLead"]);
  });

  it("recusado pela pré-qualificação: só SimDone", async () => {
    await capiOnLeadCreated({ ...leadAlvo, status: "desqualificado" }, null);
    expect(nomes()).toEqual(["SimDone"]);
  });

  it("imóvel residencial a partir de R$ 900 mil: SimDone e Lead com o id do browser", async () => {
    await capiOnLeadCreated(leadAlvo, "b9f1c0de");
    expect(nomes()).toEqual(["Lead", "SimDone"]);
    expect(enviados().every((e) => e.event_id === "b9f1c0de")).toBe(true);
    const lead = enviados().find((e) => e.event_name === "Lead")!;
    expect(lead.custom_data).toEqual({ currency: "BRL", value: 1000 });
  });

  it("score e valor do crédito não decidem nem viajam", async () => {
    const comScore = { ...leadAlvo, scoreCredito: 400, valorCreditoCentavos: 5_000_000, rendaMensalCentavos: 100 };
    await capiOnLeadCreated(comScore, "x");
    expect(nomes()).toEqual(["Lead", "SimDone"]);
    expect(JSON.stringify(enviados())).not.toMatch(/score|renda|credito/i);
  });

  it("imóvel comercial ou terreno sem confirmação: só SimDone", async () => {
    await capiOnLeadCreated({ ...leadAlvo, tipoImovel: "Sala comercial" }, "x");
    expect(nomes()).toEqual(["SimDone"]);
  });

  it("imóvel abaixo de R$ 900 mil: só SimDone, sem valor", async () => {
    await capiOnLeadCreated({ ...leadAlvo, valorImovelCentavos: 89_000_000 }, "x");
    expect(nomes()).toEqual(["SimDone"]);
    expect(ultimo().custom_data).toBeUndefined();
  });

  it("sem meta_event_id usa id estável por lead e evento", async () => {
    await capiOnLeadCreated({ ...leadAlvo, valorImovelCentavos: 45_000_000 }, null);
    expect(ultimo().event_id).toBe(`${leadAlvo.id}:SimDone`);
  });

  it("teste interno da equipe não alimenta a mídia", async () => {
    await capiOnLeadCreated({ ...leadAlvo, origem: "Teste Interno" }, null);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("indicação de parceiro não alimenta a mídia", async () => {
    await capiOnLeadCreated({ ...leadAlvo, parceiroId: "p1" }, null);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("capiOnStageChange — valor em faixa, nunca a comissão", () => {
  it("negociação manda SubmitApplication e InNegotiation", async () => {
    await capiOnStageChange(leadAlvo, "em_negociacao");
    expect(nomes()).toEqual(["InNegotiation", "SubmitApplication"]);
  });

  it("fechado: Purchase = faixa × 40", async () => {
    await capiOnStageChange({ ...leadAlvo, comissaoCentavos: 9_750_000 } as never, "fechado");
    expect(ultimo().custom_data).toMatchObject({ value: 40_000 });
  });

  it("fechado abaixo da faixa ainda tem valor", async () => {
    await capiOnStageChange({ ...leadAlvo, valorImovelCentavos: 40_000_000 }, "fechado");
    expect(ultimo().custom_data).toMatchObject({ value: 8_000 });
  });
});

describe("guardas de configuração", () => {
  it("não envia nada sem as env vars", async () => {
    delete process.env.META_ACCESS_TOKEN;
    const res = await metaCapiAdapter.send(baseInput);
    expect(res).toMatchObject({ ok: false, skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("não envia sem nenhum identificador", async () => {
    const res = await metaCapiAdapter.send({ ...baseInput, email: null, phone: null });
    expect(res).toMatchObject({ ok: false, skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
