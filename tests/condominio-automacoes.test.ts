import { beforeEach, describe, expect, it, vi } from "vitest";

// Automações que NÃO podem falar com o síndico (condomínio) nem com cliente de
// parceiro: aviso de desqualificação, lembrete de reunião e links de
// agenda/portal na cadência. O banco é um dublê encadeável: cada select
// devolve o próximo item de `selects`.

const selects: unknown[][] = [];
const updates: unknown[] = [];

function chain(result: unknown) {
  const p = Promise.resolve(result);
  const proxy: unknown = new Proxy(function () {}, {
    get(_t, k) {
      if (k === "then") return p.then.bind(p);
      if (k === "catch") return p.catch.bind(p);
      if (k === "finally") return p.finally.bind(p);
      return () => proxy;
    },
    apply: () => proxy,
  });
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  db: {
    select: vi.fn(() => chain(selects.shift() ?? [])),
    insert: vi.fn(() => chain([])),
    update: vi.fn((t: unknown) => {
      updates.push(t);
      return chain([]);
    }),
  },
}));

const enviarTextoWhatsApp = vi.fn(async () => ({ ok: true, id: "w1" }));
const enviarTemplateWhatsApp = vi.fn(async () => ({ ok: true, id: "w2" }));
vi.mock("@/lib/whatsapp/meta", () => ({ enviarTextoWhatsApp, enviarTemplateWhatsApp }));

const sendNaoSeguiremosEmail = vi.fn(async () => ({ ok: true }));
const sendReuniaoLembreteEmail = vi.fn(async () => ({ ok: true }));
const sendReuniaoLembreteConsultorEmail = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/notifications/email", () => ({
  sendNaoSeguiremosEmail,
  sendReuniaoLembreteEmail,
  sendReuniaoLembreteConsultorEmail,
}));
vi.mock("next/cache", () => ({ unstable_cache: () => () => Promise.reject(new Error("fora do Next")) }));
vi.mock("@/lib/sdr/agendar", () => ({ cancelarReuniao: vi.fn(async () => {}) }));

vi.mock("@/lib/whatsapp/bloqueio", () => ({ contatoBloqueado: vi.fn(async () => false) }));
vi.mock("@/lib/leads/espera-resposta", () => ({ clienteEsperaResposta: vi.fn(async () => false) }));

const gerarAgendaToken = vi.fn(() => "tok");
vi.mock("@/lib/agenda/token", () => ({ gerarAgendaToken }));
const generatePortalToken = vi.fn(async () => ({ token: "docs" }));
vi.mock("@/lib/portal/token", () => ({
  generatePortalToken,
  portalUrl: (t: string) => `https://crm.credios.com.br/portal/${t}`,
}));
const buscarCondominio = vi.fn(async () => ({ sindicoNome: "ANA PAULA SOUZA" }));
vi.mock("@/lib/condominio/persist", () => ({ buscarCondominio }));

const { aoEncerrarLead } = await import("@/lib/leads/encerramento");
const { processarLembretesReuniao } = await import("@/lib/sdr/lembrete");
const { prepararMensagemPasso } = await import("@/lib/cadencia/render");
const { processarLembretesConsultor } = await import("@/lib/sdr/lembrete");
const { avancarPasso } = await import("@/lib/cadencia/engine");
const { normalizarFinalidadeCondominio } = await import("@/lib/condominio/constants");

type LeadEncerrado = Parameters<typeof aoEncerrarLead>[0];
const leadBase = {
  id: "l1",
  nome: "Condomínio Solar",
  whatsapp: "+5547999990000",
  email: "sindico@solar.com.br",
  produto: "CONDOMINIO",
  parceiroId: null,
  parceiroPortalId: null,
  source: null,
} as unknown as LeadEncerrado;

beforeEach(() => {
  selects.length = 0;
  updates.length = 0;
  vi.clearAllMocks();
});

