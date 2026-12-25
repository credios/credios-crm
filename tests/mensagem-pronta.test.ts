import { describe, expect, it } from "vitest";

import {
  levaLink,
  listarDados,
  motivoMensagemBloqueada,
  motivoParaSegurar,
  pendenciasDoTexto,
  rotulosDasPendencias,
  variaveisSemValor,
} from "@/lib/leads/mensagem-pronta";

describe("o que falta completar", () => {
  it("acha os trechos entre colchetes, na ordem, sem repetir o rótulo", () => {
    const texto = "Crédito de [valor buscado] em [cidade]. Repito: [valor buscado].";
    const p = pendenciasDoTexto(texto);
    expect(p.map((x) => texto.slice(x.inicio, x.fim))).toEqual(["[valor buscado]", "[cidade]", "[valor buscado]"]);
    expect(rotulosDasPendencias(p)).toEqual(["valor buscado", "cidade"]);
  });
  it("texto pronto não tem pendência", () => {
    expect(pendenciasDoTexto("Oi, Ana! Tudo certo (por aqui).")).toEqual([]);
  });
  it("escreve a lista por extenso", () => {
    expect(listarDados([])).toBe("");
    expect(listarDados(["cidade"])).toBe("cidade");
    expect(listarDados(["valor buscado", "cidade"])).toBe("valor buscado e cidade");
    expect(listarDados(["valor buscado", "cidade", "estado"])).toBe("valor buscado, cidade e estado");
  });
});

describe("avisa, mas não trava", () => {
  it("com pendência, segura até a pessoa confirmar", () => {
    const m = motivoParaSegurar("Parcela em [data].", false);
    expect(m).toMatchObject({ tipo: "pendencias", itens: ["data"] });
    expect(motivoParaSegurar("Parcela em [data].", true)).toBeNull();
    expect(motivoParaSegurar("Tudo pronto.", false)).toBeNull();
  });
  it("variável crua não sai nem confirmando", () => {
    expect(variaveisSemValor("Oi {{nome}} e {{primero_nome}}")).toEqual(["{{nome}}", "{{primero_nome}}"]);
    expect(motivoParaSegurar("Oi, {{primero_nome}}!", true)).toMatchObject({ tipo: "variaveis" });
  });
});

describe("mensagem que não serve para este lead", () => {
  const cgi = { podeGerarLinks: true, conversouComHeloisa: false };
  it("link por cliente só existe no crédito com garantia de imóvel", () => {
    expect(levaLink("Envie em {{link_docs}}")).toBe(true);
    expect(levaLink("Oi, {{primeiro_nome}}!")).toBe(false);
    expect(motivoMensagemBloqueada("Envie em {{link_docs}}", cgi)).toBeNull();
    expect(motivoMensagemBloqueada("Marque em {{link_agenda}}", cgi)).toBeNull();
    expect(motivoMensagemBloqueada("Marque em {{link_agenda}}", { ...cgi, podeGerarLinks: false })).toMatch(/link/);
  });
  it("dado em branco não bloqueia: vira colchete e a pessoa completa", () => {
    expect(motivoMensagemBloqueada("Imóvel de {{valor_imovel}}", cgi)).toBeNull();
  });
});
