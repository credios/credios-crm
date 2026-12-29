import { describe, expect, it } from "vitest";

import { buildProposta, parcelasComSeguros } from "@/lib/simulador/faixa";
import {
  saneSimulacaoConfig,
  SIMULACAO_FAIXA_DEFAULTS,
  type SimulacaoFaixaConfig,
  textoTaxaAPartirDe,
} from "@/lib/simulador/faixa-config";
import { foraDaConta, notaDaConta, oQueAParcelaInclui, oQueOCetInclui, rotuloParcela } from "@/lib/simulador/faixa-texto";
import { calculatePricePMT } from "@/lib/simulador/financial";
import { resumoSimulacao } from "@/lib/simulador/indicativa";

// Seguros estimados na parcela e no CET (decisão do owner, 25/12/2026): MIP
// 0,02% ao mês sobre o saldo devedor e DFI 0,01% ao mês sobre o imóvel.

const CONFIG: SimulacaoFaixaConfig = {
  pos: { taxaMinAm: 1.09, taxaMaxAm: 1.59 },
  pre: { taxaMinAm: 1.39, taxaMaxAm: 1.99 },
  prazos: [60, 120, 180, 240],
  prazoDestaque: 240,
  comprometimentoRendaPct: 30,
  validadeDias: 30,
  seguros: { mipPctMes: 0.02, dfiPctMes: 0.01 },
  despesasPct: 0,
};
const SEM_SEGUROS: SimulacaoFaixaConfig = { ...CONFIG, seguros: { mipPctMes: 0, dfiPctMes: 0 } };

const INPUT = {
  clientName: "Marina Teste",
  clientCPF: "",
  creditAmount: 300_000,
  propertyValue: 900_000 as number | null,
  indexation: "pos" as const,
};
const opts = { simulationId: "HE-2026-0001", generatedAt: new Date("2026-12-25T12:00:00Z") };
const linha240 = (r: ReturnType<typeof buildProposta>) => r.linhas.find((l) => l.prazo === 240)!;

describe("conferência: R$ 300 mil, imóvel de R$ 900 mil, 240 meses, Price", () => {
  const com = buildProposta(INPUT, CONFIG, opts);
  const sem = buildProposta(INPUT, SEM_SEGUROS, opts);

  it("a 1,09% a.m.: 3.651 vira 3.803 na 1ª parcela e 3.742 na última", () => {
    expect(Math.round(sem.parcelaDestaque.min)).toBe(3651);
    expect(Math.round(com.parcelaDestaque.min)).toBe(3803);
    expect(Math.round(linha240(com).priceUltima.min)).toBe(3742);
  });

  it("a 1,59% a.m.: 5.046 vira 5.198 na 1ª parcela e 5.137 na última", () => {
    expect(Math.round(sem.parcelaDestaque.max)).toBe(5046);
    expect(Math.round(com.parcelaDestaque.max)).toBe(5198);
    expect(Math.round(linha240(com).priceUltima.max)).toBe(5137);
  });

  it("CET: 1,14% → 1,19% e 1,65% → 1,70% a.m. (14,5% → 15,3% a.a.)", () => {
    expect(sem.cetAm.min).toBeCloseTo(1.14, 2);
    expect(com.cetAm.min).toBeCloseTo(1.19, 2);
    expect(sem.cetAm.max).toBeCloseTo(1.65, 2);
    expect(com.cetAm.max).toBeCloseTo(1.7, 2);
    expect(sem.cetAa.min).toBeCloseTo(14.5, 1);
    expect(com.cetAa.min).toBeCloseTo(15.3, 1);
  });

  it("renda mínima: 12.171 → 12.677", () => {
    expect(Math.round(sem.rendaMinimaSugerida)).toBe(12_171);
    expect(Math.round(com.rendaMinimaSugerida)).toBe(12_677);
  });

  it("seguros da 1ª parcela: MIP sobre o total financiado, DFI sobre o imóvel", () => {
    expect(com.seguros.mip).toBeCloseTo(310_140 * 0.0002, 6);
    expect(com.seguros.dfi).toBeCloseTo(90, 6);
    expect(com.parcelaDestaque.min - sem.parcelaDestaque.min).toBeCloseTo(com.seguros.total, 6);
  });
});