describe("aviso de desqualificação (encerramento)", () => {
  it("condomínio: não manda WhatsApp nem e-mail ao síndico", async () => {
    selects.push([]); // reuniões futuras
    await aoEncerrarLead(leadBase, "desqualificado");
    expect(enviarTextoWhatsApp).not.toHaveBeenCalled();
    expect(sendNaoSeguiremosEmail).not.toHaveBeenCalled();
  });

  it("CGI indicado por parceiro: também não", async () => {
    selects.push([]);
    await aoEncerrarLead(
      { ...leadBase, produto: "CGI", parceiroId: "p1" } as LeadEncerrado,
      "desqualificado",
    );
    expect(enviarTextoWhatsApp).not.toHaveBeenCalled();
    expect(sendNaoSeguiremosEmail).not.toHaveBeenCalled();
  });

  it("CGI direto: segue avisando por e-mail", async () => {
    selects.push([], []); // reuniões, última mensagem recebida (janela fechada)
    await aoEncerrarLead({ ...leadBase, produto: "CGI" } as LeadEncerrado, "desqualificado");
    expect(sendNaoSeguiremosEmail).toHaveBeenCalledTimes(1);
  });
});

describe("lembrete de reunião ao cliente", () => {
  const reuniao = {
    reuniaoId: "r1",
    leadId: "l1",
    inicio: new Date(Date.now() + 30 * 60_000),
    meetLink: null,
    nome: "Condomínio Solar",
    whatsapp: "+5547999990000",
    email: "sindico@solar.com.br",
    produto: "CONDOMINIO",
    parceiroId: null,
    parceiroPortalId: null,
    source: null,
  };

  it("condomínio: não envia e marca como tratado (não repete a cada 10 min)", async () => {
    selects.push([reuniao]);
    const r = await processarLembretesReuniao();
    expect(enviarTextoWhatsApp).not.toHaveBeenCalled();
    expect(enviarTemplateWhatsApp).not.toHaveBeenCalled();
    expect(sendReuniaoLembreteEmail).not.toHaveBeenCalled();
    expect(updates).toHaveLength(1);
    expect(r.enviados).toBe(0);
  });

  const cgi = {
    ...reuniao,
    produto: "CGI",
    nome: "Fabiana Souza",
    meetLink: "https://meet.google.com/abc-defg-hij",
    consultorNome: "Rodrigo Audi",
    consultorEmail: "rodrigo@credios.com.br",
  };
  /** Conferência logo antes de enviar: continua marcada, no mesmo horário. */
  const aindaMarcada = [{ id: "r1" }];

  it("CGI direto: modelo com os dois botões (consultor e sala) + e-mail", async () => {
    selects.push([cgi], aindaMarcada);
    const r = await processarLembretesReuniao();
    expect(enviarTemplateWhatsApp).toHaveBeenCalledTimes(1);
    const [fone, modelo, , vars, opts] = enviarTemplateWhatsApp.mock.calls[0] as unknown as [
      string, string, string, string[], { botoesUrlSufixo: string[] },
    ];
    expect([fone, modelo]).toEqual(["5547999990000", "lembrete_reuniao_1h"]);
    expect([vars[0], vars[2], vars[3]]).toEqual(["Fabiana", "o Rodrigo", "o Rodrigo"]);
    expect(opts.botoesUrlSufixo).toEqual(["r1", "abc-defg-hij"]);
    expect(enviarTextoWhatsApp).not.toHaveBeenCalled();
    expect(sendReuniaoLembreteEmail).toHaveBeenCalledTimes(1);
    expect(r.enviados).toBe(1);
  });

  it("modelo recusado e janela aberta: texto livre com os links escritos", async () => {
    enviarTemplateWhatsApp.mockResolvedValueOnce({ ok: false } as never);
    selects.push([cgi], aindaMarcada, [{ criadoEm: new Date() }]);
    await processarLembretesReuniao();
    expect(enviarTextoWhatsApp).toHaveBeenCalledTimes(1);
    const [, texto] = enviarTextoWhatsApp.mock.calls[0] as unknown as [string, string];
    expect(texto).toContain("/falar/r1");
    expect(texto).toContain("https://meet.google.com/abc-defg-hij");
  });

  it("modelo recusado e janela fechada: fica o e-mail", async () => {
    enviarTemplateWhatsApp.mockResolvedValueOnce({ ok: false } as never);
    selects.push([cgi], aindaMarcada, []);
    const r = await processarLembretesReuniao();
    expect(enviarTextoWhatsApp).not.toHaveBeenCalled();
    expect(sendReuniaoLembreteEmail).toHaveBeenCalledTimes(1);
    expect(r.enviados).toBe(1);
  });
});

