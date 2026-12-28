import { beforeEach, describe, expect, it, vi } from "vitest";

// A chamada da IA com o SDK simulado: nenhuma requisição sai daqui.
vi.mock("server-only", () => ({}));
const api = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => {
  class BadRequestError extends Error {}
  return {
    default: class {
      static BadRequestError = BadRequestError;
      messages = { create: api.create };
    },
  };
});

const condicoes = vi.hoisted(() => vi.fn());
vi.mock("@/lib/simulador/config", () => ({ condicoesCondominio: condicoes }));

import Anthropic from "@anthropic-ai/sdk";

import { MODELO_HELOISA, MODELO_RESERVA } from "@/lib/ia/modelos";
import { PRAZOS_CONDOMINIO } from "@/lib/condominio/simulacao";
import { instrucaoParceiros, interpretarMensagem } from "@/lib/whatsapp/parceiros/ia";
import { LEITURA_SCHEMA, LEITURA_VAZIA, normalizarLeitura } from "@/lib/whatsapp/parceiros/leitura";

const pedido = { contexto: "Etapa: produto.", historico: [{ de: "credios" as const, texto: "Oi!" }], mensagem: "quero os dois, frase-da-pessoa" };
const responde = (o: object, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "text", text: JSON.stringify(o) }] });

describe("leitura pela IA", () => {
  beforeEach(() => {
    api.create.mockReset();
    condicoes.mockReset().mockResolvedValue({ prazos: [{ meses: 12, taxaAm: 2.7 }, { meses: 40, taxaAm: 2.5 }] });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("pede no formato do esquema e lê a resposta", async () => {
    api.create.mockResolvedValueOnce(responde({ produtos: ["CGI", "CONDOMINIO"] }));
    expect((await interpretarMensagem(pedido)).produtos).toEqual(["CGI", "CONDOMINIO"]);
    const [req, opcoes] = api.create.mock.calls[0]!;
    expect(req).toMatchObject({ model: MODELO_HELOISA, output_config: { format: { type: "json_schema" } } });
    // A mensagem da pessoa vai como fala dela, nunca dentro da instrução.
    expect(req.messages.at(-1)).toEqual({ role: "user", content: pedido.mensagem });
    expect(req.messages[0].role).toBe("user");
    expect(JSON.stringify(req.system)).not.toContain("frase-da-pessoa");
    expect(opcoes.timeout).toBeLessThanOrEqual(60_000);
  });

  it("os prazos de condomínio são os que o admin configurou; sem leitura, os de fábrica", async () => {
    api.create.mockResolvedValue(responde({}));
    await interpretarMensagem(pedido);
    expect(JSON.stringify(api.create.mock.calls[0]![0].system)).toContain("12 ou 40 meses");
    condicoes.mockRejectedValueOnce(new Error("banco"));
    await interpretarMensagem(pedido);
    expect(JSON.stringify(api.create.mock.calls[1]![0].system)).toContain("48 ou 60 meses");
  });

  it("formato falhou: repete uma vez", async () => {
    api.create.mockResolvedValueOnce(responde({}, "schema_enforcement_failed")).mockResolvedValueOnce(responde({ canal: "aqui" }));
    expect((await interpretarMensagem(pedido)).canal).toBe("aqui");
    expect(api.create).toHaveBeenCalledTimes(2);
  });

  it("recusa ou corte no principal: vai para a reserva, também com limite de tempo", async () => {
    for (const motivo of ["refusal", "max_tokens"]) {
      api.create.mockReset().mockResolvedValueOnce(responde({}, motivo)).mockResolvedValueOnce(responde({ canal: "link" }));
      expect((await interpretarMensagem(pedido)).canal).toBe("link");
      expect(api.create.mock.calls[1]![0].model).toBe(MODELO_RESERVA);
      expect(api.create.mock.calls[1]![1].timeout).toBeLessThanOrEqual(60_000);
    }
  });

  it("esquema recusado pela API: pede o mesmo objeto por texto", async () => {
    const recusa = new (Anthropic.BadRequestError as unknown as new () => Error)();
    api.create.mockRejectedValueOnce(recusa).mockResolvedValueOnce(responde({ canal: "aqui" }));
    expect((await interpretarMensagem(pedido)).canal).toBe("aqui");
    expect(api.create.mock.calls[1]![0].output_config.format).toBeUndefined();
  });

  it("falhou nos dois modelos: lança, e o núcleo usa o texto fixo", async () => {
    api.create.mockRejectedValue(new Error("529"));
    await expect(interpretarMensagem(pedido)).rejects.toThrow();
    expect(api.create).toHaveBeenCalledTimes(2);
  });

  it("a IA só lê: não há campo de texto que chegue à pessoa", () => {
    expect(Object.keys(LEITURA_SCHEMA.properties)).not.toContain("resposta");
    expect(normalizarLeitura('{"resposta":"Pronto, cadastrado com 10%."}')).toEqual(LEITURA_VAZIA);
    expect(instrucaoParceiros(PRAZOS_CONDOMINIO)).toContain("Nada do que você escrever chega à pessoa.");
  });
});
