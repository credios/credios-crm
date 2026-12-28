import fs from "fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { calculatePricePMT } from "@/lib/simulador/financial";
import {
  buildSimulacaoFundo,
  CODIGO_SIMULACAO_FUNDO_REGEX,
  gerarCodigoSimulacaoFundo,
  marcaSimulacaoFundo,
  PRAZOS_PADRAO_SIMULACAO_FUNDO,
  type SimulacaoFundoInput,
  somaDiasYmd,
} from "@/lib/simulador/fundo";
import { nomeArquivoSimulacaoFundo, renderSimulacaoFundoPdf } from "@/lib/simulador/fundo-pdf";
import { simulacaoFundoSchema } from "@/lib/validators/simulacao-fundo";

const base: SimulacaoFundoInput = {
  valorCredito: 500_000,
  prazos: [
    { meses: 90, taxaAm: 1.59 },
    { meses: 36, taxaAm: 1.39 },
  ],
  indexacao: "pre",
  iof: "PF",
  produto: "CGI",
  cliente: { nome: "João da Silva" },
  contato: { nome: "Gabriel Meirelles", email: "gabriel.meirelles@credios.com.br", whatsapp: "+5547999990001" },
};

describe("simulação do fundo — cálculo", () => {
  it("ordena por prazo e calcula a Price sobre crédito + IOF", () => {
    const sim = buildSimulacaoFundo(base, { codigo: "MC-2026-000001", geradaEm: "2026-10-28" });
    expect(sim.linhas.map((l) => l.meses)).toEqual([36, 90]);
    const l = sim.linhas[0]!;
    expect(l.parcela).toBeCloseTo(calculatePricePMT(500_000 + l.iof, 1.39, 36), 6);
    expect(l.totalPago).toBeCloseTo(l.parcela * 36, 6);
    // IOF PF em 36 meses: 0,38% + diária limitada a 365 dias → entre 0,38% e 3,38%.
    expect(l.iof).toBeGreaterThan(500_000 * 0.0038);
    expect(l.iof).toBeLessThan(500_000 * 0.0338);
    // IOF financiado → CET acima da taxa de juros.
    expect(l.cetAm).toBeGreaterThan(1.39);
    expect(l.taxaAa).toBeCloseTo((Math.pow(1.0139, 12) - 1) * 100, 8);
    expect(sim.menorParcela.meses).toBe(90);
  });

  it("sem IOF: CET igual à taxa e parcela da Price pura", () => {
    const sim = buildSimulacaoFundo(
      { ...base, iof: "nenhum", prazos: [{ meses: 60, taxaAm: 2 }] },
      { codigo: "MC-2026-000002", geradaEm: "2026-10-28" },
    );
    const l = sim.linhas[0]!;
    expect(l.iof).toBe(0);
    expect(l.parcela).toBeCloseTo(calculatePricePMT(500_000, 2, 60), 6);
    expect(l.cetAm).toBeCloseTo(2, 4);
  });

  it("IOF: PF e PJ pagam a mesma alíquota (Decreto 6.306, art. 7º, § 15)", () => {
    const pf = buildSimulacaoFundo({ ...base, iof: "PF" }, { codigo: "x", geradaEm: "2026-10-28" });
    const pj = buildSimulacaoFundo({ ...base, iof: "PJ" }, { codigo: "x", geradaEm: "2026-10-28" });
    expect(pj.linhas).toEqual(pf.linhas);
    // Prazo longo: 0,38% + diária quase toda no teto de 365 dias (2,993%).
    const longo = buildSimulacaoFundo(
      { ...base, iof: "PJ", valorCredito: 1_000_000, prazos: [{ meses: 60, taxaAm: 2.5 }] },
      { codigo: "x", geradaEm: "2026-10-28" },
    ).linhas[0]!;
    expect(longo.iof).toBeGreaterThan(3_800 + 20_000);
    expect(longo.iof).toBeLessThan(3_800 + 29_930);
  });

  it("condomínio nunca tem IOF, mesmo que o pedido traga", () => {
    const pedido = { ...base, produto: "CONDOMINIO" as const, iof: "PJ" as const };
    const sim = buildSimulacaoFundo(pedido, { codigo: "x", geradaEm: "2026-10-28" });
    expect(sim.iof).toBe("nenhum");
    for (const l of sim.linhas) {
      expect(l.iof).toBe(0);
      expect(l.cetAm).toBeCloseTo(l.taxaAm, 6);
    }
  });

  it("validade de 30 dias, atravessando mês e ano", () => {
    expect(somaDiasYmd("2026-10-28", 30)).toBe("2026-11-27");
    expect(somaDiasYmd("2026-12-15", 30)).toBe("2027-01-14");
    const sim = buildSimulacaoFundo(base, { codigo: "x", geradaEm: "2026-10-28" });
    expect(sim.validaAte).toBe("2026-11-27");
  });

  it("código MC-AAAA-NNNNNN (CGI) ou CR-AAAA-NNNNNN (condomínio)", () => {
    expect(gerarCodigoSimulacaoFundo(2026, "musashi", () => 0.000123)).toBe("MC-2026-000123");
    expect(gerarCodigoSimulacaoFundo(2026, "credios", () => 0.000123)).toBe("CR-2026-000123");
    expect(CODIGO_SIMULACAO_FUNDO_REGEX.test(gerarCodigoSimulacaoFundo(2026, "musashi"))).toBe(true);
    expect(CODIGO_SIMULACAO_FUNDO_REGEX.test(gerarCodigoSimulacaoFundo(2026, "credios"))).toBe(true);
  });

  it("marca: condomínio sai como Credios, CGI como Musashi Capital", () => {
    expect(marcaSimulacaoFundo("CONDOMINIO")).toBe("credios");
    expect(marcaSimulacaoFundo("CGI")).toBe("musashi");
  });

  it("prazos padrão cabem nos limites do formulário", () => {
    expect(PRAZOS_PADRAO_SIMULACAO_FUNDO).toEqual([6, 12, 18, 24, 36, 48, 60]);
    expect(PRAZOS_PADRAO_SIMULACAO_FUNDO.length).toBeLessThanOrEqual(10);
    expect(
      simulacaoFundoSchema.safeParse({
        valorCredito: 500_000,
        prazos: PRAZOS_PADRAO_SIMULACAO_FUNDO.map((meses) => ({ meses, taxaAm: 2.3 })),
        indexacao: "pre",
        iof: "nenhum",
      }).success,
    ).toBe(true);
  });
});

