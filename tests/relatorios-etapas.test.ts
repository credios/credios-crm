import { describe, expect, it } from "vitest";

import { agruparPorEtapa, ordenarPorEtapa, totalDasEtapas } from "@/lib/reports/etapas";

const config = [
  { key: "novo", ordem: 10 },
  { key: "conversa_inicial", ordem: 30 },
  { key: "aguardando_resposta", ordem: 20 },
  { key: "em_negociacao", ordem: 70 },
];

describe("pipeline ativo por etapa (carteira de um consultor)", () => {
  const leads = [
    { status: "em_negociacao", valorCreditoCentavos: 100_000_000 },
    { status: "novo", valorCreditoCentavos: 30_000_000 },
    { status: "novo", valorCreditoCentavos: null },
    { status: "conversa_inicial", valorCreditoCentavos: 45_000_000 },
  ];

  it("conta leads e soma o valor buscado por etapa", () => {
    const etapas = agruparPorEtapa(leads, config);
    expect(etapas.find((e) => e.status === "novo")).toEqual({
      status: "novo",
      leads: 2,
      valorCentavos: 30_000_000,
    });
  });

  it("segue a ordem da configuração do admin, não a alfabética", () => {
    expect(agruparPorEtapa(leads, config).map((e) => e.status)).toEqual([
      "novo",
      "conversa_inicial",
      "em_negociacao",
    ]);
  });

  it("obedece uma ordem que o admin trocou", () => {
    const trocada = [
      { key: "em_negociacao", ordem: 5 },
      { key: "novo", ordem: 10 },
      { key: "conversa_inicial", ordem: 30 },
    ];
    expect(agruparPorEtapa(leads, trocada).map((e) => e.status)).toEqual([
      "em_negociacao",
      "novo",
      "conversa_inicial",
    ]);
  });

  it("status fora da configuração vai para o fim, em ordem alfabética", () => {
    const etapas = agruparPorEtapa(
      [
        { status: "zeta", valorCreditoCentavos: 1 },
        { status: "alfa", valorCreditoCentavos: 1 },
        { status: "novo", valorCreditoCentavos: 1 },
      ],
      config,
    );
    expect(etapas.map((e) => e.status)).toEqual(["novo", "alfa", "zeta"]);
  });

  it("etapa sem lead não aparece; carteira vazia dá lista vazia", () => {
    expect(agruparPorEtapa([], config)).toEqual([]);
    expect(agruparPorEtapa(leads, config).some((e) => e.status === "aguardando_resposta")).toBe(false);
  });

  it("o total fecha com a soma das etapas", () => {
    const total = totalDasEtapas(agruparPorEtapa(leads, config));
    expect(total).toEqual({ leads: 4, valorCentavos: 175_000_000 });
  });
});

describe("ordenarPorEtapa", () => {
  it("não altera a lista original", () => {
    const linhas = [{ status: "em_negociacao" }, { status: "novo" }];
    const ordenadas = ordenarPorEtapa(linhas, config);
    expect(ordenadas.map((l) => l.status)).toEqual(["novo", "em_negociacao"]);
    expect(linhas.map((l) => l.status)).toEqual(["em_negociacao", "novo"]);
  });

  it("mantém os outros campos da linha", () => {
    const [primeira] = ordenarPorEtapa([{ status: "novo", count: 3 }], config);
    expect(primeira).toEqual({ status: "novo", count: 3 });
  });
});
