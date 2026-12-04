import { describe, expect, it } from "vitest";

import {
  bateComBusca,
  contarPorFiltro,
  emTriagem,
  escaparLike,
  lerFiltroParceiros,
  lerSegmentoParceiro,
  padraoDeBusca,
  pertenceAoFiltro,
  significadoDoStatusParceiro,
  termoDeBuscaParceiro,
} from "@/lib/parceiros/filtros";

const lista = [
  { status: "novo", consultorId: null },
  { status: "novo", consultorId: null },
  { status: "novo", consultorId: "u1" },
  { status: "em_contato", consultorId: "u1" },
  { status: "convidado_portal", consultorId: "u2" },
  { status: "ativo", consultorId: "u1" },
  { status: "ativo", consultorId: null },
  { status: "perdido", consultorId: "u1" },
];

describe("filtros da lista de parceiros", () => {
  it("lê o filtro da URL e cai em 'todos' quando não conhece", () => {
    expect(lerFiltroParceiros("triagem")).toBe("triagem");
    expect(lerFiltroParceiros("andamento")).toBe("andamento");
    expect(lerFiltroParceiros("qualquer")).toBe("todos");
    expect(lerFiltroParceiros(undefined)).toBe("todos");
    expect(lerFiltroParceiros("")).toBe("todos");
  });

  it("segmento desconhecido é ignorado", () => {
    expect(lerSegmentoParceiro("corretor")).toBe("corretor");
    expect(lerSegmentoParceiro("astronauta")).toBeNull();
    expect(lerSegmentoParceiro(null)).toBeNull();
  });

  it("triagem é candidato novo sem responsável", () => {
    expect(emTriagem({ status: "novo", consultorId: null })).toBe(true);
    expect(emTriagem({ status: "novo", consultorId: "u1" })).toBe(false);
    expect(emTriagem({ status: "ativo", consultorId: null })).toBe(false);
  });

  it("cada filtro pega o que o nome diz", () => {
    expect(lista.filter((p) => pertenceAoFiltro(p, "triagem"))).toHaveLength(2);
    // "Em andamento" inclui os novos (a triagem é um recorte dele).
    expect(lista.filter((p) => pertenceAoFiltro(p, "andamento"))).toHaveLength(5);
    expect(lista.filter((p) => pertenceAoFiltro(p, "ativos"))).toHaveLength(2);
    expect(lista.filter((p) => pertenceAoFiltro(p, "perdidos"))).toHaveLength(1);
    expect(lista.filter((p) => pertenceAoFiltro(p, "todos"))).toHaveLength(lista.length);
  });

  it("os contadores batem com o que cada filtro devolve", () => {
    expect(contarPorFiltro(lista)).toEqual({
      todos: 8,
      triagem: 2,
      andamento: 5,
      ativos: 2,
      esfriando: 0,
      inativos: 0,
      perdidos: 1,
    });
    expect(contarPorFiltro([])).toEqual({
      todos: 0,
      triagem: 0,
      andamento: 0,
      ativos: 0,
      esfriando: 0,
      inativos: 0,
      perdidos: 0,
    });
  });

  it("o status do parceiro tem um matiz por significado", () => {
    expect(significadoDoStatusParceiro("novo")).toBe("info");
    expect(significadoDoStatusParceiro("em_contato")).toBe("neutral");
    expect(significadoDoStatusParceiro("reuniao")).toBe("neutral");
    expect(significadoDoStatusParceiro("proposta_enviada")).toBe("neutral");
    expect(significadoDoStatusParceiro("convidado_portal")).toBe("neutral");
    expect(significadoDoStatusParceiro("ativo")).toBe("success");
    expect(significadoDoStatusParceiro("perdido")).toBe("danger");
  });
});

describe("busca de parceiros por nome ou empresa", () => {
  it("limpa o termo e ignora texto vazio", () => {
    expect(termoDeBuscaParceiro("  Maria   Souza ")).toBe("Maria Souza");
    expect(termoDeBuscaParceiro("   ")).toBeNull();
    expect(termoDeBuscaParceiro(undefined)).toBeNull();
    expect(termoDeBuscaParceiro("a".repeat(200))).toHaveLength(80);
  });

  it("escapa os curingas do LIKE para valerem como texto", () => {
    expect(escaparLike("100%")).toBe("100\\%");
    expect(escaparLike("a_b")).toBe("a\\_b");
    expect(escaparLike("c:\\x")).toBe("c:\\\\x");
    expect(padraoDeBusca("Imob%")).toBe("%Imob\\%%");
  });

  it("acha pelo nome e pela empresa, sem diferenciar maiúsculas", () => {
    const p = { nome: "Maria Souza", empresa: "Souza Imóveis" };
    expect(bateComBusca(p, "maria")).toBe(true);
    expect(bateComBusca(p, "IMÓVEIS")).toBe(true);
    expect(bateComBusca(p, "pedro")).toBe(false);
    expect(bateComBusca({ nome: "Pedro", empresa: null }, "souza")).toBe(false);
    expect(bateComBusca(p, null)).toBe(true);
  });
});
