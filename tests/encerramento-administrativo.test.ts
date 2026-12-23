import { beforeEach, describe, expect, it, vi } from "vitest";

// Encerrar um cadastro por motivo administrativo (lead duplicado, teste) não é
// recusa de crédito: o cliente não pode receber "não seguiremos com a operação"
// — no duplicado, o lead original continua em atendimento (caso de 16/12/2026).
// O banco é um dublê encadeável: cada select/execute/returning devolve o
// próximo item da fila e os inserts ficam guardados.

const selects: unknown[][] = [];
const retornos: unknown[][] = [];
const inseridos: Record<string, unknown>[] = [];

function chain(result: unknown) {
  const p = Promise.resolve(result);
  const proxy: unknown = new Proxy(function () {}, {
    get(_t, k) {
      if (k === "then") return p.then.bind(p);
      if (k === "catch") return p.catch.bind(p);
      if (k === "finally") return p.finally.bind(p);
      if (k === "returning") return () => chain(retornos.shift() ?? []);
      if (k === "values") {
        return (v: Record<string, unknown>) => {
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

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  db: {
    select: vi.fn(() => chain(selects.shift() ?? [])),
    insert: vi.fn(() => chain([])),
    update: vi.fn(() => chain([])),
    execute: vi.fn(async () => []),
  },
}));

const enviarTextoWhatsApp = vi.fn<(para: string, texto: string) => Promise<{ ok: boolean; id: string }>>(
  async () => ({ ok: true, id: "w1" }),
);
vi.mock("@/lib/whatsapp/meta", () => ({
  enviarTextoWhatsApp,
  enviarTemplateWhatsApp: vi.fn(async () => ({ ok: true, id: "w2" })),
}));
const sendNaoSeguiremosEmail = vi.fn(async () => ({ ok: true }));
const sendAlertaHeloisaEmail = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/notifications/email", () => ({
  sendNaoSeguiremosEmail,
  sendAlertaHeloisaEmail,
  sendLeadAssignedEmail: vi.fn(),
  sendReuniaoConfirmadaEmail: vi.fn(),
  sendReuniaoConsultorEmail: vi.fn(),
}));
const cancelarReuniao = vi.fn<(id: string) => Promise<void>>(async () => {});
vi.mock("@/lib/sdr/agendar", () => ({
  cancelarReuniao,
  agendarReuniao: vi.fn(),
  remarcarReuniao: vi.fn(),
  reuniaoAtivaDoLead: vi.fn(async () => null),
  concluirReunioesImplicitas: vi.fn(async () => {}),
}));
const conversarComHeloisa = vi.fn();
vi.mock("@/lib/whatsapp/heloisa", () => ({ conversarComHeloisa }));

// Só o que as rotas usam em volta do encerramento.
const depois: (() => unknown)[] = [];
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (fn: () => unknown) => depois.push(fn),
}));
vi.mock("@/lib/auth/get-app-user", () => ({
  getAppUser: vi.fn(async () => ({ id: "u1", perfil: "admin", ativo: true })),
}));
vi.mock("@/lib/audit", () => ({ logAction: vi.fn(async () => {}), extractRequestMeta: () => ({}) }));
vi.mock("@/lib/google-ads/dispatcher", () => ({ onLeadStageChange: vi.fn(async () => {}) }));
vi.mock("@/lib/notifications/portal-webhook", () => ({ notifyPartnerPortal: vi.fn(async () => {}) }));
vi.mock("@/lib/sla/check", () => ({ resolveSlaAlertsForLead: vi.fn(async () => {}) }));
vi.mock("@/lib/cadencia/engine", () => ({
  aoMudarStatusCadencia: vi.fn(async () => {}),
  cadenciaDoStatus: vi.fn(async () => null),
  encerrarCadencia: vi.fn(async () => {}),
  reagendarPorInteracao: vi.fn(async () => {}),
  adiarPasso: vi.fn(),
  avancarPasso: vi.fn(),
  iniciarCadencia: vi.fn(),
  manterMaisSete: vi.fn(),
}));

const { aoEncerrarLead } = await import("@/lib/leads/encerramento");
const { processarConversa } = await import("@/lib/whatsapp/responder");
const { MOTIVOS_DESQUALIFICACAO } = await import("@/lib/constants");
const rotaStatus = await import("@/app/api/leads/[id]/status/route");
const rotaCadencia = await import("@/app/api/leads/[id]/cadencia/route");

type LeadEncerrado = Parameters<typeof aoEncerrarLead>[0];
const lead = (motivo: string | null) =>
  ({
    id: "l2",
    nome: "Fabiana Souza",
    whatsapp: "+5547999990000",
    email: "fabiana@exemplo.com.br",
    produto: "CGI",
    status: "desqualificado",
    motivoDesqualificacao: motivo,
    parceiroId: null,
    parceiroPortalId: null,
    source: null,
    consultorId: null,
  }) as unknown as LeadEncerrado;

const janelaAberta = () => [{ criadoEm: new Date() }];
const eventos = () => inseridos.filter((i) => i.tipo === "evento_sistema");

beforeEach(() => {
  selects.length = 0;
  retornos.length = 0;
  inseridos.length = 0;
  depois.length = 0;
  vi.clearAllMocks();
});

