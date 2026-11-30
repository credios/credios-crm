import { describe, expect, it } from "vitest";

import {
  agruparPorStatus,
  alvosDeEncerramento,
  colunaEncolhida,
  colunasDoQuadro,
  colunasVazias,
  movimentoRecusado,
  type FiltroColunas,
  type StatusColuna,
} from "@/lib/leads/kanban-colunas";

const STATUSES: StatusColuna[] = [
  { key: "novo", label: "Novo", eTerminal: false },
  { key: "aguardando_resposta", label: "Aguardando resposta", eTerminal: false },
  { key: "conversa_inicial", label: "Conversa inicial", eTerminal: false },
  { key: "em_negociacao", label: "Em negociação", eTerminal: false },
  { key: "fechado", label: "Fechado", eTerminal: true },
  { key: "perdido", label: "Perdido", eTerminal: true },
  { key: "desqualificado", label: "Desqualificado", eTerminal: true },
];

const SEM_FILTRO: FiltroColunas = { status: [], incluirEncerrados: false, incluirFechados: false };
const chaves = (cs: StatusColuna[]) => cs.map((c) => c.key);

describe("colunasDoQuadro", () => {
  it("sem filtro, só as etapas em andamento viram coluna", () => {
    expect(chaves(colunasDoQuadro(STATUSES, SEM_FILTRO))).toEqual([
      "novo",
      "aguardando_resposta",
      "conversa_inicial",
      "em_negociacao",
    ]);
  });

  it("se o filtro Status inclui um encerrado, ele vira coluna normal", () => {
    const cols = colunasDoQuadro(STATUSES, { ...SEM_FILTRO, status: ["novo", "perdido"] });
    expect(chaves(cols)).toEqual(["novo", "perdido"]);
  });

  it("o filtro decide quais colunas aparecem, na ordem da configuração", () => {
    const cols = colunasDoQuadro(STATUSES, {
      ...SEM_FILTRO,
      status: ["em_negociacao", "novo"],
    });
    expect(chaves(cols)).toEqual(["novo", "em_negociacao"]);
  });

  it('"Todos" traz as três colunas de encerrados', () => {
    const cols = colunasDoQuadro(STATUSES, {
      status: [],
      incluirEncerrados: true,
      incluirFechados: true,
    });
    expect(chaves(cols).slice(-3)).toEqual(["fechado", "perdido", "desqualificado"]);
  });

  it("os interruptores antigos trazem só o encerrado que pediram", () => {
    const perdidos = colunasDoQuadro(STATUSES, { ...SEM_FILTRO, incluirEncerrados: true });
    expect(chaves(perdidos)).toEqual([
      "novo",
      "aguardando_resposta",
      "conversa_inicial",
      "em_negociacao",
      "perdido",
      "desqualificado",
    ]);
    const fechados = colunasDoQuadro(STATUSES, { ...SEM_FILTRO, incluirFechados: true });
    expect(chaves(fechados)).toContain("fechado");
    expect(chaves(fechados)).not.toContain("perdido");
  });

  it("filtro que não casa com nenhuma etapa mostra o quadro padrão", () => {
    const cols = colunasDoQuadro(STATUSES, { ...SEM_FILTRO, status: ["inexistente"] });
    expect(chaves(cols)).toEqual(["novo", "aguardando_resposta", "conversa_inicial", "em_negociacao"]);
  });
});

describe("alvosDeEncerramento", () => {
  const padrao = colunasDoQuadro(STATUSES, SEM_FILTRO);

  it("admin vê Fechar, Perder e Desqualificar", () => {
    expect(alvosDeEncerramento(STATUSES, padrao, true)).toEqual([
      { key: "fechado", rotulo: "Fechar", ganho: true },
      { key: "perdido", rotulo: "Perder", ganho: false },
      { key: "desqualificado", rotulo: "Desqualificar", ganho: false },
    ]);
  });

  it('só o admin tem o alvo "Fechar"', () => {
    expect(alvosDeEncerramento(STATUSES, padrao, false).map((a) => a.key)).toEqual([
      "perdido",
      "desqualificado",
    ]);
  });

  it("encerrado que já é coluna não vira alvo", () => {
    const cols = colunasDoQuadro(STATUSES, { ...SEM_FILTRO, status: ["novo", "perdido"] });
    expect(alvosDeEncerramento(STATUSES, cols, true).map((a) => a.key)).toEqual([
      "fechado",
      "desqualificado",
    ]);
  });

  it("com todos os encerrados em coluna não sobra alvo", () => {
    const cols = colunasDoQuadro(STATUSES, {
      status: [],
      incluirEncerrados: true,
      incluirFechados: true,
    });
    expect(alvosDeEncerramento(STATUSES, cols, true)).toEqual([]);
  });

  it("um encerrado criado pelo admin entra com o próprio nome", () => {
    const comCustom = [...STATUSES, { key: "sem_perfil", label: "Sem perfil", eTerminal: true }];
    const alvos = alvosDeEncerramento(comCustom, colunasDoQuadro(comCustom, SEM_FILTRO), true);
    expect(alvos.at(-1)).toEqual({ key: "sem_perfil", rotulo: "Sem perfil", ganho: false });
  });
});

describe("movimentoRecusado", () => {
  it("só o admin fecha ou reabre", () => {
    expect(movimentoRecusado("novo", "fechado", false)).toBe(true);
    expect(movimentoRecusado("fechado", "novo", false)).toBe(true);
    expect(movimentoRecusado("novo", "fechado", true)).toBe(false);
    expect(movimentoRecusado("novo", "perdido", false)).toBe(false);
  });
});

describe("agruparPorStatus", () => {
  const leads = [
    { id: "1", status: "novo" },
    { id: "2", status: "em_negociacao" },
    { id: "3", status: "novo" },
    { id: "4", status: "perdido" },
  ];

  it("cria todas as colunas, mesmo vazias, e agrupa", () => {
    const g = agruparPorStatus(leads, ["novo", "conversa_inicial", "em_negociacao"]);
    expect(Object.keys(g)).toEqual(["novo", "conversa_inicial", "em_negociacao"]);
    expect(g.novo!.map((l) => l.id)).toEqual(["1", "3", "4"]); // perdido cai na primeira
    expect(g.conversa_inicial).toEqual([]);
    expect(g.em_negociacao!.map((l) => l.id)).toEqual(["2"]);
  });

  it("sem colunas não perde nem quebra", () => {
    expect(agruparPorStatus(leads, [])).toEqual({});
  });
});

describe("coluna encolhida (44 px)", () => {
  it("vazia encolhe; com lead, não", () => {
    expect(colunaEncolhida("novo", 0, null)).toBe(true);
    expect(colunaEncolhida("novo", 3, null)).toBe(false);
  });

  it("durante o arrasto vale o que era ao pegar o cartão", () => {
    const congeladas = colunasVazias({ novo: [1], conversa_inicial: [], em_negociacao: [] });
    expect([...congeladas]).toEqual(["conversa_inicial", "em_negociacao"]);
    // recebeu o cartão na pré-visualização, mas não expande no meio do arrasto
    expect(colunaEncolhida("conversa_inicial", 1, congeladas)).toBe(true);
    // a de origem ficou vazia, mas continua larga até soltar
    expect(colunaEncolhida("novo", 0, congeladas)).toBe(false);
  });
});
