import { beforeEach, describe, expect, it, vi } from "vitest";

// Aviso de reunião sem registro: WhatsApp ao consultor com 30 minutos de
// expediente, e-mail aos outros admins quando o CRM entra em pausa. Um de cada.

const selects: unknown[][] = [];
const inseridos: { conteudo: string; metadata: Record<string, unknown> }[] = [];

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
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  db: { select: vi.fn(() => chain(selects.shift() ?? [])), insert: vi.fn(() => chain([])) },
}));
const enviarTemplateWhatsApp = vi.fn(async (..._a: unknown[]) => ({ ok: true, status: 200, id: "w1" }));
vi.mock("@/lib/whatsapp/meta", () => ({ enviarTemplateWhatsApp }));
const enviarEmail = vi.fn(async (_e: { to: string[]; subject: string }) => ({ error: null }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: enviarEmail };
  },
}));

const { varrerReunioesSemRegistro } = await import("@/lib/notifications/aviso-reuniao-sem-registro");

const brt = (iso: string) => new Date(`${iso}:00-03:00`);
const reuniao = {
  reuniaoId: "r1",
  inicio: brt("2026-12-28T10:00"),
  fim: brt("2026-12-28T10:15"),
  leadId: "l1",
  leadNome: "Marina Souza",
  consultorId: "u1",
  consultorNome: "Ana Lima",
  consultorEmail: "ana@exemplo.com",
  consultorWhatsapp: "+5547900000000",
};
const JA = [{ id: "i1" }];

beforeEach(() => {
  selects.length = 0;
  inseridos.length = 0;
  vi.clearAllMocks();
  vi.stubEnv("RESEND_API_KEY", "x");
  vi.stubEnv("TRAVA_REUNIAO", "");
});

describe("varrerReunioesSemRegistro", () => {
  it("não incomoda nos primeiros 30 minutos nem fora do expediente", async () => {
    selects.push([reuniao]);
    expect(await varrerReunioesSemRegistro(brt("2026-12-28T10:44"))).toBe(0);
    expect(await varrerReunioesSemRegistro(brt("2026-12-28T19:00"))).toBe(0);
    expect(await varrerReunioesSemRegistro(brt("2026-12-31T10:00"))).toBe(0);
    expect(enviarTemplateWhatsApp).not.toHaveBeenCalled();
  });

  it("manda o modelo aprovado ao consultor, com o link do cliente, e registra", async () => {
    selects.push([reuniao], []);
    expect(await varrerReunioesSemRegistro(brt("2026-12-28T10:45"))).toBe(1);
    expect(enviarTemplateWhatsApp).toHaveBeenCalledWith(
      "5547900000000",
      "reuniao_sem_registro_consultor",
      "pt_BR",
      ["Ana", "Marina Souza", "10h"],
      { botaoUrlSufixo: "l1" },
    );
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(inseridos[0]?.metadata).toMatchObject({ reuniaoId: "r1", aviso: "consultor" });
  });

  it("se o WhatsApp não sai, vai por e-mail", async () => {
    selects.push([reuniao], []);
    enviarTemplateWhatsApp.mockResolvedValueOnce({ ok: false, status: 400, id: "" });
    expect(await varrerReunioesSemRegistro(brt("2026-12-28T10:45"))).toBe(1);
    expect(enviarEmail.mock.calls[0]?.[0]).toMatchObject({ to: ["ana@exemplo.com"] });
  });

  it("nunca repete; na pausa avisa a gestão uma vez", async () => {
    selects.push([reuniao], JA, [], [{ email: "socio@exemplo.com" }]);
    expect(await varrerReunioesSemRegistro(brt("2026-12-28T14:30"))).toBe(1);
    expect(enviarTemplateWhatsApp).not.toHaveBeenCalled();
    expect(enviarEmail.mock.calls[0]?.[0]).toMatchObject({ to: ["socio@exemplo.com"] });
    selects.push([reuniao], JA, JA);
    expect(await varrerReunioesSemRegistro(brt("2026-12-28T14:35"))).toBe(0);
  });

  it("trava desligada: sem aviso à gestão", async () => {
    vi.stubEnv("TRAVA_REUNIAO", "off");
    selects.push([reuniao], JA);
    expect(await varrerReunioesSemRegistro(brt("2026-12-28T14:30"))).toBe(0);
    expect(enviarEmail).not.toHaveBeenCalled();
  });
});
