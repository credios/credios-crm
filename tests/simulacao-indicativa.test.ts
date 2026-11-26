import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { buildProposta } from "@/lib/simulador/faixa";
import { SIMULACAO_FAIXA_DEFAULTS } from "@/lib/simulador/faixa-config";
import {
  nomeArquivoSimulacaoIndicativa,
  renderSimulacaoIndicativaPdf,
} from "@/lib/simulador/faixa-pdf";
import {
  elegivelSimulacaoIndicativa,
  legendaSimulacao,
  resumoSimulacao,
  valoresMudaram,
} from "@/lib/simulador/indicativa";

// Mesmo caso de referência da proposta em faixa (tests/proposta-faixa.test.ts).
const sim = buildProposta(
  {
    clientName: "Mariana Albuquerque de Souza",
    clientCPF: "12345678909",
    creditAmount: 450_000,
    propertyValue: 1_200_000,
    indexation: "pos",
    tipoPessoa: "Pessoa Física",
  },
  SIMULACAO_FAIXA_DEFAULTS,
  { simulationId: "HE-2026-0427", generatedAt: new Date("2026-11-26T12:00:00Z") },
);

describe("elegivelSimulacaoIndicativa", () => {
  it("precisa de crédito e imóvel", () => {
    expect(elegivelSimulacaoIndicativa({ valorCreditoCentavos: 45_000_000, valorImovelCentavos: 120_000_000 })).toBe(true);
    expect(elegivelSimulacaoIndicativa({ valorCreditoCentavos: 45_000_000, valorImovelCentavos: null })).toBe(false);
    expect(elegivelSimulacaoIndicativa({ valorCreditoCentavos: null, valorImovelCentavos: 120_000_000 })).toBe(false);
  });

  it("LTV acima de 60% não gera (mesma trava do botão do consultor)", () => {
    expect(elegivelSimulacaoIndicativa({ valorCreditoCentavos: 60_000_000, valorImovelCentavos: 100_000_000 })).toBe(true);
    expect(elegivelSimulacaoIndicativa({ valorCreditoCentavos: 61_000_000, valorImovelCentavos: 100_000_000 })).toBe(false);
  });

  it("valores marcados como suspeitos não geram", () => {
    expect(
      elegivelSimulacaoIndicativa({
        valorCreditoCentavos: 45_000_000,
        valorImovelCentavos: 2_000_000_000,
        valoresSuspeitos: { imovel: true },
      }),
    ).toBe(false);
  });
});

describe("textos da simulação", () => {
  it("legenda diz que é indicativa e que os valores reais dependem da análise", () => {
    const l = legendaSimulacao("Mariana");
    expect(l).toContain("Mariana");
    expect(l).toContain("simulação indicativa");
    expect(l).toContain("noção dos prazos e das parcelas");
    expect(l).toContain("dependem da análise de crédito");
  });

  it("legenda com a pergunta (passo 3) e versão atualizada", () => {
    expect(legendaSimulacao("Ana", { comPergunta: true })).toMatch(/fazem sentido pra você\?$/);
    expect(legendaSimulacao("Ana")).not.toMatch(/fazem sentido/);
    expect(legendaSimulacao("Ana", { atualizada: true })).toMatch(/Atualizei/);
  });

  it("nova versão só quando o valor muda mais de 2%", () => {
    expect(valoresMudaram({ credito: 300_000, imovel: 900_000 }, { credito: 303_000, imovel: 900_000 })).toBe(false);
    expect(valoresMudaram({ credito: 300_000, imovel: 900_000 }, { credito: 350_000, imovel: 900_000 })).toBe(true);
    expect(valoresMudaram({ credito: 300_000, imovel: 900_000 }, { credito: 300_000, imovel: 700_000 })).toBe(true);
  });

  it("resumo traz os números do PDF (é o que a Heloísa lê no histórico)", () => {
    const r = resumoSimulacao(sim, "x.pdf");
    expect(r).toMatch(/HE-2026-0427/);
    expect(r).toMatch(/5\.122,36/);
    expect(r).toMatch(/7\.568,54/);
    expect(r).toMatch(/240 meses/);
    expect(r).toMatch(/\+ IPCA/);
  });
});

describe("PDF da simulação indicativa", () => {
  it("gera um PDF válido de 2 páginas", async () => {
    const bytes = await renderSimulacaoIndicativaPdf(sim);
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getTitle()).toContain("HE-2026-0427");
  });

  it("nome do arquivo sem acento nem espaço", () => {
    expect(nomeArquivoSimulacaoIndicativa({ simulationId: "HE-2026-0427", clientName: "Ângela Souza" })).toBe(
      "Simulacao_Credios_Angela_HE-2026-0427.pdf",
    );
  });
});
