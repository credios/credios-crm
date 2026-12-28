import { describe, expect, it } from "vitest";

import { TAXAS_PADRAO_CONDOMINIO } from "@/lib/condominio/simulacao";
import { CODIGO_SIMULACAO_PARCEIRO_REGEX, gerarCodigoSimulacaoParceiro } from "@/lib/simulador/condominio";
import {
  SIMULACAO_CONDOMINIO_DEFAULTS,
  saneSimulacaoCondominioConfig,
} from "@/lib/simulador/condominio-config";
import { SIMULATION_ID_REGEX } from "@/lib/simulador/simulation-id";
import { condicoesSchema } from "@/lib/validators/condominio-link";
import { simulacaoCondominioSchema } from "@/lib/validators/simulacao-condominio";

describe("juros de condomínio: configuração", () => {
  it("de fábrica: a tabela do link, de 2,80% a 2,35%", () => {
    const c = saneSimulacaoCondominioConfig(null);
    expect(c.prazos).toEqual(TAXAS_PADRAO_CONDOMINIO);
    expect(c.prazos[0]).toEqual({ meses: 6, taxaAm: 2.8 });
    expect(c.prazos.at(-1)).toEqual({ meses: 60, taxaAm: 2.35 });
  });

  it("ordena, deduplica e descarta prazos/taxas inválidos", () => {
    const c = saneSimulacaoCondominioConfig({
      prazos: [
        { meses: 60, taxaAm: 1.99 },
        { meses: 6, taxaAm: 2.9 },
        { meses: 6, taxaAm: 3.5 },
        { meses: 1, taxaAm: 2 },
        { meses: 120, taxaAm: 2 },
        { meses: 12, taxaAm: -1 },
        { meses: 18, taxaAm: 11 },
        { meses: "24", taxaAm: "2.4" },
      ],
    });
    expect(c.prazos).toEqual([
      { meses: 6, taxaAm: 2.9 },
      { meses: 24, taxaAm: 2.4 },
      { meses: 60, taxaAm: 1.99 },
    ]);
  });

  it("tudo o que sai da configuração pode virar link, sem mudar a taxa", () => {
    const c = saneSimulacaoCondominioConfig({
      prazos: [{ meses: 2, taxaAm: 10 }, { meses: 90, taxaAm: 2.333 }, { meses: 36, taxaAm: 0.01 }],
    });
    expect(condicoesSchema.parse({ prazos: c.prazos })).toEqual({ prazos: c.prazos });
    expect(c.prazos.map((p) => p.taxaAm)).toEqual([10, 0.01, 2.33]);
  });

  it("valor máximo sempre acima do mínimo", () => {
    const c = saneSimulacaoCondominioConfig({ valorMinimo: 50_000, valorMaximo: 10_000 });
    expect(c.valorMaximo).toBeGreaterThan(c.valorMinimo);
  });

  it("IOF que ficou na configuração salva antes de 28/12/2026 é ignorado", () => {
    const antiga = { ...SIMULACAO_CONDOMINIO_DEFAULTS, iofAdicionalPct: 0.38, iofDiarioPct: 0.0041 };
    expect(saneSimulacaoCondominioConfig(antiga)).toEqual(SIMULACAO_CONDOMINIO_DEFAULTS);
  });
});

describe("código da simulação do parceiro", () => {
  it("CD para condomínio e HE para garantia de imóvel, com seis algarismos", () => {
    const dia = new Date("2026-06-01T12:00:00Z");
    expect(gerarCodigoSimulacaoParceiro("CD", dia, () => 0.0421)).toBe("CD-2026-042100");
    expect(gerarCodigoSimulacaoParceiro("HE", dia, () => 0.5)).toBe("HE-2026-500000");
    expect(gerarCodigoSimulacaoParceiro("HE")).toMatch(CODIGO_SIMULACAO_PARCEIRO_REGEX);
  });

  it("ano de Brasília, e nunca igual ao código da proposta do CRM", () => {
    // 31/12 às 22h em Brasília já é 1º/1 em UTC.
    const codigo = gerarCodigoSimulacaoParceiro("HE", new Date("2027-01-01T01:00:00Z"));
    expect(codigo).toMatch(/^HE-2026-/);
    expect(codigo).not.toMatch(SIMULATION_ID_REGEX);
  });
});

describe("validação do pedido de condomínio", () => {
  const pedido = {
    produto: "CONDOMINIO",
    condominioNome: "Edifício Solar",
    cnpj: "11.222.333/0001-81",
    valorCreditoCentavos: 50_000_000,
    carencia: 60,
    meses: 36,
  };

  it("aceita CNPJ com máscara e normaliza; unidades e finalidade são opcionais", () => {
    expect(simulacaoCondominioSchema.parse(pedido)).toMatchObject({
      cnpj: "11222333000181",
      numUnidades: null,
      finalidade: null,
    });
  });

  it.each([
    ["CNPJ inválido", { cnpj: "11.222.333/0001-82" }, "cnpj"],
    ["valor zerado", { valorCreditoCentavos: 0 }, "valorCreditoCentavos"],
    ["início fora de 30, 60 e 90 dias", { carencia: 45 }, "carencia"],
    ["sem prazo", { meses: undefined }, "meses"],
    ["unidades demais", { numUnidades: 10_001 }, "numUnidades"],
  ])("recusa %s", (_, mudanca, campo) => {
    const r = simulacaoCondominioSchema.safeParse({ ...pedido, ...mudanca });
    expect(r.error?.issues.map((i) => i.path.join("."))).toEqual([campo]);
  });
});
