import { describe, expect, it } from "vitest";

import {
  bpsDaOperacao,
  comissaoDaOperacao,
  descreverRegra,
  lerRegra,
  lerRegras,
  regraDoParceiro,
  TABELA_VIGENTE,
} from "@/lib/parceiros/comissao-regras";

const REAIS = 100;

describe("tabela de comissão de 28/12/2026", () => {
  const cgi = TABELA_VIGENTE.CGI;
  it("imóvel: 1,5% até R$ 1 milhão, inclusive; 2% acima, sobre o total", () => {
    expect(comissaoDaOperacao(cgi, 99_999_999)).toEqual({ bps: 150, valorCentavos: 1_500_000 });
    expect(comissaoDaOperacao(cgi, 100_000_000)).toEqual({ bps: 150, valorCentavos: 15_000 * REAIS });
    expect(comissaoDaOperacao(cgi, 100_000_001)).toEqual({ bps: 200, valorCentavos: 20_000 * REAIS });
    expect(comissaoDaOperacao(cgi, 120_000_000).valorCentavos).toBe(24_000 * REAIS);
    expect(comissaoDaOperacao(cgi, 80_000_000).valorCentavos).toBe(12_000 * REAIS);
  });
  it("condomínio: 3,5% em qualquer valor", () => {
    for (const v of [20_000, 300_000, 5_000_000]) {
      expect(comissaoDaOperacao(TABELA_VIGENTE.CONDOMINIO, v * REAIS).valorCentavos).toBe(Math.round(v * REAIS * 0.035));
    }
  });
  it("percentual combinado no cadastro vence a tabela, inclusive zero", () => {
    expect(bpsDaOperacao(regraDoParceiro("CGI", 300), 500_000_000)).toBe(300);
    expect(bpsDaOperacao(regraDoParceiro("CGI", 0), 1)).toBe(0);
    expect(regraDoParceiro("CGI", null)).toBe(TABELA_VIGENTE.CGI);
    expect(regraDoParceiro("CONDOMINIO", undefined)).toBe(TABELA_VIGENTE.CONDOMINIO);
  });
  it("descreve em uma frase", () => {
    expect(descreverRegra(cgi)).toBe("1,5% até R$ 1 milhão e 2% acima disso");
    expect(descreverRegra(TABELA_VIGENTE.CONDOMINIO)).toBe("3,5%");
  });
});

describe("leitura da regra gravada", () => {
  it("ida e volta pelo banco", () => {
    expect(lerRegras(JSON.parse(JSON.stringify(TABELA_VIGENTE)))).toEqual(TABELA_VIGENTE);
  });
  it("regra ilegível volta null, nunca um padrão", () => {
    for (const ruim of [
      null, 300, "3%", {}, { tipo: "fixa" }, { tipo: "fixa", bps: 1.5 }, { tipo: "fixa", bps: -1 },
      { tipo: "faixas", faixas: [] },
      { tipo: "faixas", faixas: [{ ateCentavos: 10, bps: 150 }] },
      { tipo: "faixas", faixas: [{ ateCentavos: null, bps: 150 }, { ateCentavos: null, bps: 200 }] },
      { tipo: "faixas", faixas: [{ ateCentavos: 10, bps: 1 }, { ateCentavos: 5, bps: 2 }, { ateCentavos: null, bps: 3 }] },
    ]) expect(lerRegra(ruim)).toBeNull();
  });
  it("contrato antigo não tem regra gravada", () => {
    expect(lerRegras(null)).toBeNull();
    expect(lerRegras({ CGI: { tipo: "??" } })).toEqual({});
  });
});
