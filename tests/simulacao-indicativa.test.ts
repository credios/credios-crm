import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

import { buildProposta } from "@/lib/simulador/faixa";
import type { SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";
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

// Guarda o que é escrito no PDF (a fonte embutida não deixa ler o texto do arquivo).
const { escrito } = vi.hoisted(() => ({ escrito: [] as { t: string; size: number }[] }));
vi.mock("@/lib/simulador/pdf-credios", async (original) => {
  const m = await original<typeof import("@/lib/simulador/pdf-credios")>();
  return {
    ...m,
    text: (...a: Parameters<typeof m.text>) => {
      escrito.push({ t: a[1], size: a[4].size });
      return m.text(...a);
    },
    paragrafo: (...a: Parameters<typeof m.paragrafo>) => {
      escrito.push({ t: a[1], size: a[5].size });
      return m.paragrafo(...a);
    },
  };
});

const CONFIG: SimulacaoFaixaConfig = {
  pos: { taxaMinAm: 1.09, taxaMaxAm: 1.59 },
  pre: { taxaMinAm: 1.39, taxaMaxAm: 1.99 },
  prazos: [60, 120, 180, 240],
  prazoDestaque: 240,
  comprometimentoRendaPct: 30,
  validadeDias: 30,
  seguros: { mipPctMes: 0.02, dfiPctMes: 0.01 },
};

const sim = buildProposta(
  {
    clientName: "Mariana Albuquerque de Souza",
    clientCPF: "12345678909",
    creditAmount: 300_000,
    propertyValue: 900_000,
    indexation: "pos",
    tipoPessoa: "Pessoa Física",
  },
  CONFIG,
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
  const variacoes = [
    legendaSimulacao("Mariana"),
    legendaSimulacao("Mariana", { comPergunta: true }),
    legendaSimulacao("Mariana", { atualizada: true }),
    legendaSimulacao("Mariana", { atualizada: true, comPergunta: true }),
    legendaSimulacao("", { comPergunta: true }),
  ];

  it("legenda: até 2 frases, sempre dizendo que os valores são indicativos", () => {
    for (const l of variacoes) {
      expect(l.match(/[.?!](?=\s|$)/g)!.length).toBeLessThanOrEqual(2);
      expect(l).toContain("Os valores são indicativos, para você ter uma noção");
    }
    expect(variacoes[0]).toMatch(/^Mariana, preparei uma simulação/);
    expect(variacoes[0]).toContain("análise de crédito");
    expect(variacoes[4]).toMatch(/^Preparei uma simulação/);
  });

  it("legenda com a pergunta (passo 3) e versão atualizada", () => {
    expect(legendaSimulacao("Ana", { comPergunta: true })).toMatch(/faz sentido para você\?$/);
    expect(legendaSimulacao("Ana")).not.toMatch(/faz sentido/);
    expect(legendaSimulacao("Ana", { atualizada: true })).toMatch(/^Ana, atualizei/);
  });

  it("nova versão só quando o valor muda mais de 2%", () => {
    expect(valoresMudaram({ credito: 300_000, imovel: 900_000 }, { credito: 303_000, imovel: 900_000 })).toBe(false);
    expect(valoresMudaram({ credito: 300_000, imovel: 900_000 }, { credito: 350_000, imovel: 900_000 })).toBe(true);
    expect(valoresMudaram({ credito: 300_000, imovel: 900_000 }, { credito: 300_000, imovel: 700_000 })).toBe(true);
  });

  it("resumo traz os números do PDF (é o que a Heloísa lê no histórico)", () => {
    const r = resumoSimulacao(sim, "x.pdf");
    expect(r).toMatch(/^\[PDF anexado: x\.pdf — simulação HE-2026-0427 de R\$ 300\.000 com imóvel de R\$ 900\.000/);
    expect(r).toContain("taxa a partir de 1,09% a.m. + IPCA");
    expect(r).toContain("1ª parcela estimada, já com seguros");
    expect(r).toContain("R$ 3.803 a R$ 5.198 em 240 meses");
    for (const prazo of CONFIG.prazos) expect(r).toContain(`em ${prazo} meses`);
    expect(r).toContain("CET estimado em 240 meses: 1,19% a 1,70% a.m. + IPCA");
    expect(r.endsWith("]")).toBe(true);
  });
});

describe("PDF da simulação indicativa", () => {
  const variantes: [string, Parameters<typeof buildProposta>[0], SimulacaoFaixaConfig][] = [
    ["caso comum", { clientName: "Marina Teste", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" }, CONFIG],
    ["valores altos", { clientName: "Marina Teste", clientCPF: "", creditAmount: 4_500_000, propertyValue: 12_000_000, indexation: "pos" }, CONFIG],
    ["nome muito longo", { clientName: "Maria Fernanda Aparecida Nascimento de Albuquerque Vasconcellos Cavalcanti Montenegro de Oliveira Teste", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" }, CONFIG],
    ["nome sem espaço", { clientName: "A".repeat(90), clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" }, CONFIG],
    ["8 prazos, pré-fixada", { clientName: "João", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pre" }, { ...CONFIG, prazos: [36, 60, 84, 120, 150, 180, 200, 240] }],
    ["imóvel sem valor", { clientName: "João", clientCPF: "", creditAmount: 300_000, propertyValue: null, indexation: "pos" }, CONFIG],
  ];

  it.each(variantes)("uma página só: %s", async (_nome, input, config) => {
    const bytes = await renderSimulacaoIndicativaPdf(
      buildProposta(input, config, { simulationId: "HE-2026-0427" }),
    );
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(height / width).toBeGreaterThanOrEqual(1.41);
    expect(height / width).toBeLessThan(2.2);
  });

  it("mostra o que o cliente precisa, em letra legível, sem frase errada", async () => {
    escrito.length = 0;
    const doc = await PDFDocument.load(await renderSimulacaoIndicativaPdf(sim));
    expect(doc.getTitle()).toContain("HE-2026-0427");
    const tudo = escrito.map((e) => e.t).join("\n");
    for (const t of [
      "Mariana Albuquerque",
      "R$ 300.000",
      "R$ 900.000",
      "a partir de 1,09% a.m. + IPCA",
      "1ª parcela estimada, já com seguros",
      "R$ 3.803 a R$ 5.198",
      "CET estimado",
      "1,19% a 1,70% a.m. + IPCA",
      "Valores indicativos, para você ter uma noção e ver se faz sentido.",
      "válida até 26/12/2026",
    ]) {
      expect(tudo).toContain(t);
    }
    expect(tudo).not.toMatch(/início ao fim|100M|500\+|90%/);
    expect(Math.min(...escrito.map((e) => e.size))).toBeGreaterThanOrEqual(10.5);
  });

  it("nome do arquivo sem acento nem espaço", () => {
    expect(nomeArquivoSimulacaoIndicativa({ simulationId: "HE-2026-0427", clientName: "Ângela Souza" })).toBe(
      "Simulacao_Credios_Angela_HE-2026-0427.pdf",
    );
  });
});
