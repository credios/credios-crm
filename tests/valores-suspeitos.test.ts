import { describe, expect, it } from "vitest";

import {
  calcularValoresCorrigidos,
  detectarValoresSuspeitos,
  listarCamposSuspeitos,
  revisaoPorCorrecao,
  suspeitosPendentes,
  THRESHOLD_CREDITO_REAIS,
  THRESHOLD_IMOVEL_REAIS,
  THRESHOLD_RENDA_REAIS,
  THRESHOLD_SALDO_REAIS,
} from "@/lib/leads/valores-suspeitos";

describe("detectarValoresSuspeitos", () => {
  it("retorna null quando todos valores estão dentro dos thresholds", () => {
    const result = detectarValoresSuspeitos({
      rendaMensal: 15_000,
      valorImovel: 800_000,
      valorCredito: 300_000,
    });
    expect(result).toBeNull();
  });

  it("retorna null quando input é vazio", () => {
    expect(detectarValoresSuspeitos({})).toBeNull();
    expect(
      detectarValoresSuspeitos({
        rendaMensal: null,
        valorImovel: null,
        valorCredito: null,
      }),
    ).toBeNull();
  });

  it("aceita valores exatamente no threshold (boundary)", () => {
    const result = detectarValoresSuspeitos({
      rendaMensal: THRESHOLD_RENDA_REAIS,
      valorImovel: THRESHOLD_IMOVEL_REAIS,
      saldoDevedor: THRESHOLD_SALDO_REAIS,
      valorCredito: THRESHOLD_CREDITO_REAIS,
    });
    expect(result).toBeNull();
  });

  it("marca saldo devedor quando estoura R$ 5M", () => {
    const result = detectarValoresSuspeitos({
      rendaMensal: 15_000,
      valorImovel: 800_000,
      saldoDevedor: 200_000_000,
      valorCredito: 300_000,
    });
    expect(result?.campos).toEqual({ saldo: true });
    expect(result?.valoresOriginais.saldo).toBe(200_000_000);
  });

  it("marca renda quando estoura R$ 1M", () => {
    const result = detectarValoresSuspeitos({
      rendaMensal: 6_000_000,
      valorImovel: 500_000,
      valorCredito: 200_000,
    });
    expect(result).not.toBeNull();
    expect(result?.campos).toEqual({ renda: true });
    expect(result?.valoresOriginais.renda).toBe(6_000_000);
  });

  it("marca imóvel quando estoura R$ 30M", () => {
    const result = detectarValoresSuspeitos({
      rendaMensal: 20_000,
      valorImovel: 110_000_000,
      valorCredito: 500_000,
    });
    expect(result?.campos).toEqual({ imovel: true });
    expect(result?.valoresOriginais.imovel).toBe(110_000_000);
  });

  it("marca crédito quando estoura R$ 10M", () => {
    const result = detectarValoresSuspeitos({
      rendaMensal: 20_000,
      valorImovel: 1_000_000,
      valorCredito: 30_000_000,
    });
    expect(result?.campos).toEqual({ credito: true });
  });

  it("marca múltiplos campos simultaneamente (caso típico)", () => {
    const result = detectarValoresSuspeitos({
      rendaMensal: 6_000_000,
      valorImovel: 110_000_000,
      saldoDevedor: 71_374_000,
      valorCredito: 30_000_000,
    });
    expect(result?.campos).toEqual({
      renda: true,
      imovel: true,
      saldo: true,
      credito: true,
    });
  });
});

describe("calcularValoresCorrigidos", () => {
  it("divide por 1000 só os campos suspeitos", () => {
    const input = {
      rendaMensal: 6_000_000,
      valorImovel: 110_000_000,
      saldoDevedor: 200_000, // dentro do threshold (R$ 5M)
      valorCredito: 25_000, // dentro do threshold
    };
    const suspeitos = detectarValoresSuspeitos(input)!;
    expect(suspeitos.campos).toEqual({ renda: true, imovel: true });

    const corrigidos = calcularValoresCorrigidos(input, suspeitos);
    expect(corrigidos.rendaMensal).toBe(6_000);
    expect(corrigidos.valorImovel).toBe(110_000);
    expect(corrigidos.saldoDevedor).toBe(200_000); // intacto
    expect(corrigidos.valorCredito).toBe(25_000); // intacto
  });

  it("corrige saldo devedor quando estourou", () => {
    const input = {
      rendaMensal: 15_000,
      valorImovel: 800_000,
      saldoDevedor: 71_374_000, // estourado
      valorCredito: 300_000,
    };
    const suspeitos = detectarValoresSuspeitos(input)!;
    expect(suspeitos.campos).toEqual({ saldo: true });
    const corrigidos = calcularValoresCorrigidos(input, suspeitos);
    expect(corrigidos.saldoDevedor).toBe(71_374);
    expect(corrigidos.rendaMensal).toBe(15_000); // intacto
  });

  it("preserva nulls em campos não informados", () => {
    const input = { rendaMensal: 5_000_000, valorImovel: null, valorCredito: null };
    const suspeitos = detectarValoresSuspeitos(input)!;
    const corrigidos = calcularValoresCorrigidos(input, suspeitos);
    expect(corrigidos.rendaMensal).toBe(5_000);
    expect(corrigidos.valorImovel).toBeNull();
    expect(corrigidos.valorCredito).toBeNull();
  });

  it("arredonda divisões fracionárias", () => {
    const input = { rendaMensal: 6_500_001, valorImovel: null, valorCredito: null };
    const suspeitos = detectarValoresSuspeitos(input)!;
    const corrigidos = calcularValoresCorrigidos(input, suspeitos);
    expect(corrigidos.rendaMensal).toBe(6_500); // 6500.001 → 6500
  });
});

