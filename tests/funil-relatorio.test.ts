import { describe, expect, it } from "vitest";

import { montarFunil } from "@/lib/reports/funil";

const ETAPAS = [
  { key: "novo", nome: "Novo" },
  { key: "aguardando_resposta", nome: "Aguardando resposta" },
  { key: "reuniao_agendada", nome: "Reunião agendada" },
  { key: "conversa_inicial", nome: "Conversa inicial" },
  { key: "aguardando_documentacao", nome: "Aguardando documentação" },
];

describe("funil dos relatórios", () => {
  // Um lead que marcou direto pelo site e outro que só conversou.
  const passaram = new Map([
    ["novo", 4],
    ["reuniao_agendada", 1],
    ["conversa_inicial", 2],
    ["perdido", 3],
  ]);

  it("conta quem passou, sem supor as etapas anteriores", () => {
    const f = montarFunil(ETAPAS, passaram, 4);
    expect(f.etapas.map((e) => e.leads)).toEqual([4, 0, 1, 2, 0]);
    expect(f.etapas.map((e) => e.parcela)).toEqual([1, 0, 0.25, 0.5, 0]);
  });

  it("mudar a ordem não muda os números de cada etapa", () => {
    const de = (etapas: typeof ETAPAS) =>
      Object.fromEntries(montarFunil(etapas, passaram, 4).etapas.map((e) => [e.status, e.leads]));
    expect(de([...ETAPAS].reverse())).toEqual(de(ETAPAS));
  });

  it("período vazio não divide por zero", () => {
    expect(montarFunil(ETAPAS, new Map(), 0).etapas.every((e) => e.parcela === 0)).toBe(true);
  });
});
