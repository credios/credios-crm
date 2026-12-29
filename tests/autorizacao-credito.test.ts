import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ ja: [] as { id: string }[], inseridos: [] as Record<string, unknown>[], falhar: false }));
vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => banco.ja }) }) }),
    insert: () => ({
      values: async (v: Record<string, unknown>) => {
        if (banco.falhar) throw new Error("banco fora");
        banco.inseridos.push(v);
      },
    }),
  },
}));

import { registrarAutorizacaoCredito } from "@/lib/leads/autorizacao-credito";
import { eventoPermitido } from "@/lib/mcp/regras";
import { webhookLeadPayloadSchema } from "@/lib/validators/webhook";

const autorizacao_credito = {
  versao: "2026-12-29",
  texto: "Ao concluir, você autoriza a Credios e as instituições de crédito parceiras a consultar o seu histórico.",
  aceito_em: "2026-12-29T14:00:00.000Z",
  pagina_parceiras: "/instituicoes-parceiras",
  parceiras: ["ASA", "Creditas"],
  parceiras_conferidas_em: "2026-12-28",
};
const base = { nome: "Fulano de Tal", whatsapp: "+5511999999999" };
const envioId = "3f0e4a4e-95b1-4b7a-9f3e-0a1b2c3d4e5f";
const aceite = {
  autorizacao: autorizacao_credito,
  cpf: "123.456.789-09",
  ip: "203.0.113.7",
  userAgent: "Mozilla/5.0",
  envioId,
};

beforeEach(() => {
  banco.ja = [];
  banco.inseridos = [];
  banco.falhar = false;
});

describe("aceite do SCR no webhook", () => {
  it("aceita o bloco do site", () => {
    expect(webhookLeadPayloadSchema.parse({ ...base, autorizacao_credito }).autorizacao_credito).toEqual(autorizacao_credito);
  });

  it("bloco ausente ou fora do formato não derruba o lead", () => {
    for (const ruim of [undefined, "sim", {}, { ...autorizacao_credito, aceito_em: "ontem" }, { ...autorizacao_credito, texto: "" }]) {
      const r = webhookLeadPayloadSchema.safeParse({ ...base, autorizacao_credito: ruim });
      expect(r.success).toBe(true);
      expect(r.data?.autorizacao_credito).toBeUndefined();
    }
  });
});

describe("registrarAutorizacaoCredito", () => {
  it("guarda texto, hora, IP, navegador, CPF e a lista de parceiras do dia", async () => {
    await registrarAutorizacaoCredito("l1", aceite);
    expect(banco.inseridos).toHaveLength(1);
    expect(banco.inseridos[0]).toMatchObject({
      leadId: "l1",
      autorId: null,
      tipo: "evento_sistema",
      metadata: {
        kind: "autorizacao_credito",
        ...autorizacao_credito,
        cpf: "123.456.789-09",
        ip: "203.0.113.7",
        user_agent: "Mozilla/5.0",
        envio_id: envioId,
      },
    });
  });

  it("o mesmo envio repetido não vira dois registros", async () => {
    banco.ja = [{ id: "i1" }];
    await registrarAutorizacaoCredito("l1", aceite);
    expect(banco.inseridos).toHaveLength(0);
  });

  it("falha do banco não derruba a entrada do lead", async () => {
    banco.falhar = true;
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(registrarAutorizacaoCredito("l1", aceite)).resolves.toBeUndefined();
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });

  it("não sai pelo conector do Claude (tem IP e CPF)", async () => {
    await registrarAutorizacaoCredito("l1", aceite);
    const [i] = banco.inseridos as { tipo: string; conteudo: string; metadata: unknown }[];
    expect(eventoPermitido(i!)).toBe(false);
  });
});
