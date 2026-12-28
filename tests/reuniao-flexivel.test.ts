import { generateKeyPairSync } from "node:crypto";

import { getTableName, type Table } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mudar o horário e registrar antes da hora (owner, 28/12/2026), de ponta a
// ponta: a rota de verdade, a agenda do Google de verdade (só a rede é dublê) e
// um banco de mentira que guarda o que seria gravado. O que importa aqui: no
// modo sem aviso, NADA sai para o cliente.

type Escrita = { op: "insert" | "update"; tabela: string; dados: Record<string, unknown> };
const selects: unknown[][] = [];
const retornos: unknown[][] = [];
const escritas: Escrita[] = [];

function chain(result: () => unknown, op?: Escrita["op"], tabela?: string) {
  const proxy: unknown = new Proxy(function () {}, {
    get(_t, k) {
      if (k === "then") {
        const p = Promise.resolve(result());
        return p.then.bind(p);
      }
      if (k === "catch") return () => proxy;
      if (k === "returning") return () => chain(() => retornos.shift() ?? []);
      if (k === "values" || k === "set") {
        return (dados: Record<string, unknown>) => {
          escritas.push({ op: op!, tabela: tabela!, dados });
          return proxy;
        };
      }
      return () => proxy;
    },
    apply: () => proxy,
  });
  return proxy;
}
const banco = {
  select: () => chain(() => selects.shift() ?? []),
  insert: (t: Table) => chain(() => [], "insert", getTableName(t)),
  update: (t: Table) => chain(() => [], "update", getTableName(t)),
  execute: async () => [],
  transaction: async (fn: (tx: unknown) => unknown) => fn(banco),
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: banco }));
const depois: (() => unknown)[] = [];
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (fn: () => unknown) => depois.push(fn),
}));

const enviarTemplateWhatsApp = vi.fn(async () => ({ ok: true, id: "w1" }));
const enviarTextoWhatsApp = vi.fn(async () => ({ ok: true, id: "w2" }));
vi.mock("@/lib/whatsapp/meta", () => ({ enviarTemplateWhatsApp, enviarTextoWhatsApp }));
const sendReuniaoLembreteEmail = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/notifications/email", () => ({
  sendReuniaoLembreteEmail,
  sendReuniaoLembreteConsultorEmail: vi.fn(async () => ({ ok: true })),
}));
const avisarConsultorReuniao = vi.fn(async () => true);
vi.mock("@/lib/notifications/aviso-reuniao-consultor", () => ({ avisarConsultorReuniao }));
const cederVezAoHumano = vi.fn(async () => true);
vi.mock("@/lib/whatsapp/handoff", () => ({ cederVezAoHumano }));
vi.mock("@/lib/whatsapp/bloqueio", () => ({ contatoBloqueado: vi.fn(async () => false) }));
vi.mock("@/lib/whatsapp/janela", () => ({ janela24hAberta: vi.fn(async () => true) }));
vi.mock("@/lib/cadencia/engine", () => ({
  aoMudarStatusCadencia: vi.fn(async () => {}),
  reagendarPorInteracao: vi.fn(async () => {}),
}));
vi.mock("@/lib/sla/check", () => ({ resolveSlaAlertsForLead: vi.fn(async () => 0) }));
vi.mock("@/lib/piloto/ia", () => ({ sairAoMarcarReuniao: vi.fn(async () => {}) }));
vi.mock("@/lib/score/directd", () => ({ consultarScoreLead: vi.fn(async () => {}) }));
vi.mock("@/lib/capi/dispatch", () => ({ capiEvento: vi.fn(async () => {}) }));
vi.mock("@/lib/leads/validacao", () => ({ validarLead: vi.fn(async () => {}) }));
vi.mock("@/lib/google-ads/dispatcher", () => ({ onLeadStageChange: vi.fn(async () => {}) }));
vi.mock("@/lib/notifications/portal-webhook", () => ({ notifyPartnerPortal: vi.fn(async () => {}) }));
vi.mock("@/lib/promessas/registrar", () => ({ abrirPromessa: vi.fn(async () => null) }));
const logAction = vi.fn(async () => {});
vi.mock("@/lib/audit", () => ({ logAction, extractRequestMeta: () => ({}) }));
const RODRIGO = { id: "u-rodrigo", nome: "Rodrigo", email: "rodrigo@exemplo.test", perfil: "consultor", ativo: true };
const GABRIEL = { id: "u-gabriel", nome: "Gabriel", email: "gabriel@exemplo.test", perfil: "admin", ativo: true };
let quemEstaLogado: typeof RODRIGO = RODRIGO;
vi.mock("@/lib/auth/get-app-user", () => ({ getAppUser: async () => quemEstaLogado }));

