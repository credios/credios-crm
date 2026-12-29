import { describe, expect, it, vi } from "vitest";

import { buildProposta } from "@/lib/simulador/faixa";
import type { SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";
import { renderSimulacaoIndicativaPdf } from "@/lib/simulador/faixa-pdf";
import { legendaComParcela, resumoSimulacao } from "@/lib/simulador/indicativa";
import { configPelaIdade } from "@/lib/simulador/prazo-idade";
import { tabelaDeParcelas } from "@/lib/whatsapp/assistente/contexto";

vi.mock("server-only", () => ({}));

const CONFIG: SimulacaoFaixaConfig = {
  pos: { taxaMinAm: 1.09, taxaMaxAm: 1.59 },
  pre: { taxaMinAm: 1.39, taxaMaxAm: 1.99 },
  prazos: [60, 120, 180, 240],
  prazoDestaque: 240,
  comprometimentoRendaPct: 30,
  validadeDias: 30,
  seguros: { mipPctMes: 0.02, dfiPctMes: 0.01 },
  despesasPct: 2,
};
const HOJE = new Date("2026-12-29T15:00:00Z");
const de = (nascimento: string | null | undefined) => configPelaIdade(CONFIG, nascimento, HOJE);

describe("configPelaIdade", () => {
  it("73 anos: só 60 meses, que vira o destaque", () => {
    expect(de("25/02/1953 00:00:00")).toMatchObject({ prazos: [60], prazoDestaque: 60, limitadoPelaIdade: true });
  });

  it("66 anos: até 120 meses", () => {
    expect(de("10/06/1960 00:00:00")).toMatchObject({ prazos: [60, 120], prazoDestaque: 120 });
  });

  it("76 anos: nenhum prazo cabe", () => {
    expect(de("25/02/1950 00:00:00").prazos).toEqual([]);
  });

  it("mais novo, sem data ou com data impossível: nada muda", () => {
    for (const n of ["10/06/1975 00:00:00", null, undefined, "", "sem data", "01/01/1900 00:00:00", "01/01/2020 00:00:00"]) {
      expect(de(n)).toBe(CONFIG);
    }
  });
});

describe("simulação com um prazo só", () => {
  const cfg = de("25/02/1953 00:00:00");
  const sim = buildProposta(
    { clientName: "Teresa Exemplo", clientCPF: "", creditAmount: 240_000, propertyValue: 400_000, indexation: "pos", tipoPessoa: "Pessoa Física" },
    cfg,
    { simulationId: "HE-2026-0001", generatedAt: HOJE },
  );

  it("PDF, resumo, legenda e parcelas da conversa só falam em 60 meses", async () => {
    expect(sim.linhas.map((l) => l.prazo)).toEqual([60]);
    expect((await renderSimulacaoIndicativaPdf(sim)).length).toBeGreaterThan(10_000);
    const textos = [resumoSimulacao(sim, "simulacao.pdf"), legendaComParcela(sim, { primeiroNome: "Teresa" }), tabelaDeParcelas(240_000, 400_000, cfg)!.texto];
    for (const t of textos) {
      expect(t).toContain("60 meses");
      expect(t).not.toMatch(/(120|180|240) meses/);
      expect(t).not.toMatch(/undefined|NaN|perguntar: *$/);
    }
  });

  it("sem prazo que caiba, não há parcela a mostrar", () => {
    expect(tabelaDeParcelas(240_000, 400_000, de("25/02/1950 00:00:00"))).toBeNull();
  });
});
