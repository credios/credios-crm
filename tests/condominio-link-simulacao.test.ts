import { describe, expect, it } from "vitest";

import {
  efeitoDaCarencia,
  valorDePartida,
  CARENCIAS,
  type CondicoesCondominio,
  escolhaNaUrl,
  lerEscolha,
  linhaEscolhida,
  prazoInicial,
  PRAZOS_CONDOMINIO,
  simularCondominio,
  simularPrazo,
  TAXAS_PADRAO_CONDOMINIO,
  validadeDoLink,
} from "@/lib/condominio/simulacao";
import { calculateIRR } from "@/lib/simulador/financial";
import { buildSimulacaoFundo } from "@/lib/simulador/fundo";

const condicoes: CondicoesCondominio = { prazos: TAXAS_PADRAO_CONDOMINIO };
const limites = { minimo: 20_000, maximo: 20_000_000 };

/** Valor presente do que o condomínio paga, descontado mês a mês. */
function valorPresente(parcela: number, meses: number, carencia: number, taxaAm: number) {
  let vp = 0;
  for (let k = 0; k < meses; k++) vp += parcela / Math.pow(1 + taxaAm / 100, carencia / 30 + k);
  return vp;
}

describe("taxas padrão do link", () => {
  it("de 2,80% (6 meses) a 2,35% (60 meses), sempre caindo e em passos iguais", () => {
    expect(TAXAS_PADRAO_CONDOMINIO.map((p) => p.meses)).toEqual([...PRAZOS_CONDOMINIO]);
    const taxas = TAXAS_PADRAO_CONDOMINIO.map((p) => p.taxaAm);
    expect(taxas[0]).toBe(2.8);
    expect(taxas.at(-1)).toBe(2.35);
    for (let i = 1; i < taxas.length; i++) {
      const passo = taxas[i - 1]! - taxas[i]!;
      expect(passo).toBeGreaterThan(0.069);
      expect(passo).toBeLessThan(0.081);
    }
  });
});

describe("motor da simulação do link", () => {
  it("com 30 dias, bate com a simulação do fundo sem IOF, ao centavo", () => {
    const fundo = buildSimulacaoFundo(
      {
        valorCredito: 750_000,
        prazos: TAXAS_PADRAO_CONDOMINIO,
        indexacao: "pre",
        iof: "nenhum",
        produto: "CONDOMINIO",
        cliente: { nome: "x" },
        contato: { nome: "x" },
      },
      { codigo: "CR-2026-000001", geradaEm: "2026-12-28" },
    );
    simularCondominio({ valor: 750_000, carencia: 30, unidades: null }, condicoes).forEach((l, i) => {
      expect(Math.abs(l.parcela - fundo.linhas[i]!.parcela)).toBeLessThan(0.011);
    });
  });

  it("conta conferida à parte: R$ 500 mil, 24x a 2,58%", () => {
    const l30 = simularPrazo({ valor: 500_000, carencia: 30, unidades: 80 }, { meses: 24, taxaAm: 2.58 });
    const i = 0.0258;
    const pmt = (500_000 * i) / (1 - Math.pow(1 + i, -24));
    expect(l30.parcela).toBeCloseTo(pmt, 1);
    const l90 = simularPrazo({ valor: 500_000, carencia: 90, unidades: 80 }, { meses: 24, taxaAm: 2.58 });
    expect(l90.parcela).toBeCloseTo(pmt * 1.0258 ** 2, 1);
    expect(l90.porUnidade).toBeCloseTo(l90.parcela / 80, 6);
  });

  it("o CET é a própria taxa: as parcelas devolvem exatamente o valor, em qualquer carência e prazo", () => {
    for (const carencia of CARENCIAS) {
      for (const l of simularCondominio({ valor: 1_234_567, carencia, unidades: null }, condicoes)) {
        expect(Math.abs(valorPresente(l.parcela, l.meses, carencia, l.taxaAm) - 1_234_567)).toBeLessThan(1);
        const fluxo = [-1, ...Array(carencia / 30 - 1).fill(0), ...Array(l.meses).fill(l.parcela / 1_234_567)];
        expect(calculateIRR(fluxo, 0.02)).toBeCloseTo(l.taxaAm, 3);
        expect(l.total).toBeCloseTo(l.parcela * l.meses, 2);
        expect(l.juros).toBeCloseTo(l.total - 1_234_567, 2);
      }
    }
  });

  it("mais carência: parcela maior, mesmo número de parcelas", () => {
    const [a, b, c] = CARENCIAS.map((carencia) => simularCondominio({ valor: 400_000, carencia, unidades: null }, condicoes));
    a!.forEach((l, i) => {
      expect(b![i]!.parcela).toBeGreaterThan(l.parcela);
      expect(c![i]!.parcela).toBeGreaterThan(b![i]!.parcela);
      expect(c![i]!.meses).toBe(l.meses);
    });
  });

  it("a linha escolhida e o aumento da carência saem da mesma conta da tabela", () => {
    const e = { valor: 300_000, carencia: 90 as const, meses: 24, unidades: 80 };
    const tabela = simularCondominio(e, condicoes).find((l) => l.meses === 24)!;
    expect(linhaEscolhida(e, condicoes)).toEqual(tabela);
    const em30 = simularCondominio({ ...e, carencia: 30 }, condicoes).find((l) => l.meses === 24)!;
    const efeito = efeitoDaCarencia(e, condicoes);
    expect(efeito.aumento).toBeCloseTo(tabela.total - em30.total, 2);
    expect(efeito).toMatchObject({ de: em30.parcela, para: tabela.parcela });
    expect(efeitoDaCarencia({ ...e, carencia: 30 }, condicoes).aumento).toBe(0);
  });
});

describe("escolha na URL", () => {
  const padrao = { valor: 200_000, carencia: 30 as const, meses: 36, unidades: null };

  it("ida e volta sem perda", () => {
    const e = { valor: 850_000, carencia: 90 as const, meses: 48, unidades: 120 };
    expect(lerEscolha(Object.fromEntries(new URLSearchParams(escolhaNaUrl(e))), padrao, condicoes, limites)).toEqual(e);
  });

  it("parâmetro inválido volta ao padrão", () => {
    expect(lerEscolha({ v: "5", c: "45", p: "7", u: "abc" }, padrao, condicoes, limites)).toEqual(padrao);
    expect(lerEscolha({ v: "999999999999", c: "", p: undefined, u: "-3000000" }, padrao, condicoes, limites)).toEqual(padrao);
  });

  it("prazo inicial: o desejado pelo síndico, senão o do meio", () => {
    expect(prazoInicial(condicoes, 48)).toBe(48);
    expect(prazoInicial(condicoes, 47)).toBe(24);
    expect(prazoInicial({ ...condicoes, prazos: [{ meses: 6, taxaAm: 2 }, { meses: 12, taxaAm: 2 }] })).toBe(6);
  });
});

it("validade: 60 dias depois da geração, sem escorregar com fuso", () => {
  expect(validadeDoLink("2026-12-28")).toBe("2027-02-26");
});

describe("valor com que a página abre", () => {
  const limites = { minimo: 20_000, maximo: 20_000_000 };
  it("o do lead, sem centavos e dentro dos limites; sem ele, R$ 300 mil", () => {
    expect(valorDePartida(50_000_099, limites)).toBe(500_000);
    expect(valorDePartida(100, limites)).toBe(20_000);
    expect(valorDePartida(9_000_000_000, limites)).toBe(20_000_000);
    expect(valorDePartida(null, limites)).toBe(300_000);
  });
});
