import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

import { detectarValoresSuspeitos } from "@/lib/leads/valores-suspeitos";
import { buildProposta } from "@/lib/simulador/faixa";
import type { SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";
import {
  type ContatoProposta,
  nomeArquivoProposta,
  nomeArquivoSimulacaoIndicativa,
  renderPropostaPdf,
  renderSimulacaoIndicativaPdf,
} from "@/lib/simulador/faixa-pdf";
import { reais } from "@/lib/simulador/faixa-texto";
import {
  elegivelSimulacaoIndicativa,
  legendaComParcela,
  legendaSimulacao,
  resumoSimulacao,
  simulacaoEsperaCorrecao,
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
  despesasPct: 2,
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

describe("legenda com a parcela escrita (atendimento por IA)", () => {
  const linha = (prazo: number, min: number, max: number) => ({ prazo, price: { min, max } });
  const sim = {
    creditAmount: 300_000,
    linhas: [linha(60, 7216, 8206), linha(120, 4792, 5953), linha(180, 4087, 5384), linha(240, 3798, 5193)],
  } as unknown as Parameters<typeof legendaComParcela>[0];

  it("diz a parcela no prazo mais longo e na metade dele, e o porquê das duas pontas", () => {
    const t = legendaComParcela(sim, { primeiroNome: "Gilson" });
    expect(t).toMatch(/^Gilson, esta é a sua simulação\./);
    expect(t).toMatch(/R\$\s?3\.798 e R\$\s?5\.193 em 240 meses.*R\$\s?4\.792 e R\$\s?5\.953 em 120 meses/);
    expect(t).toMatch(/IPCA/);
    expect(t).not.toMatch(/indicativ|\u2014/i);
  });
  it("não repete a explicação que já foi dada na conversa", () => {
    const t = legendaComParcela(sim, {
      primeiroNome: "Bruno",
      jaDito: "São duas pontas porque a sua taxa só sai na análise. A parcela é corrigida pelo IPCA.",
    });
    expect(t).not.toMatch(/duas pontas|IPCA/);
    expect(t).toMatch(/O que achou\?$/);
  });
  it("aposentado vê um prazo só, o mais longo; a versão nova não repete a explicação", () => {
    const a = legendaComParcela(sim, { primeiroNome: "Marlene", aposentado: true });
    expect(a).toMatch(/em 240 meses/);
    expect(a).not.toMatch(/(180|120|60) meses/);
    const nova = legendaComParcela(sim, { primeiroNome: "Gilson", atualizada: true, comPergunta: false });
    expect(nova).toMatch(/^Com R\$\s?300\.000, a primeira parcela fica/);
    expect(nova).not.toMatch(/IPCA|\?/);
  });
});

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

  it("corrigido ou confirmado, volta a gerar; o limite de 60% continua valendo", () => {
    const l = { valorCreditoCentavos: 25_000_000, valoresSuspeitos: { imovel: true }, valoresRevisadoEm: new Date() };
    expect(elegivelSimulacaoIndicativa({ ...l, valorImovelCentavos: 42_000_000 })).toBe(true);
    expect(elegivelSimulacaoIndicativa({ ...l, valorImovelCentavos: 40_000_000 })).toBe(false);
  });
});