describe("aoEncerrarLead: motivo administrativo", () => {
  it.each(["Lead duplicado", "Cliente duplicado no CRM", "Teste do aviso de WhatsApp"])(
    "%s: não envia WhatsApp nem e-mail e registra por quê",
    async (motivo) => {
      selects.push([], janelaAberta()); // sem reunião; janela aberta (enviaria)
      await aoEncerrarLead(lead(motivo), "desqualificado");
      expect(enviarTextoWhatsApp).not.toHaveBeenCalled();
      expect(sendNaoSeguiremosEmail).not.toHaveBeenCalled();
      expect(inseridos).toHaveLength(1);
      expect(inseridos[0]).toMatchObject({
        leadId: "l2",
        tipo: "evento_sistema",
        conteudo: `Aviso de recusa não enviado ao cliente: encerramento administrativo (${motivo}).`,
      });
    },
  );

  it("as reuniões futuras do cadastro encerrado continuam sendo canceladas", async () => {
    selects.push([{ id: "r1", inicio: new Date(Date.now() + 86_400_000) }]);
    await aoEncerrarLead(lead("Lead duplicado"), "desqualificado");
    expect(cancelarReuniao).toHaveBeenCalledWith("r1");
    expect(eventos().map((e) => e.conteudo)).toEqual([
      "Reunião cancelada automaticamente — lead desqualificado.",
      "Aviso de recusa não enviado ao cliente: encerramento administrativo (Lead duplicado).",
    ]);
    expect(sendNaoSeguiremosEmail).not.toHaveBeenCalled();
  });
});

describe("aoEncerrarLead: os demais motivos continuam avisando", () => {
  const deCredito = MOTIVOS_DESQUALIFICACAO.filter((m) => m !== "Lead duplicado");

  it.each([...deCredito, "Sem atestado de renda", null])("%s: WhatsApp e e-mail", async (motivo) => {
    selects.push([], janelaAberta());
    await aoEncerrarLead(lead(motivo), "desqualificado");
    expect(enviarTextoWhatsApp).toHaveBeenCalledTimes(1);
    expect(sendNaoSeguiremosEmail).toHaveBeenCalledTimes(1);
  });

  it("perdido nunca avisa o cliente nem registra supressão", async () => {
    selects.push([]);
    await aoEncerrarLead(lead("Cliente desistiu"), "perdido");
    expect(enviarTextoWhatsApp).not.toHaveBeenCalled();
    expect(sendNaoSeguiremosEmail).not.toHaveBeenCalled();
    expect(inseridos).toHaveLength(0);
  });
});

describe("rotas que encerram: o motivo escolhido chega em aoEncerrarLead", () => {
  const ctx = { params: Promise.resolve({ id: "l2" }) };
  const req = (method: string, body: unknown) =>
    new Request("http://localhost/x", { method, body: JSON.stringify(body) }) as never;
  const aberto = (motivo: string | null) => ({ ...lead(motivo), status: "novo", qualifWhatsappStatus: null });
  // A rota responde antes; o encerramento roda no after().
  const rodarDepois = async () => {
    for (const fn of depois) await fn();
  };

  it.each([
    ["Lead duplicado", 0],
    ["Renda insuficiente", 1],
  ])("status (ficha e lote) — %s: %i e-mail", async (motivo, emails) => {
    selects.push([aberto(null)]);
    retornos.push([lead(motivo)]); // UPDATE … RETURNING
    const res = await rotaStatus.PATCH(
      req("PATCH", { status: "desqualificado", motivoDesqualificacao: motivo }),
      ctx,
    );
    expect(res.status).toBe(200);
    await rodarDepois();
    expect(sendNaoSeguiremosEmail).toHaveBeenCalledTimes(emails);
  });

  it.each([
    ["Lead duplicado", 0],
    ["Renda insuficiente", 1],
  ])("decisão da cadência/faxina — %s: %i e-mail", async (motivo, emails) => {
    selects.push([aberto(null)]);
    retornos.push([lead(motivo)]);
    const res = await rotaCadencia.POST(req("POST", { acao: "decisao_desqualificado", motivo }), ctx);
    expect(res.status).toBe(200);
    await rodarDepois();
    expect(sendNaoSeguiremosEmail).toHaveBeenCalledTimes(emails);
  });
});

describe("Heloísa: cliente escreve num cadastro encerrado", () => {
  const mensagem = {
    id: "i1",
    conteudo: "Oi, tudo certo com a minha proposta?",
    criadoEm: new Date(),
    metadata: { canal: "whatsapp_ia", wamid: "x" },
  };
  const conversar = async (motivo: string, ...resto: unknown[][]) => {
    selects.push([mensagem], [lead(motivo)], ...resto);
    retornos.push([{ id: "i1" }]); // reivindicou o lote
    await processarConversa("5547999990000", { leadId: "l2", interacaoId: "i1" });
  };
  const enviado = () => enviarTextoWhatsApp.mock.calls[0]?.[1] ?? "";

  it("duplicado: não recusa — avisa o consultor e diz ao cliente que ele vai falar", async () => {
    await conversar("Lead duplicado", [], []); // sem alerta recente; ainda não avisou
    expect(conversarComHeloisa).not.toHaveBeenCalled();
    expect(enviarTextoWhatsApp).toHaveBeenCalledTimes(1);
    expect(enviado()).toContain("Já avisei o consultor");
    expect(enviado()).not.toContain("não conseguimos seguir");
    expect(sendAlertaHeloisaEmail).toHaveBeenCalledTimes(1);
  });

  it("duplicado, segunda mensagem: não repete o texto, mas o alerta fica na timeline", async () => {
    await conversar("Lead duplicado", [{ id: "a1" }], [{ id: "i0" }]);
    expect(enviarTextoWhatsApp).not.toHaveBeenCalled();
    expect(eventos()).toHaveLength(1);
  });

  it("motivo de crédito: a recusa educada segue como antes", async () => {
    await conversar("Renda insuficiente", []);
    expect(enviado()).toContain("não conseguimos seguir");
  });
});