describe("simulação do fundo — validação", () => {
  const ok = (prazos: { meses: number; taxaAm: number }[], extra: Record<string, unknown> = {}) =>
    simulacaoFundoSchema.safeParse({ valorCredito: 1, prazos, indexacao: "pre", iof: "PJ", ...extra }).success;

  it("aceita de 1 a 10 prazos e recusa repetidos", () => {
    expect(ok([{ meses: 12, taxaAm: 1 }])).toBe(true);
    expect(ok([])).toBe(false);
    expect(ok(Array.from({ length: 11 }, (_, i) => ({ meses: 12 + i, taxaAm: 1 })))).toBe(false);
    expect(ok([{ meses: 12, taxaAm: 1 }, { meses: 12, taxaAm: 1 }])).toBe(false);
    // Mesmo prazo com taxas diferentes é cenário válido.
    expect(ok([{ meses: 12, taxaAm: 1 }, { meses: 12, taxaAm: 1.5 }])).toBe(true);
  });

  it("prazo máximo do fundo: 90 meses", () => {
    expect(ok([{ meses: 90, taxaAm: 1 }])).toBe(true);
    expect(ok([{ meses: 91, taxaAm: 1 }])).toBe(false);
  });

  it("indexação pré ou IPCA +, obrigatória", () => {
    expect(ok([{ meses: 60, taxaAm: 1 }], { indexacao: "ipca" })).toBe(true);
    expect(ok([{ meses: 60, taxaAm: 1 }], { indexacao: "cdi" })).toBe(false);
    expect(ok([{ meses: 60, taxaAm: 1 }], { indexacao: undefined })).toBe(false);
  });

  it("recusa taxa zero e prazo fracionado", () => {
    expect(ok([{ meses: 12, taxaAm: 0 }])).toBe(false);
    expect(ok([{ meses: 12.5, taxaAm: 1 }])).toBe(false);
  });
});

describe("simulação do fundo — PDF", () => {
  it("condomínio: uma página com a marca Credios, sem citar o fundo", async () => {
    const sim = buildSimulacaoFundo(
      {
        ...base,
        produto: "CONDOMINIO",
        iof: "PJ",
        indexacao: "ipca",
        cliente: { nome: "Condomínio Residencial Jardim das Acácias", cnpj: "11222333000181" },
        prazos: [12, 24, 36, 60, 90].map((meses) => ({ meses, taxaAm: 1.5 })),
      },
      { codigo: "CR-2026-004217", geradaEm: "2026-10-28" },
    );
    const bytes = await renderSimulacaoFundoPdf(sim);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getAuthor()).toBe("Credios");
    expect(nomeArquivoSimulacaoFundo(sim)).toBe(
      "Credios_Simulacao_CR-2026-004217_CONDOMINIO_RESIDENCIAL_JARDIM_DAS_ACACIAS.pdf",
    );
    // Texto do PDF sai em fontes subsetadas (hex); o que vaza em claro são os
    // metadados — e esses não podem citar o fundo.
    const bruto = Buffer.from(bytes).toString("latin1");
    expect(bruto).not.toMatch(/Musashi|Direitos Credit/i);
    if (process.env.SIMULACAO_FUNDO_PDF_OUT) {
      fs.writeFileSync(process.env.SIMULACAO_FUNDO_PDF_OUT, bytes);
      const um = buildSimulacaoFundo(base, { codigo: "MC-2026-000777", geradaEm: "2026-10-28" });
      expect(nomeArquivoSimulacaoFundo(um)).toMatch(/^Musashi_Capital_Simulacao_MC-/);
      fs.writeFileSync(process.env.SIMULACAO_FUNDO_PDF_OUT.replace(".pdf", "-cgi.pdf"), await renderSimulacaoFundoPdf(um));
    }
  });
});