describe("mensagem da cadência", () => {
  const passo = { tipo: "mensagem", templateId: "t1" } as Parameters<typeof prepararMensagemPasso>[1];
  const lead = {
    id: "l1",
    nome: "Condomínio Solar",
    cidade: null,
    estado: null,
    valorCreditoCentavos: 50_000_000,
    valorImovelCentavos: null,
    produto: "CONDOMINIO",
  };

  it("condomínio: {{sindico}} vem da tabela-irmã e não gera link de agenda/docs", async () => {
    selects.push([{ conteudo: "{{sindico}}, agende: {{link_agenda}} {{link_docs}}" }]);
    const msg = await prepararMensagemPasso(lead, passo, "Rodrigo");
    expect(msg).toContain("Ana,");
    expect(msg).toContain("{{link_agenda}}");
    expect(gerarAgendaToken).not.toHaveBeenCalled();
    expect(generatePortalToken).not.toHaveBeenCalled();
  });

  it("CGI: gera os links como antes", async () => {
    selects.push([{ conteudo: "Agende: {{link_agenda}}" }]);
    const msg = await prepararMensagemPasso({ ...lead, produto: "CGI" }, passo, "Rodrigo");
    expect(gerarAgendaToken).toHaveBeenCalledTimes(1);
    expect(msg).toContain("/agendar/tok");
    expect(buscarCondominio).not.toHaveBeenCalled();
  });
});

describe("lembrete de reunião ao consultor", () => {
  it("condomínio: sem lembrete (não há fluxo de reunião)", async () => {
    selects.push([
      {
        reuniaoId: "r1",
        inicio: new Date(Date.now() + 10 * 60_000),
        meetLink: null,
        lead: { ...leadBase },
        consultorNome: "Rodrigo",
        consultorEmail: "rodrigo@credios.com.br",
      },
    ]);
    await processarLembretesConsultor();
    expect(sendReuniaoLembreteConsultorEmail).not.toHaveBeenCalled();
    expect(updates).toHaveLength(1);
  });
});

describe("cadência sem passo de decisão", () => {
  it("executar a última mensagem encerra a cadência", async () => {
    selects.push([
      {
        id: "c1",
        statusKey: "novo",
        produto: "CONDOMINIO",
        ativa: true,
        passos: [
          { titulo: "a", deltaDias: 0, tipo: "mensagem", templateId: "t1", energia: null },
          { titulo: "b", deltaDias: 1, tipo: "mensagem", templateId: "t2", energia: null },
        ],
      },
    ]);
    await avancarPasso({ id: "l1", status: "novo", produto: "CONDOMINIO", cadenciaPasso: 1 }, "executou");
    expect(updates).toHaveLength(1); // encerrarCadencia
  });
});

describe("finalidade do condomínio vinda do site", () => {
  it("casa sem diferenciar acento/caixa", () => {
    expect(normalizarFinalidadeCondominio("fachada E PINTURA")).toEqual({
      finalidade: "Fachada e pintura",
      detalhe: null,
    });
    expect(normalizarFinalidadeCondominio("Impermeabilizacao / telhado").finalidade).toBe(
      "Impermeabilização / Telhado",
    );
  });

  it("texto livre vira Outro e guarda o original", () => {
    expect(normalizarFinalidadeCondominio("Troca do portão")).toEqual({
      finalidade: "Outro",
      detalhe: "Troca do portão",
    });
    expect(normalizarFinalidadeCondominio("  ")).toEqual({ finalidade: null, detalhe: null });
  });
});
