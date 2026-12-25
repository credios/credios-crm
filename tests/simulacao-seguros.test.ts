import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PropostaFaixaPDF } from "@/components/leads/proposta-faixa-pdf";
import { buildProposta, parcelasComSeguros } from "@/lib/simulador/faixa";
import {
  saneSimulacaoConfig,
  SIMULACAO_FAIXA_DEFAULTS,
  type SimulacaoFaixaConfig,
  textoTaxaAPartirDe,
} from "@/lib/simulador/faixa-config";
import { oQueAParcelaInclui, rotuloParcela, segurosAParte } from "@/lib/simulador/faixa-texto";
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

describe("proposta do consultor", () => {
  const html = (r: ReturnType<typeof buildProposta>) =>
    renderToStaticMarkup(
      createElement(PropostaFaixaPDF, {
        data: r,
        contato: { nome: "Consultor Exemplo", whatsapp: "+5547999990000", email: "c@exemplo.com" },
      }),
    )
      .replace(/<style>[\s\S]*?<\/style>/, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");

  it("mostra os mesmos números da simulação da Heloísa", () => {
    const r = buildProposta(INPUT, CONFIG, opts);
    const t = html(r);
    const resumo = resumoSimulacao(r, "x.pdf");
    for (const faixa of ["R$ 3.803 a R$ 5.198", "R$ 7.221 a R$ 8.211"]) {
      expect(t).toContain(faixa);
      expect(resumo).toContain(faixa);
    }
    expect(t).toContain("1ª parcela estimada, já com seguros");
    expect(t).toContain("a partir de 1,09% a.m. + IPCA");
    expect(t).toContain("R$ 12.677");
    expect(t).toContain("Consultor Exemplo");
    expect(t).toContain("(47) 99999-0000");
  });

  it("sem frase errada, promessa nem assunto interno", () => {
    for (const indexation of ["pos", "pre"] as const) {
      const t = html(buildProposta({ ...INPUT, indexation }, CONFIG, opts));
      expect(t).not.toMatch(/início ao fim|parcelas? (são )?constantes?|FIDC|fundo|comiss|100M|500\+|90%/i);
      if (indexation === "pre") expect(t).not.toContain("+ IPCA");
    }
  });

  it("seguros zerados: não diz que estão na conta", () => {
    const t = html(buildProposta(INPUT, SEM_SEGUROS, opts));
    expect(t).not.toContain("já com seguros");
    expect(t).toContain("O que fica à parte Avaliação do imóvel e cartório Tarifa mensal, quando houver Seguros obrigatórios");
  });

  it("um seguro só: diz qual entrou e qual ficou fora", () => {
    const soVida = { seguros: { mip: 60, dfi: 0 } };
    expect(rotuloParcela(soVida)).toBe("1ª parcela estimada, já com o seguro de vida");
    expect(oQueAParcelaInclui(soVida)).toContain("morte e invalidez");
    expect(segurosAParte(soVida)).toBe("Seguro do imóvel (DFI)");
    const soImovel = { seguros: { mip: 0, dfi: 90 } };
    expect(rotuloParcela(soImovel)).toBe("1ª parcela estimada, já com o seguro do imóvel");
    expect(segurosAParte(soImovel)).toBe("Seguro de morte e invalidez (MIP)");
    expect(segurosAParte({ seguros: { mip: 60, dfi: 90 } })).toBeNull();
  });
});
