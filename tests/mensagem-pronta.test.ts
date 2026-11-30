import { describe, expect, it } from "vitest";

import { motivoMensagemIndisponivel, variaveisSemValor } from "@/lib/leads/mensagem-pronta";
import type { TemplateLeadVars } from "@/lib/templates";

const lead: TemplateLeadVars = {
  nome: "Cliente Teste",
  cidade: "Blumenau",
  estado: "SC",
  valorCreditoCentavos: 30_000_000,
  valorImovelCentavos: 80_000_000,
  consultor: "Rodrigo",
};
const pode = { podeGerarLinkDocs: true };

describe("motivoMensagemIndisponivel", () => {
  it("mensagem com tudo preenchido está disponível", () => {
    expect(
      motivoMensagemIndisponivel("Olá, {{primeiro_nome}}! Crédito de {{valor_credito}}.", lead, pode),
    ).toBeNull();
  });

  it("aponta o valor do imóvel que falta", () => {
    expect(
      motivoMensagemIndisponivel("Imóvel de {{valor_imovel}}", { ...lead, valorImovelCentavos: null }, pode),
    ).toBe("falta o valor do imóvel");
  });

  it("aponta o valor buscado, a cidade e o estado", () => {
    expect(
      motivoMensagemIndisponivel("{{valor_credito}}", { ...lead, valorCreditoCentavos: null }, pode),
    ).toBe("falta o valor buscado");
    expect(motivoMensagemIndisponivel("em {{cidade}}", { ...lead, cidade: null }, pode)).toBe(
      "falta a cidade",
    );
    expect(motivoMensagemIndisponivel("em {{estado}}", { ...lead, estado: null }, pode)).toBe(
      "falta o estado",
    );
  });

  it("síndico em branco impede a mensagem de condomínio", () => {
    expect(motivoMensagemIndisponivel("Olá, {{sindico}}", { ...lead, sindico: "  " }, pode)).toBe(
      "falta o nome do síndico",
    );
    expect(motivoMensagemIndisponivel("Olá, {{sindico}}", { ...lead, sindico: "Ana" }, pode)).toBeNull();
  });

  it("link do portal exige permissão; link da agenda nunca sai pela ficha", () => {
    expect(motivoMensagemIndisponivel("Envie em {{link_docs}}", lead, pode)).toBeNull();
    expect(
      motivoMensagemIndisponivel("Envie em {{link_docs}}", lead, { podeGerarLinkDocs: false }),
    ).toMatch(/portal/);
    expect(motivoMensagemIndisponivel("Marque em {{link_agenda}}", lead, pode)).toMatch(/agenda/);
  });
});

describe("variaveisSemValor", () => {
  it("acha variável que sobrou", () => {
    expect(variaveisSemValor("Oi {{nome}} e {{primero_nome}}")).toEqual(["{{nome}}", "{{primero_nome}}"]);
    expect(variaveisSemValor("Oi, Maria!")).toEqual([]);
  });
});