// A rede do Google: guarda as chamadas e responde o que o teste pedir.
type Chamada = { metodo: string; url: string; corpo: Record<string, unknown> };
const google: Chamada[] = [];
let respostaDoPatch: { status: number; corpo: unknown } = { status: 200, corpo: { status: "confirmed" } };

const { POST: mudarHorario } = await import("@/app/api/reunioes/[id]/horario/route");
const { POST: registrar } = await import("@/app/api/reunioes/[id]/desfecho/route");
const { processarLembretesReuniao } = await import("@/lib/sdr/lembrete");

const ID = "11111111-1111-4111-8111-111111111111";
const brt = (hhmm: string, dia = "2026-12-28") => new Date(`${dia}T${hhmm}:00-03:00`);
const reuniao = (r: Record<string, unknown> = {}) => ({
  id: ID,
  leadId: "lead-1",
  consultorId: RODRIGO.id,
  googleEventId: "evt-1",
  meetLink: "https://meet.google.com/aaa-bbbb-ccc",
  inicio: brt("08:00"),
  fim: brt("08:15"),
  status: "agendada",
  lembreteEnviado: false,
  lembreteConsultorEnviado: true,
  ...r,
});
const lead = (l: Record<string, unknown> = {}) => ({
  id: "lead-1",
  nome: "Cliente de Teste",
  email: "cliente@exemplo.test",
  whatsapp: "+5547900000000",
  status: "reuniao_agendada",
  produto: "CGI",
  consultorId: RODRIGO.id,
  ultimoContato: null,
  cadenciaPasso: null,
  ...l,
});
const pedir = (corpo: unknown) =>
  new NextRequest("http://localhost/api", { method: "POST", body: JSON.stringify(corpo) });
const ctx = { params: Promise.resolve({ id: ID }) };
const gravadoEm = (tabela: string, op: Escrita["op"] = "update") =>
  escritas.filter((e) => e.tabela === tabela && e.op === op).map((e) => e.dados);
const nadaAoCliente = () => {
  expect(enviarTemplateWhatsApp).not.toHaveBeenCalled();
  expect(enviarTextoWhatsApp).not.toHaveBeenCalled();
  expect(sendReuniaoLembreteEmail).not.toHaveBeenCalled();
  expect(google.length).toBeGreaterThan(0);
  for (const c of google) expect(c.url).toContain("sendUpdates=none");
};

