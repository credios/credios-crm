import { describe, expect, it } from "vitest";

import { chaveDoStatus } from "@/components/configuracoes/status-chave";

// A API só aceita `^[a-z][a-z0-9_]*$`, de 2 a 50 caracteres.
const VALIDA = /^[a-z][a-z0-9_]{1,49}$/;

describe("chaveDoStatus", () => {
  it("gera a chave a partir do nome, sem acento nem símbolo", () => {
    expect(chaveDoStatus("Aguardando avaliação")).toBe("aguardando_avaliacao");
    expect(chaveDoStatus("  Visita  técnica! ")).toBe("visita_tecnica");
    expect(chaveDoStatus("Em análise / jurídico")).toBe("em_analise_juridico");
  });

  it("nome que começa por número ganha prefixo para começar com letra", () => {
    const chave = chaveDoStatus("1º contato");
    expect(chave).toBe("status_1_contato");
    expect(chave).toMatch(VALIDA);
  });

  it("nome só com símbolos ou de uma letra continua válido", () => {
    expect(chaveDoStatus("???")).toBe("status");
    expect(chaveDoStatus("X")).toMatch(VALIDA);
  });

  it("corta em 50 caracteres sem terminar em sublinhado", () => {
    const chave = chaveDoStatus("Etapa " + "muito longa ".repeat(10));
    expect(chave.length).toBeLessThanOrEqual(50);
    expect(chave).toMatch(VALIDA);
    expect(chave.endsWith("_")).toBe(false);
  });

  it("evita chave que já existe", () => {
    expect(chaveDoStatus("Novo", ["novo"])).toBe("novo_2");
    expect(chaveDoStatus("Novo", ["novo", "novo_2"])).toBe("novo_3");
    expect(chaveDoStatus("Perdido", ["novo"])).toBe("perdido");
  });

  it("a variante numerada também cabe nos 50 caracteres", () => {
    const base = chaveDoStatus("a".repeat(80));
    const outra = chaveDoStatus("a".repeat(80), [base]);
    expect(outra.length).toBeLessThanOrEqual(50);
    expect(outra).not.toBe(base);
    expect(outra).toMatch(VALIDA);
  });
});
