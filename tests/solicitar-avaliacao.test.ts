import { beforeEach, describe, expect, it, vi } from "vitest";

const LEAD = "11111111-1111-4111-8111-111111111111";
const m = vi.hoisted(() => ({
  selects: [] as unknown[][],
  inserido: [{ id: "int-1" }] as unknown[],
  updates: [] as Record<string, unknown>[],
  apagados: 0,
  inserts: [] as Record<string, unknown>[],
  enviar: vi.fn(),
  bloqueado: vi.fn(),
  contato: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => {
  const select = () => {
    const q = { from: () => q, where: () => q, limit: async () => m.selects.shift() ?? [] };
    return q;
  };
  return {
    db: {
      select,
      insert: () => ({
        values: (v: Record<string, unknown>) => {
          m.inserts.push(v);
          return { onConflictDoNothing: () => ({ returning: async () => m.inserido }) };
        },
      }),
      update: () => ({ set: (v: Record<string, unknown>) => ({ where: async () => void m.updates.push(v) }) }),
      delete: () => ({ where: async () => void m.apagados++ }),
    },
  };
});
vi.mock("@/lib/whatsapp/meta", () => ({ enviarTemplateWhatsApp: m.enviar }));
vi.mock("@/lib/whatsapp/handoff", () => ({ consultorFezContato: m.contato }));
vi.mock("@/lib/whatsapp/bloqueio", () => ({
  contatoBloqueado: m.bloqueado,
  chaveTelefone: (t: string) => t.replace(/\D/g, "").slice(-8),
}));

import { POST } from "@/app/api/cron/solicitar-avaliacao/route";
import { solicitarAvaliacao } from "@/lib/avaliacao/solicitar";
import { textoAvaliacao, variaveisAvaliacao } from "@/lib/avaliacao/texto";

const lead = (extra = {}) => ({
  id: LEAD,
  nome: "Ana Exemplo da Silva",
  produto: "CGI",
  status: "fechado",
  consultorId: "u1",
  whatsapp: "+5511900000001",
  ...extra,
});
/** lead, consultor, outro lead com o mesmo telefone, envio anterior (só ao conferir) */
const banco = (l: unknown, outro: unknown[] = [], ja: unknown[] = []) => {
  m.selects = [[l], [{ nome: "Rodrigo Exemplo" }], outro, ja];
};

beforeEach(() => {
  m.inserido = [{ id: "int-1" }];
  m.updates = [];
  m.inserts = [];
  m.apagados = 0;
  m.enviar.mockReset().mockResolvedValue({ ok: true, status: 200, id: "wamid.1" });
  m.bloqueado.mockReset().mockResolvedValue(false);
  m.contato.mockReset().mockResolvedValue(true);
});

describe("solicitação de avaliação no Google", () => {
  it("monta o texto com o primeiro nome do cliente e do consultor", () => {
    const t = textoAvaliacao(variaveisAvaliacao({ leadNome: " Ana Exemplo ", consultorNome: "Rodrigo Exemplo" }));
    expect(t).toContain("Oi, Ana!");
    expect(t).toContain("atendimento do Rodrigo.");
    expect(t).not.toMatch(/undefined|\{\{|estrela|nota 5/);
  });

  it("conferir não envia nem grava", async () => {
    banco(lead());
    expect(await solicitarAvaliacao(LEAD, true)).toMatchObject({ ok: true, enviado: false });
    expect(m.enviar).not.toHaveBeenCalled();
    expect(m.inserts).toHaveLength(0);
  });

  it("envia o modelo, guarda o wamid e deixa a resposta com o consultor", async () => {
    banco(lead());
    expect(await solicitarAvaliacao(LEAD, false)).toMatchObject({ ok: true, enviado: true });
    expect(m.enviar).toHaveBeenCalledWith("5511900000001", "avaliacao_google_ano_novo", "pt_BR", ["Ana", "Rodrigo"]);
    expect(m.updates[0]!.metadata).toMatchObject({ wamid: "wamid.1", aviso_consultor_assumiu: true });
    expect(m.updates[0]!.metadata).not.toHaveProperty("entrega");
  });

  it("não envia duas vezes ao mesmo telefone", async () => {
    banco(lead());
    m.inserido = [];
    expect(await solicitarAvaliacao(LEAD, false)).toMatchObject({ ok: false });
    expect(m.enviar).not.toHaveBeenCalled();
  });

  it("recusa do Meta apaga o registro; sem resposta, o registro fica", async () => {
    banco(lead());
    m.enviar.mockResolvedValue({ ok: false, status: 400, error: "modelo pausado" });
    expect(await solicitarAvaliacao(LEAD, false)).toEqual({ ok: false, motivo: "modelo pausado" });
    expect(m.apagados).toBe(1);

    banco(lead());
    m.enviar.mockResolvedValue({ ok: false, status: 0, error: "timeout" });
    expect(await solicitarAvaliacao(LEAD, false)).toMatchObject({ ok: false });
    expect(m.apagados).toBe(1);
    expect(m.updates.at(-1)!.metadata).toMatchObject({ entrega: "failed" });
  });

  it.each([
    ["telefone em outro cadastro", () => banco(lead(), [{ id: "outro" }])],
    ["desqualificado", () => banco(lead({ status: "desqualificado" }))],
    ["condomínio", () => banco(lead({ produto: "CONDOMINIO" }))],
    ["sem WhatsApp", () => banco(lead({ whatsapp: null }))],
    ["bloqueado", () => (banco(lead()), m.bloqueado.mockResolvedValue(true))],
    ["sem contato do consultor", () => (banco(lead()), m.contato.mockResolvedValue(false))],
  ])("não envia: %s", async (_, preparar) => {
    preparar();
    expect((await solicitarAvaliacao(LEAD, false)).ok).toBe(false);
    expect(m.enviar).not.toHaveBeenCalled();
    expect(m.inserts).toHaveLength(0);
  });

  it("a rota exige o segredo e só envia com enviar: true", async () => {
    vi.stubEnv("CRON_SECRET", "s3");
    const chamar = (auth: string, corpo: unknown) =>
      POST(new Request("http://x", { method: "POST", headers: { authorization: auth }, body: JSON.stringify(corpo) }) as never);
    expect((await chamar("Bearer errado", { leadId: LEAD })).status).toBe(401);
    expect((await chamar("Bearer s3", { leadId: "x" })).status).toBe(400);
    banco(lead());
    expect((await chamar("Bearer s3", { leadId: LEAD })).status).toBe(200);
    expect(m.enviar).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