describe("simulação à espera da correção do cliente", () => {
  // Caso real de 25/12/2026: R$ 420 mil declarados como R$ 40 milhões.
  const lead = (reais: { rendaMensal?: number; valorImovel: number; saldoDevedor?: number; valorCredito: number }) => ({
    rendaMensalCentavos: (reais.rendaMensal ?? 12_000) * 100,
    valorImovelCentavos: reais.valorImovel * 100,
    saldoDevedorCentavos: reais.saldoDevedor == null ? null : reais.saldoDevedor * 100,
    valorCreditoCentavos: reais.valorCredito * 100,
    valoresSuspeitos: detectarValoresSuspeitos(reais) as unknown,
    valoresRevisadoEm: null as Date | null,
  });
  const italo = lead({ valorImovel: 40_000_000, valorCredito: 250_000 });

  it("imóvel ou crédito suspeito: espera (a Heloísa confirma os dois)", () => {
    expect(simulacaoEsperaCorrecao(italo)).toBe(true);
    expect(simulacaoEsperaCorrecao(lead({ valorImovel: 800_000, valorCredito: 25_000_000 }))).toBe(true);
  });

  it("não espera: sem alerta, já resolvido, ou renda e saldo suspeitos", () => {
    expect(simulacaoEsperaCorrecao(lead({ valorImovel: 800_000, valorCredito: 250_000 }))).toBe(false);
    expect(simulacaoEsperaCorrecao({ ...italo, valoresRevisadoEm: new Date() })).toBe(false);
    expect(simulacaoEsperaCorrecao(lead({ rendaMensal: 8_000_000, valorImovel: 800_000, valorCredito: 250_000 }))).toBe(false);
    expect(simulacaoEsperaCorrecao(lead({ rendaMensal: 8_000_000, valorImovel: 40_000_000, valorCredito: 250_000 }))).toBe(false);
    expect(simulacaoEsperaCorrecao(lead({ saldoDevedor: 9_000_000, valorImovel: 800_000, valorCredito: 250_000 }))).toBe(false);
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
    expect(r).toContain("R$ 3.875 a R$ 5.297 em 240 meses");
    expect(r).toContain("a conta já inclui 2% do crédito para avaliação do imóvel e cartório (R$ 6.000)");
    for (const prazo of CONFIG.prazos) expect(r).toContain(`em ${prazo} meses`);
    expect(r).toContain("CET estimado em 240 meses: 1,22% a 1,74% a.m. + IPCA");
    // A SAC saiu do PDF da Heloísa: ela sabe o número, e sabe que o cliente não o viu.
    expect(r).toContain("fora do PDF, só se o cliente perguntar: pela SAC a parcela diminui com o tempo");
    expect(r.endsWith("]")).toBe(true);
  });

  it("configuração com um prazo só: o resumo não fica com frase pela metade", () => {
    const um = buildProposta(
      { clientName: "Ana Teste", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" },
      { ...CONFIG, prazos: [60], prazoDestaque: 60 },
      { simulationId: "HE-2026-0001" },
    );
    expect(resumoSimulacao(um, "x.pdf")).not.toMatch(/outros prazos|undefined|NaN/);
    expect(legendaComParcela(um, { primeiroNome: "Ana" })).toMatch(/em 60 meses\./);
  });
});

const CONTATO: ContatoProposta = {
  nome: "Consultor Exemplo",
  whatsapp: "+5547999990000",
  email: "consultor@exemplo.com",
};

const VARIANTES: [string, Parameters<typeof buildProposta>[0], SimulacaoFaixaConfig][] = [
  ["caso comum", { clientName: "Marina Teste", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" }, CONFIG],
  ["valores altos", { clientName: "Marina Teste", clientCPF: "", creditAmount: 4_500_000, propertyValue: 12_000_000, indexation: "pos" }, CONFIG],
  ["nome muito longo", { clientName: "Maria Fernanda Aparecida Nascimento de Albuquerque Vasconcellos Cavalcanti Montenegro de Oliveira Teste", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" }, CONFIG],
  ["nome sem espaço", { clientName: "A".repeat(90), clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" }, CONFIG],
  ["8 prazos, pré-fixada", { clientName: "João", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pre" }, { ...CONFIG, prazos: [36, 60, 84, 120, 150, 180, 200, 240] }],
  ["imóvel sem valor", { clientName: "João", clientCPF: "", creditAmount: 300_000, propertyValue: null, indexation: "pos" }, CONFIG],
  ["sem seguros", { clientName: "João", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" }, { ...CONFIG, seguros: { mipPctMes: 0, dfiPctMes: 0 } }],
  ["taxa única", { clientName: "João", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" }, { ...CONFIG, pos: { taxaMinAm: 1.29, taxaMaxAm: 1.29 } }],
  ["um prazo só", { clientName: "João", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000, indexation: "pos" }, { ...CONFIG, prazos: [180], prazoDestaque: 180 }],
];

/** Tudo o que foi escrito, na ordem ("R$" e o número grande são dois textos). */
async function textoDe(gerar: () => Promise<Uint8Array>): Promise<string> {
  escrito.length = 0;
  await gerar();
  return escrito.map((e) => e.t.trim()).join(" ").replace(/\s+/g, " ");
}

/** Links tocáveis de uma página: endereço e área. */
function linksDe(doc: PDFDocument, pagina: number) {
  const annots = doc.getPage(pagina).node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  return (annots?.asArray() ?? []).map((ref) => {
    const a = doc.context.lookup(ref, PDFDict);
    return {
      url: a.lookup(PDFName.of("A"), PDFDict).lookup(PDFName.of("URI"), PDFString).asString(),
      area: a.lookup(PDFName.of("Rect"), PDFArray).asRectangle(),
    };
  });
}

function confereFormato(doc: PDFDocument) {
  for (const pagina of doc.getPages()) {
    const { width, height } = pagina.getSize();
    expect(height / width).toBeGreaterThanOrEqual(1.41);
    expect(height / width).toBeLessThan(2.2);
  }
}

describe("PDF da simulação indicativa", () => {
  it.each(VARIANTES)("uma página só, em letra legível: %s", async (_nome, input, config) => {
    escrito.length = 0;
    const bytes = await renderSimulacaoIndicativaPdf(
      buildProposta(input, config, { simulationId: "HE-2026-0427" }),
    );
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    confereFormato(doc);
    expect(Math.min(...escrito.map((e) => e.size))).toBeGreaterThanOrEqual(10.5);
  });

  it("mostra o que o cliente precisa, sem frase errada", async () => {
    const doc = await PDFDocument.load(await renderSimulacaoIndicativaPdf(sim));
    expect(doc.getTitle()).toContain("HE-2026-0427");
    const tudo = await textoDe(() => renderSimulacaoIndicativaPdf(sim));
    for (const t of [
      "Simulação indicativa de crédito com garantia de imóvel",
      "Mariana Albuquerque",
      "Você recebe R$ 300.000",
      "R$ 900.000",
      "1ª parcela estimada, já com seguros",
      "R$ 3.875 R$ 5.297 na menor taxa na maior taxa",
      "As taxas em 20 anos Juros a partir de 1,09% a.m. + IPCA até 1,59% a.m. + IPCA",
      "Custo total (CET)",
      "juros, IOF, seguros e despesas",
      "1,22% ao mês + IPCA",
      "1,74% ao mês + IPCA",
      "15,64% ao ano + IPCA",
      "22,94% ao ano + IPCA",
      "Valores estimados: a aprovação e a taxa final dependem da análise de crédito e da avaliação do imóvel.",
      "corrigidas pelo IPCA",
      "A conta já inclui 2% do crédito para avaliação do imóvel e cartório.",
      "Válida até 26/12/2026",
      "Simulação HE-2026-0427, de 26/11/2026",
    ]) {
      expect(tudo).toContain(t);
    }
    expect(tudo).not.toMatch(/início ao fim|100M|500\+|90%|FIDC|fundo|comiss|—/i);
  });

  it("todo prazo aparece com as duas pontas, iguais às do resumo que a Heloísa lê", async () => {
    const tudo = await textoDe(() => renderSimulacaoIndicativaPdf(sim));
    const resumo = resumoSimulacao(sim, "x.pdf");
    for (const l of sim.linhas) {
      const [min, max] = [reais(l.price.min), reais(l.price.max)];
      expect(tudo).toContain(`${min} ${max}`);
      expect(resumo).toContain(`${min} a ${max} em ${l.prazo} meses`);
    }
  });

  it("taxa única: um valor só, sem falar em menor e maior taxa", async () => {
    const unica = buildProposta(VARIANTES[7]![1], VARIANTES[7]![2], { simulationId: "HE-2026-0427" });
    const tudo = await textoDe(() => renderSimulacaoIndicativaPdf(unica));
    expect(tudo).not.toMatch(/menor taxa|maior taxa|até 1,29%/);
    expect(tudo.split(reais(unica.parcelaDestaque.min)).length - 1).toBe(1);
    expect(tudo).toContain("a partir de 1,29% a.m. + IPCA");
  });

  it("telefone e site abrem com um toque", async () => {
    const doc = await PDFDocument.load(await renderSimulacaoIndicativaPdf(sim));
    expect(linksDe(doc, 0).map((l) => l.url)).toEqual(["https://wa.me/554720171026", "https://credios.com.br"]);
  });

  it("nome do arquivo sem acento nem espaço", () => {
    const quem = { simulationId: "HE-2026-0427", clientName: "Ângela Souza" };
    expect(nomeArquivoSimulacaoIndicativa(quem)).toBe("Simulacao_Credios_Angela_HE-2026-0427.pdf");
    expect(nomeArquivoProposta(quem)).toBe("Proposta_Credios_Angela_HE-2026-0427.pdf");
    expect(nomeArquivoProposta({ ...quem, clientName: " " })).toBe("Proposta_Credios_Cliente_HE-2026-0427.pdf");
  });
});

describe("PDF da proposta do consultor", () => {
  it.each(VARIANTES)("duas páginas, em letra legível: %s", async (_nome, input, config) => {
    escrito.length = 0;
    const doc = await PDFDocument.load(
      await renderPropostaPdf(buildProposta(input, config, { simulationId: "HE-2026-0427" }), CONTATO),
    );
    expect(doc.getPageCount()).toBe(2);
    confereFormato(doc);
    expect(Math.min(...escrito.map((e) => e.size))).toBeGreaterThanOrEqual(10.5);
  });

  it("mesmos números da simulação da Heloísa, mais a conta aberta e a SAC", async () => {
    const heloisa = await textoDe(() => renderSimulacaoIndicativaPdf(sim));
    const tudo = await textoDe(() => renderPropostaPdf(sim, CONTATO));
    for (const l of sim.linhas) {
      const price = `${reais(l.price.min)} ${reais(l.price.max)}`;
      expect(heloisa).toContain(price);
      expect(tudo).toContain(price);
      expect(tudo).toContain(`${reais(l.sacPrimeira.min)} ${reais(l.sacPrimeira.max)}`);
    }
    for (const t of [
      "Proposta inicial de crédito com garantia de imóvel",
      "a partir de 1,09% a.m. + IPCA até 1,59% a.m. + IPCA",
      "Você recebe R$ 300.000 IOF, o imposto R$ 10.140 Avaliação e cartório R$ 6.000 Total financiado R$ 316.140",
      "Crédito com juros R$ 3.722 R$ 5.144",
      "Seguros de vida e do imóvel R$ 153 R$ 153",
      "1ª parcela R$ 3.875 R$ 5.297",
      "Renda sugerida R$ 12.917 R$ 17.655",
      "tabela SAC",
      "Próximos passos",
      "para avaliação do imóvel e cartório. Não está nesta conta: tarifa mensal, quando houver.",
    ]) {
      expect(tudo).toContain(t);
    }
  });

  it("a soma da parcela fecha no papel em qualquer caso", async () => {
    const num = (s: string) => Number(s.replace(/\D/g, ""));
    for (const [, input, config] of VARIANTES) {
      const tudo = await textoDe(() =>
        renderPropostaPdf(buildProposta(input, config, { simulationId: "HE-2026-0427" }), CONTATO),
      );
      const conta = tudo.match(/Crédito com juros (R\$ [\d.]+).*?Seguros?.*?(R\$ [\d.]+).*?1ª parcela (R\$ [\d.]+)/);
      if (!conta) {
        expect(config.seguros.mipPctMes + config.seguros.dfiPctMes).toBe(0);
        continue;
      }
      expect(num(conta[1]!) + num(conta[2]!)).toBe(num(conta[3]!));
    }
  });

  it("não é aprovação de crédito, não promete e não traz assunto interno", async () => {
    for (const indexation of ["pos", "pre"] as const) {
      const r = buildProposta(
        { clientName: "João Teste", clientCPF: "12345678909", creditAmount: 300_000, propertyValue: 900_000, indexation },
        CONFIG,
        { simulationId: "HE-2026-0427" },
      );
      const tudo = await textoDe(() => renderPropostaPdf(r, CONTATO));
      expect(tudo).toContain("a aprovação e a taxa final dependem da análise de crédito");
      expect(tudo).not.toMatch(
        /FIDC|fundo|comiss|100M|500\+|90%|garantid[oa]|12345678909|123\.|início ao fim|parcelas? (são )?constantes?|—/i,
      );
      if (indexation === "pre") expect(tudo).not.toContain("IPCA");
    }
  });

  it("o que ficou fora da conta aparece entre os custos à parte", async () => {
    const sem = buildProposta(VARIANTES[6]![1], { ...VARIANTES[6]![2], despesasPct: 0 }, { simulationId: "HE-2026-0427" });
    const tudo = await textoDe(() => renderPropostaPdf(sem, CONTATO));
    expect(tudo).not.toMatch(/já com|Crédito com juros|IOF e seguro/);
    expect(tudo).toContain("Não estão nesta conta: seguros obrigatórios, avaliação do imóvel, cartório");
    expect(tudo).toContain("R$ 300.000 você recebe + R$ 10.140 IOF, o imposto = R$ 310.140 total financiado");
    expect(tudo).not.toMatch(/já inclui/);
  });

  it("contato: o que existir, tocável e dentro da página", async () => {
    const casos: [ContatoProposta, string[]][] = [
      [CONTATO, ["https://wa.me/5547999990000", "mailto:consultor@exemplo.com"]],
      [{ ...CONTATO, whatsapp: null }, ["mailto:consultor@exemplo.com"]],
      [{ ...CONTATO, email: null }, ["https://wa.me/5547999990000"]],
      [{ ...CONTATO, whatsapp: null, email: null }, ["https://wa.me/554720171026", "https://credios.com.br"]],
      [
        { ...CONTATO, nome: "Maria Fernanda Aparecida de Albuquerque Vasconcellos", email: "maria.fernanda.vasconcellos@exemplo.com.br" },
        ["https://wa.me/5547999990000", "mailto:maria.fernanda.vasconcellos@exemplo.com.br"],
      ],
    ];
    for (const [contato, urls] of casos) {
      const doc = await PDFDocument.load(await renderPropostaPdf(sim, contato));
      const links = linksDe(doc, 0);
      expect(links.map((l) => l.url)).toEqual(urls);
      const { width, height } = doc.getPage(0).getSize();
      for (const { area } of links) {
        expect(area.x).toBeGreaterThan(0);
        expect(area.x + area.width).toBeLessThan(width);
        expect(area.y).toBeGreaterThan(0);
        expect(area.y + area.height).toBeLessThan(height);
      }
    }
    const tudo = await textoDe(() => renderPropostaPdf(sim, CONTATO));
    expect(tudo).toContain("Próximo passo: uma conversa com Consultor Exemplo");
    expect(tudo).toContain("WhatsApp (47) 99999-0000");
  });
});
