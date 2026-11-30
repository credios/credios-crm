import { describe, expect, it } from "vitest";

import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";

describe("mensagens de erro", () => {
  it("usa a forma 'Não foi possível <ação>. <o que fazer>.'", () => {
    expect(naoFoiPossivel("salvar a regra")).toBe("Não foi possível salvar a regra. Tente de novo.");
    expect(naoFoiPossivel("enviar", "Verifique a conexão.")).toBe(
      "Não foi possível enviar. Verifique a conexão.",
    );
  });

  it("sem mensagem da API, cai no texto padrão (nunca 'Falha (500)')", () => {
    expect(mensagemDeErro({}, "salvar o usuário")).toBe(
      "Não foi possível salvar o usuário. Tente de novo.",
    );
    expect(mensagemDeErro(null, "salvar o usuário")).not.toMatch(/500|Falha/);
    expect(mensagemDeErro({ error: "  " }, "salvar o usuário")).toMatch(/^Não foi possível/);
  });

  it("mensagem da API em português vale como está", () => {
    expect(mensagemDeErro({ error: "Já existe status com essa chave" }, "criar")).toBe(
      "Já existe status com essa chave",
    );
  });

  it("códigos curtos em inglês viram frases", () => {
    expect(mensagemDeErro({ error: "unauthorized" }, "criar")).toMatch(/sessão expirou/);
    expect(mensagemDeErro({ error: "forbidden" }, "criar")).toMatch(/permissão/);
    expect(mensagemDeErro({ error: "validation failed" }, "criar")).toMatch(/Confira os dados/);
  });
});