beforeEach(() => {
  selects.length = retornos.length = escritas.length = depois.length = google.length = 0;
  vi.clearAllMocks();
  quemEstaLogado = RODRIGO;
  respostaDoPatch = { status: 200, corpo: { status: "confirmed" } };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubEnv("GOOGLE_SA_CLIENT_EMAIL", "sa@exemplo.test");
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  vi.stubEnv("GOOGLE_SA_PRIVATE_KEY", privateKey);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (String(url).includes("oauth2")) return Response.json({ access_token: "t", expires_in: 3600 });
    google.push({
      metodo: init.method ?? "GET",
      url: String(url),
      corpo: typeof init.body === "string" ? JSON.parse(init.body) : {},
    });
    if (init.method === "PATCH") return Response.json(respostaDoPatch.corpo, { status: respostaDoPatch.status });
    return Response.json({ id: "evt-novo", hangoutLink: "https://meet.google.com/novo-link-xyz" });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("mudar o horário de uma reunião marcada", () => {
  it("8h vira 9h sem nada chegar ao cliente (caso do Rodrigo)", async () => {
    vi.setSystemTime(brt("07:20"));
    selects.push([{ reuniao: reuniao(), lead: lead() }], [{ email: RODRIGO.email }]);
    retornos.push([{ id: ID }]);

    // Sem dizer nada sobre o cliente, o padrão é o silêncio.
    const res = await mudarHorario(pedir({ novoInicio: "2026-12-28T09:00:00-03:00" }), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ quando: "hoje às 9h", avisado: false, linkNovo: null });

    // O evento do consultor acompanha, no mesmo link.
    expect(google).toHaveLength(1);
    expect(google[0]!.metodo).toBe("PATCH");
    expect(google[0]!.corpo).toMatchObject({
      start: { dateTime: brt("09:00").toISOString() },
      end: { dateTime: brt("09:15").toISOString() },
    });
    nadaAoCliente();

    // Sem lembrete ao cliente; o do consultor vale para o horário novo.
    expect(gravadoEm("reunioes")).toEqual([
      expect.objectContaining({
        inicio: brt("09:00"),
        fim: brt("09:15"),
        lembreteEnviado: true,
        lembreteConsultorEnviado: false,
      }),
    ]);
  });

  it("a linha do tempo diz de quando para quando e quem mudou, e a Heloísa sai", async () => {
    vi.setSystemTime(brt("07:20"));
    selects.push([{ reuniao: reuniao(), lead: lead() }], [{ email: RODRIGO.email }]);
    retornos.push([{ id: ID }]);
    await mudarHorario(pedir({ novoInicio: "2026-12-28T09:00:00-03:00" }), ctx);

    const [linha] = gravadoEm("interacoes", "insert");
    expect(linha).toMatchObject({ tipo: "reuniao", autorId: RODRIGO.id });
    expect(linha!.conteudo).toMatch(/28\/12 às 08:00 para .*28\/12 às 09:00\. Sem aviso automático ao cliente\./);
    expect(linha!.metadata).toMatchObject({ marcada_por: "consultor", cliente_avisado: false });
    expect(cederVezAoHumano).toHaveBeenCalledWith("lead-1", "contato_manual");
    await Promise.all(depois.map((f) => f()));
    expect(logAction).toHaveBeenCalled();
  });

  it("com aviso: o Google manda o convite e o lembrete volta a valer", async () => {
    vi.setSystemTime(brt("07:20"));
    selects.push([{ reuniao: reuniao({ lembreteEnviado: true }), lead: lead() }], [{ email: RODRIGO.email }]);
    retornos.push([{ id: ID }]);
    await mudarHorario(pedir({ novoInicio: "2026-12-28T15:00:00-03:00", avisarCliente: true }), ctx);
    expect(google[0]!.url).toContain("sendUpdates=all");
    expect(gravadoEm("reunioes")[0]).toMatchObject({ lembreteEnviado: false });
  });

  it("evento apagado no Google: cria outro, sem convidar o cliente, e avisa que o link mudou", async () => {
    vi.setSystemTime(brt("07:20"));
    respostaDoPatch = { status: 200, corpo: { status: "cancelled" } };
    selects.push([{ reuniao: reuniao(), lead: lead() }], [{ email: RODRIGO.email }]);
    retornos.push([{ id: ID }]);
    const res = await mudarHorario(pedir({ novoInicio: "2026-12-28T09:00:00-03:00" }), ctx);
    expect(await res.json()).toMatchObject({ linkNovo: "https://meet.google.com/novo-link-xyz" });
    expect(google.map((c) => c.metodo)).toEqual(["PATCH", "POST"]);
    expect(google[1]!.corpo.attendees).toEqual([]);
    nadaAoCliente();
    expect(gravadoEm("reunioes")[0]).toMatchObject({ googleEventId: "evt-novo" });
  });

  it("o Google não respondeu: nada muda no CRM", async () => {
    vi.setSystemTime(brt("07:20"));
    respostaDoPatch = { status: 500, corpo: { error: "x" } };
    selects.push([{ reuniao: reuniao(), lead: lead() }], [{ email: RODRIGO.email }]);
    const res = await mudarHorario(pedir({ novoInicio: "2026-12-28T09:00:00-03:00" }), ctx);
    expect(res.status).toBe(502);
    expect(escritas).toEqual([]);
  });

  it("registrada no mesmo instante: não muda e a agenda volta ao que o CRM diz", async () => {
    vi.setSystemTime(brt("07:20"));
    selects.push([{ reuniao: reuniao(), lead: lead() }], [{ email: RODRIGO.email }], [reuniao()]);
    retornos.push([]); // o update não achou mais a reunião marcada naquele horário
    const res = await mudarHorario(pedir({ novoInicio: "2026-12-28T09:00:00-03:00" }), ctx);
    expect(res.status).toBe(409);
    expect(gravadoEm("interacoes", "insert")).toEqual([]);
    expect(google.at(-1)!.corpo).toMatchObject({ start: { dateTime: brt("08:00").toISOString() } });
    nadaAoCliente();
  });

  it("outra pessoa da equipe mudou: fica marcado para avisar o consultor", async () => {
    vi.setSystemTime(brt("07:20"));
    quemEstaLogado = GABRIEL;
    selects.push([{ reuniao: reuniao(), lead: lead() }], [{ email: RODRIGO.email }]);
    retornos.push([{ id: ID }]);
    await mudarHorario(pedir({ novoInicio: "2026-12-28T09:00:00-03:00" }), ctx);
    expect(gravadoEm("interacoes", "insert")[0]!.metadata).toMatchObject({ marcada_por: "equipe" });
    expect(avisarConsultorReuniao).toHaveBeenCalledWith(ID);
  });

  it("consultor de outro cliente não mexe", async () => {
    vi.setSystemTime(brt("07:20"));
    selects.push([{ reuniao: reuniao({ consultorId: GABRIEL.id }), lead: lead({ consultorId: GABRIEL.id }) }]);
    const res = await mudarHorario(pedir({ novoInicio: "2026-12-28T09:00:00-03:00" }), ctx);
    expect(res.status).toBe(403);
    expect(google).toEqual([]);
    expect(escritas).toEqual([]);
  });
});

const RESUMO =
  "Quer R$ 300 mil para quitar dívidas, já mandou os documentos e eu volto a ligar na segunda com as opções dos bancos.";

describe("reunião que aconteceu antes da hora (caso do Omar)", () => {
  const omar = () => reuniao({ inicio: brt("12:00"), fim: brt("12:15") });

  it("registra como realizada, com o resumo, no horário de agora", async () => {
    vi.setSystemTime(brt("10:00"));
    selects.push([{ reuniao: omar(), lead: lead({ status: "aguardando_documentacao" }) }], [{ email: RODRIGO.email }]);
    retornos.push([{ id: ID }]);
    const res = await registrar(pedir({ resultado: "realizada", resumo: RESUMO }), ctx);
    expect(res.status).toBe(200);
    // O horário das 12h deixa de existir: sem lembrete, sem "sem registro".
    expect(gravadoEm("reunioes")).toEqual([
      expect.objectContaining({ status: "realizada", inicio: brt("09:45"), fim: brt("10:00") }),
    ]);
    const [linha] = gravadoEm("interacoes", "insert");
    expect(linha).toMatchObject({ tipo: "reuniao", autorId: RODRIGO.id });
    const [frase, ...resumo] = String(linha!.conteudo).split("\n");
    expect(frase).toContain("antes do horário marcado");
    expect(frase).toContain("28/12 às 12:00");
    expect(resumo.join("\n")).toBe(RESUMO);

    // A agenda libera as 12h sem avisar ninguém.
    await Promise.all(depois.map((f) => f()));
    expect(google[0]!.corpo).toMatchObject({ start: { dateTime: brt("09:45").toISOString() } });
    nadaAoCliente();
  });

  it("segue o fluxo do resumo: sem ele não registra", async () => {
    vi.setSystemTime(brt("10:00"));
    selects.push([{ reuniao: omar(), lead: lead() }]);
    const res = await registrar(pedir({ resultado: "realizada", resumo: "ok" }), ctx);
    expect(res.status).toBe(400);
    expect(escritas).toEqual([]);
  });

  it.each(["no_show", "consultor_ausente", "remarcada"])("%s ainda espera o horário", async (resultado) => {
    vi.setSystemTime(brt("10:00"));
    selects.push([{ reuniao: omar(), lead: lead() }]);
    const res = await registrar(pedir({ resultado, novoInicio: "2026-12-29T09:00:00-03:00" }), ctx);
    expect(res.status).toBe(400);
    expect(escritas).toEqual([]);
  });

  it("no horário normal nada mudou no registro", async () => {
    vi.setSystemTime(brt("12:20"));
    selects.push([{ reuniao: omar(), lead: lead() }]);
    retornos.push([{ id: ID }]);
    const res = await registrar(pedir({ resultado: "realizada", resumo: RESUMO }), ctx);
    expect(res.status).toBe(200);
    expect(gravadoEm("reunioes")[0]).not.toHaveProperty("inicio");
    expect(String(gravadoEm("interacoes", "insert")[0]!.conteudo).split("\n")[0]).toBe("✅ Reunião realizada.");
    await Promise.all(depois.map((f) => f()));
    expect(google).toEqual([]);
  });
});

describe("remarcar no registro da reunião", () => {
  const passada = () => {
    vi.setSystemTime(brt("08:30"));
    selects.push(
      [{ reuniao: reuniao(), lead: lead() }],
      [], // o cliente não marcou outra sozinho
      [{ id: RODRIGO.id, email: RODRIGO.email }],
    );
    retornos.push([{ id: "reuniao-nova" }], [{ id: ID }]);
  };

  it("sem aviso: mesmo evento, mesmo link e nenhum lembrete", async () => {
    passada();
    const res = await registrar(
      pedir({ resultado: "remarcada", novoInicio: "2026-12-29T09:00:00-03:00", avisarCliente: false }),
      ctx,
    );
    expect(res.status).toBe(200);
    expect(google.map((c) => c.metodo)).toEqual(["PATCH"]);
    nadaAoCliente();
    expect(gravadoEm("reunioes", "insert")).toEqual([
      expect.objectContaining({
        googleEventId: "evt-1",
        meetLink: "https://meet.google.com/aaa-bbbb-ccc",
        lembreteEnviado: true,
      }),
    ]);
  });

  it("com aviso (padrão): convite novo, como antes", async () => {
    passada();
    await registrar(pedir({ resultado: "remarcada", novoInicio: "2026-12-29T09:00:00-03:00" }), ctx);
    expect(google.map((c) => c.metodo)).toEqual(["POST"]);
    expect(google[0]!.url).toContain("sendUpdates=all");
    expect(google[0]!.corpo.attendees).toEqual([{ email: "cliente@exemplo.test" }]);
    expect(gravadoEm("reunioes", "insert")[0]).toMatchObject({ lembreteEnviado: false });
  });
});

describe("lembrete de 1 hora antes", () => {
  const pendente = {
    reuniaoId: ID,
    leadId: "lead-1",
    inicio: brt("12:00"),
    meetLink: "https://meet.google.com/aaa-bbbb-ccc",
    nome: "Cliente de Teste",
    whatsapp: "+5547900000000",
    email: "cliente@exemplo.test",
    produto: "CGI",
    parceiroId: null,
    parceiroPortalId: null,
    source: "site",
    consultorNome: "Rodrigo",
    consultorEmail: RODRIGO.email,
  };

  it("mudou ou foi registrada depois que a rodada começou: não sai", async () => {
    vi.setSystemTime(brt("11:00"));
    selects.push([pendente], []);
    expect(await processarLembretesReuniao()).toEqual({ candidatos: 1, enviados: 0 });
    expect(enviarTemplateWhatsApp).not.toHaveBeenCalled();
    expect(sendReuniaoLembreteEmail).not.toHaveBeenCalled();
    expect(escritas).toEqual([]);
  });

  it("continua marcada: sai como sempre", async () => {
    vi.setSystemTime(brt("11:00"));
    selects.push([pendente], [{ id: ID }]);
    expect(await processarLembretesReuniao()).toEqual({ candidatos: 1, enviados: 1 });
    expect(enviarTemplateWhatsApp).toHaveBeenCalledTimes(1);
  });
});
