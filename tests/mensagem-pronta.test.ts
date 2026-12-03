import { describe, expect, it } from "vitest";

import {
  dadosQueFaltam,
  listarDados,
  motivoMensagemBloqueada,
  motivoMensagemIndisponivel,
  variaveisSemValor,
} from "@/lib/leads/mensagem-pronta";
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

describe("copiar mensagem com dado em branco", () => {
  it("lista tudo o que falta, na ordem do cadastro", () => {
    expect(
      dadosQueFaltam("{{valor_credito}} {{valor_imovel}} {{cidade}} {{estado}}", {
        ...lead,
        valorCreditoCentavos: null,
        valorImovelCentavos: null,
        cidade: null,
        estado: null,
      }),
    ).toEqual(["o valor buscado", "o valor do imóvel", "a cidade", "o estado"]);
    expect(dadosQueFaltam("Olá, {{primeiro_nome}}!", { ...lead, cidade: null })).toEqual([]);
    expect(dadosQueFaltam("Olá, {{sindico}}", { ...lead, sindico: " " })).toEqual(["o nome do síndico"]);
  });

  it("dado em branco não bloqueia a cópia; link que a ficha não gera bloqueia", () => {
    const semValor = { ...lead, valorImovelCentavos: null };
    expect(motivoMensagemBloqueada("Imóvel de {{valor_imovel}}", pode)).toBeNull();
    expect(motivoMensagemIndisponivel("Imóvel de {{valor_imovel}}", semValor, pode)).toBe(
      "falta o valor do imóvel",
    );
    expect(motivoMensagemBloqueada("Marque em {{link_agenda}}", pode)).toMatch(/agenda/);
    expect(motivoMensagemBloqueada("Envie em {{link_docs}}", { podeGerarLinkDocs: false })).toMatch(/portal/);
  });

  it("escreve a lista de dados por extenso", () => {
    expect(listarDados([])).toBe("");
    expect(listarDados(["a cidade"])).toBe("a cidade");
    expect(listarDados(["o valor buscado", "a cidade"])).toBe("o valor buscado e a cidade");
    expect(listarDados(["o valor buscado", "a cidade", "o estado"])).toBe(
      "o valor buscado, a cidade e o estado",
    );
  });
});

describe("variaveisSemValor", () => {
  it("acha variável que sobrou", () => {
    expect(variaveisSemValor("Oi {{nome}} e {{primero_nome}}")).toEqual(["{{nome}}", "{{primero_nome}}"]);
    expect(variaveisSemValor("Oi, Maria!")).toEqual([]);
  });
});