describe("conta com seguros", () => {
  it("seguros 0 e 0 = resultado antigo, exato (Price, SAC, pré e pós)", () => {
    for (const indexation of ["pos", "pre"] as const) {
      const r = buildProposta({ ...INPUT, indexation }, SEM_SEGUROS, opts);
      const taxas = SEM_SEGUROS[indexation];
      for (const l of r.linhas) {
        for (const [ponta, taxa] of [["min", taxas.taxaMinAm], ["max", taxas.taxaMaxAm]] as const) {
          expect(l.price[ponta]).toBe(calculatePricePMT(r.totalTomado, taxa, l.prazo));
          expect(l.sacPrimeira[ponta]).toBe(r.totalTomado / l.prazo + r.totalTomado * (taxa / 100));
        }
      }
      expect(r.seguros.total).toBe(0);
    }
  });

  it("vale para SAC e para a pré-fixada", () => {
    for (const indexation of ["pos", "pre"] as const) {
      const com = buildProposta({ ...INPUT, indexation }, CONFIG, opts);
      const sem = buildProposta({ ...INPUT, indexation }, SEM_SEGUROS, opts);
      com.linhas.forEach((l, i) => {
        expect(l.price.min - sem.linhas[i]!.price.min).toBeCloseTo(com.seguros.total, 6);
        expect(l.sacPrimeira.max - sem.linhas[i]!.sacPrimeira.max).toBeCloseTo(com.seguros.total, 6);
        expect(l.cetAm.min).toBeGreaterThan(sem.linhas[i]!.cetAm.min);
      });
    }
  });

  it("a 1ª parcela é a maior e a dívida zera no fim", () => {
    for (const sistema of ["price", "sac"] as const) {
      const p = parcelasComSeguros({
        sistema,
        principal: 310_140,
        taxaAmPct: 1.09,
        prazo: 240,
        valorImovel: 900_000,
        seguros: CONFIG.seguros,
      });
      expect(p).toHaveLength(240);
      expect(Math.max(...p)).toBe(p[0]);
      // Valor presente das parcelas sem o DFI, à taxa + MIP, devolve o principal.
      const i = 0.0109 + 0.0002;
      const vp = p.reduce((s, x, k) => s + (x - 90) / Math.pow(1 + i, k + 1), 0);
      expect(vp).toBeCloseTo(310_140, 2);
    }
  });

  it.each([0, null])("imóvel sem valor (%s): só o MIP entra e nada quebra", (propertyValue) => {
    const r = buildProposta({ ...INPUT, propertyValue }, CONFIG, opts);
    expect(r.propertyValue).toBe(0);
    expect(r.ltv).toBe(0);
    expect(r.seguros.dfi).toBe(0);
    expect(r.parcelaDestaque.min).toBeCloseTo(3651.21 + 62.03, 1);
    expect(Number.isFinite(r.cetAa.max)).toBe(true);
    expect(resumoSimulacao(r, "x.pdf")).not.toContain("imóvel de");
  });

  it("data de Brasília, mesmo à noite (o servidor roda em UTC)", () => {
    const r = buildProposta(INPUT, CONFIG, { ...opts, generatedAt: new Date("2026-12-26T01:30:00Z") });
    expect(r.generatedAt).toBe("2026-12-25");
    expect(r.validUntil).toBe("2027-01-24");
  });
});

describe("configuração", () => {
  it("sem seguros no banco (config antiga) usa o padrão; zero é respeitado", () => {
    const { seguros: _s, ...antiga } = CONFIG;
    void _s;
    expect(saneSimulacaoConfig(antiga).seguros).toEqual({ mipPctMes: 0.02, dfiPctMes: 0.01 });
    expect(saneSimulacaoConfig(null)).toEqual(SIMULACAO_FAIXA_DEFAULTS);
    expect(saneSimulacaoConfig({ ...CONFIG, seguros: { mipPctMes: 0, dfiPctMes: 0 } }).seguros).toEqual({
      mipPctMes: 0,
      dfiPctMes: 0,
    });
    expect(saneSimulacaoConfig({ ...CONFIG, seguros: { mipPctMes: -1, dfiPctMes: 20 } }).seguros).toEqual({
      mipPctMes: 0.02,
      dfiPctMes: 0.01,
    });
  });

  it("padrão pós-fixado: 1,09% a 1,59% a.m.", () => {
    expect(SIMULACAO_FAIXA_DEFAULTS.pos).toEqual({ taxaMinAm: 1.09, taxaMaxAm: 1.59 });
  });

  it("texto da taxa sai sempre da configuração", () => {
    expect(textoTaxaAPartirDe(CONFIG)).toBe("a partir de 1,09% a.m. + IPCA");
    expect(textoTaxaAPartirDe(CONFIG, "pre")).toBe("a partir de 1,39% a.m.");
    expect(textoTaxaAPartirDe({ ...CONFIG, pos: { taxaMinAm: 1, taxaMaxAm: 1.5 } })).toBe(
      "a partir de 1,00% a.m. + IPCA",
    );
  });
});