describe("listarCamposSuspeitos", () => {
  it("retorna lista ordenada de campos suspeitos com seus valores", () => {
    const input = {
      rendaMensal: 6_000_000,
      valorImovel: 110_000_000,
      saldoDevedor: 71_374_000,
      valorCredito: 25_000,
    };
    const suspeitos = detectarValoresSuspeitos(input)!;
    const lista = listarCamposSuspeitos(suspeitos);
    // Ordem canônica: renda → imovel → saldo → credito.
    expect(lista).toEqual([
      { campo: "renda", valor: 6_000_000 },
      { campo: "imovel", valor: 110_000_000 },
      { campo: "saldo", valor: 71_374_000 },
    ]);
  });
});

describe("valor que já foi corrigido", () => {
  // Caso real de 25/12/2026: R$ 420 mil declarados como R$ 40 milhões.
  const suspeitos = detectarValoresSuspeitos({ valorImovel: 40_000_000, valorCredito: 250_000 })!;
  const lead = {
    rendaMensalCentavos: 1_200_000,
    valorImovelCentavos: 4_000_000_000,
    saldoDevedorCentavos: null,
    valorCreditoCentavos: 25_000_000,
    valoresSuspeitos: suspeitos as unknown,
    valoresRevisadoEm: null as Date | null,
  };

  it("continua pendente enquanto o valor é o do formulário", () => {
    expect(suspeitosPendentes(suspeitos, lead)).toEqual(suspeitos);
  });

  it("sai da lista depois de corrigido: não há o que dividir por 1000", () => {
    expect(suspeitosPendentes(suspeitos, { ...lead, valorImovelCentavos: 42_000_000 })).toBeNull();
  });

  it("com dois campos marcados, só o que falta corrigir fica no alerta", () => {
    const dois = detectarValoresSuspeitos({ valorImovel: 40_000_000, rendaMensal: 15_000_000 })!;
    const pendente = suspeitosPendentes(dois, {
      ...lead,
      rendaMensalCentavos: 1_500_000_000,
      valorImovelCentavos: 42_000_000,
    })!;
    expect(pendente.campos).toEqual({ renda: true });
    expect(pendente.valoresOriginais).toEqual({ renda: 15_000_000 });
  });

  it("a correção resolve o alerta, com quem corrigiu", () => {
    const heloisa = revisaoPorCorrecao(lead, { valorImovelCentavos: 42_000_000 }, null);
    expect(heloisa).toMatchObject({ valoresRevisadoPor: null, valoresRevisadoAcao: "corrigido" });
    expect(heloisa.valoresRevisadoEm).toBeInstanceOf(Date);
    expect(revisaoPorCorrecao(lead, { valorImovelCentavos: 42_000_000 }, "u1").valoresRevisadoPor).toBe("u1");
  });

  it("não resolve: outro campo, mesmo valor, lead sem alerta ou já revisado", () => {
    expect(revisaoPorCorrecao(lead, { valorCreditoCentavos: 20_000_000 }, null)).toEqual({});
    expect(revisaoPorCorrecao(lead, { valorImovelCentavos: 4_000_000_000 }, null)).toEqual({});
    expect(revisaoPorCorrecao(lead, {}, null)).toEqual({});
    const novo = { valorImovelCentavos: 42_000_000 };
    expect(revisaoPorCorrecao({ ...lead, valoresSuspeitos: null }, novo, null)).toEqual({});
    expect(revisaoPorCorrecao({ ...lead, valoresRevisadoEm: new Date() }, novo, null)).toEqual({});
  });
});
