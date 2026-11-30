import { describe, expect, it } from "vitest";

import {
  chegouHa,
  contarRecortes,
  ehParado,
  ltvForaDaPolitica,
  ltvPercent,
  motivoSemDono,
  noRecorte,
  recorteInicial,
  rotuloHeloisa,
} from "@/lib/leads/triagem";

const agora = new Date("2026-11-30T12:00:00-03:00");
const diasAtras = (n: number) => new Date(agora.getTime() - n * 24 * 60 * 60 * 1000);

describe("recortes da tela Sem dono", () => {
  it("parado é o que chegou há MAIS de 30 dias", () => {
    expect(ehParado(diasAtras(30), agora)).toBe(false);
    expect(ehParado(new Date(diasAtras(30).getTime() - 1000), agora)).toBe(true);
    expect(ehParado(diasAtras(72), agora)).toBe(true);
    expect(ehParado(diasAtras(2), agora)).toBe(false);
  });

  it("conta recentes, parados e todos (a soma fecha)", () => {
    const chegadas = [diasAtras(1), diasAtras(5), diasAtras(31), diasAtras(45), diasAtras(90)];
    const c = contarRecortes(chegadas, agora);
    expect(c).toEqual({ recentes: 2, parados: 3, todos: 5 });
    expect(c.recentes + c.parados).toBe(c.todos);
  });

  it("filtra a lista pelo recorte", () => {
    const chegadas = [diasAtras(1), diasAtras(40)];
    expect(chegadas.filter((c) => noRecorte("recentes", c, agora))).toHaveLength(1);
    expect(chegadas.filter((c) => noRecorte("parados", c, agora))).toHaveLength(1);
    expect(chegadas.filter((c) => noRecorte("todos", c, agora))).toHaveLength(2);
  });

  it("abre em Recentes se houver algum; senão em Todos", () => {
    expect(recorteInicial({ recentes: 3, parados: 25, todos: 28 })).toBe("recentes");
    expect(recorteInicial({ recentes: 0, parados: 25, todos: 25 })).toBe("todos");
    expect(recorteInicial({ recentes: 0, parados: 0, todos: 0 })).toBe("todos");
  });
});

describe("chegouHa", () => {
  it("encurta a idade para a coluna estreita", () => {
    expect(chegouHa(new Date(agora.getTime() - 5 * 60_000), agora)).toBe("há 5 min");
    expect(chegouHa(new Date(agora.getTime() - 3 * 3_600_000), agora)).toBe("há 3 h");
    expect(chegouHa(diasAtras(12), agora)).toBe("há 12 d");
    expect(chegouHa(diasAtras(59), agora)).toBe("há 59 d");
    expect(chegouHa(diasAtras(95), agora)).toBe("há 3 m");
    expect(chegouHa(diasAtras(400), agora)).toBe("há 1 a");
  });
});

describe("LTV", () => {
  it("é o crédito sobre o imóvel, em %", () => {
    expect(ltvPercent(20_000_000, 50_000_000)).toBe(40);
    expect(ltvPercent(36_000_000, 50_000_000)).toBe(72);
  });

  it("sem crédito ou sem imóvel não há LTV", () => {
    expect(ltvPercent(null, 50_000_000)).toBeNull();
    expect(ltvPercent(20_000_000, null)).toBeNull();
    expect(ltvPercent(20_000_000, 0)).toBeNull();
  });

  it("acima de 60% fica fora da política; 60% ainda cabe", () => {
    expect(ltvForaDaPolitica(60)).toBe(false);
    expect(ltvForaDaPolitica(61)).toBe(true);
    expect(ltvForaDaPolitica(72)).toBe(true);
    expect(ltvForaDaPolitica(40)).toBe(false);
    expect(ltvForaDaPolitica(null)).toBe(false);
  });

  it("60,4% arredonda para 60 e não é marcado (o que se vê é o que vale)", () => {
    expect(ltvPercent(30_200_000, 50_000_000)).toBe(60);
    expect(ltvForaDaPolitica(ltvPercent(30_200_000, 50_000_000))).toBe(false);
  });
});

describe("rotuloHeloisa", () => {
  it("traduz o estado da qualificação por WhatsApp", () => {
    expect(rotuloHeloisa(null)).toBe("Não abordou");
    expect(rotuloHeloisa("")).toBe("Não abordou");
    expect(rotuloHeloisa("template_enviado")).toBe("Sem resposta");
    expect(rotuloHeloisa("em_andamento")).toBe("Conversando");
    expect(rotuloHeloisa("agendando")).toBe("Conversando");
    expect(rotuloHeloisa("remarcando")).toBe("Conversando");
    expect(rotuloHeloisa("agenda")).toBe("Reunião marcada");
    expect(rotuloHeloisa("optout")).toBe("Pediu pausa");
    expect(rotuloHeloisa("concluida")).toBe("Concluída");
  });
});

describe("motivoSemDono", () => {
  it("lê a frase dos eventos que o sistema gravou", () => {
    expect(motivoSemDono([{ conteudo: "Lead criado via webhook (pool_default)" }])).toBe(
      "Chegou pelo site e nenhuma regra de distribuição se aplicou.",
    );
    expect(
      motivoSemDono([{ conteudo: "Lead criado via webhook (pool_default) — possível duplicidade por CPF" }]),
    ).toBe("Chegou pelo site e nenhuma regra de distribuição se aplicou.");
    expect(motivoSemDono([{ conteudo: "Lead criado via webhook (Alta renda)" }])).toBe(
      "Chegou pelo site e a regra “Alta renda” mandou para sem dono.",
    );
    expect(motivoSemDono([{ conteudo: "Lead criado manualmente por Gabriel" }])).toBe(
      "Criado à mão por Gabriel, sem consultor.",
    );
  });

  it("o evento mais recente vale (devolvido depois de criado)", () => {
    expect(
      motivoSemDono([
        { conteudo: "Lead movido para pool não-atribuído" },
        { conteudo: "Lead atribuído (de pool para 1111-2222)" },
        { conteudo: "Lead criado via webhook (pool_default)" },
      ]),
    ).toBe("Alguém tirou o consultor e devolveu o lead para sem dono.");
  });

  it("sem pista no histórico devolve null", () => {
    expect(motivoSemDono([])).toBeNull();
    expect(motivoSemDono([{ conteudo: null }, { conteudo: "Lead atribuído (de pool para x)" }])).toBeNull();
  });
});