describe("seguro que o admin desligou", () => {
  it("um seguro só: diz qual entrou e qual ficou fora", () => {
    const soVida = { seguros: { mip: 60, dfi: 0 } };
    expect(rotuloParcela(soVida)).toBe("1ª parcela estimada, já com o seguro de vida");
    expect(oQueAParcelaInclui(soVida)).toContain("morte e invalidez");
    expect(notaDaConta(soVida)).toBe("Não estão nesta conta: seguro do imóvel, avaliação do imóvel e cartório.");
    const soImovel = { seguros: { mip: 0, dfi: 90 } };
    expect(rotuloParcela(soImovel)).toBe("1ª parcela estimada, já com o seguro do imóvel");
    expect(notaDaConta(soImovel)).toContain("seguro de morte e invalidez,");
  });
});

// Owner, 29/12/2026: a conta soma 2% do crédito, como o simulador interno do site.
describe("avaliação e cartório", () => {
  const r = buildProposta({ ...INPUT, creditAmount: 500_000, propertyValue: 1_200_000 }, { ...CONFIG, despesasPct: 2 }, opts);

  it("R$ 500 mil: 16.900 de IOF e 10.000 de despesas financiados; 6.428 a 8.798 em 240 meses", () => {
    expect([r.iof, r.despesas, r.totalTomado].map((v) => Math.round(v!))).toEqual([16_900, 10_000, 526_900]);
    expect(Math.round(r.parcelaDestaque.min)).toBe(6428);
    expect(Math.round(r.parcelaDestaque.max)).toBe(8798);
    expect(r.creditAmount).toBe(500_000);
  });

  it("o CET também soma", () => {
    const sem = buildProposta({ ...INPUT, creditAmount: 500_000, propertyValue: 1_200_000 }, CONFIG, opts);
    r.linhas.forEach((l, i) => expect(l.cetAm.min).toBeGreaterThan(sem.linhas[i]!.cetAm.min));
  });

  it("os textos contam o que entrou; sem despesas, dizem que ficou fora", () => {
    expect(oQueAParcelaInclui(r)).toBe(
      "juros, IOF, a estimativa dos seguros obrigatórios e 2% do crédito para avaliação do imóvel e cartório",
    );
    expect(oQueOCetInclui(r)).toBe("juros, IOF, seguros e despesas");
    expect(notaDaConta(r)).toBe("A conta já inclui 2% do crédito para avaliação do imóvel e cartório.");
    expect(notaDaConta(r, ["tarifa mensal, quando houver"])).toContain("Não está nesta conta: tarifa mensal, quando houver.");
    expect(foraDaConta(r)).toBeNull();
    const antiga = { seguros: { mip: 60, dfi: 90 } };
    expect(notaDaConta(antiga)).toBe("Não estão nesta conta: avaliação do imóvel e cartório.");
    expect(oQueOCetInclui(antiga)).toBe("juros, IOF e seguros");
    expect(oQueAParcelaInclui(antiga)).toBe("juros, IOF e a estimativa dos seguros obrigatórios");
  });

  it("configuração: 2% por padrão, zero respeitado, fora da régua volta ao padrão", () => {
    const { despesasPct: _d, ...antiga } = CONFIG;
    void _d;
    expect(saneSimulacaoConfig(antiga).despesasPct).toBe(2);
    expect(saneSimulacaoConfig({ ...CONFIG, despesasPct: 0 }).despesasPct).toBe(0);
    expect(saneSimulacaoConfig({ ...CONFIG, despesasPct: 50 }).despesasPct).toBe(2);
  });
});
