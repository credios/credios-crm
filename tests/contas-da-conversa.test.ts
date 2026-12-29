import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { SIMULACAO_FAIXA_DEFAULTS } from "@/lib/simulador/faixa-config";
import { tabelaDeParcelas } from "@/lib/whatsapp/assistente/contexto";
import { PROMPT_ASSISTENTE } from "@/lib/whatsapp/assistente/prompt";
import { problemaNoTexto } from "@/lib/whatsapp/assistente/regras";
import { CONDICOES_DA_OPERACAO, TAXA_FIXA_AM } from "@/lib/whatsapp/base-credios";
import { PROMPT_PILOTO } from "@/lib/whatsapp/prompt-piloto";

// As contas que a IA recebe prontas para responder sem calcular de cabeça.
describe("contas prontas para a conversa", () => {
  const t = tabelaDeParcelas(900_000, 2_000_000, SIMULACAO_FAIXA_DEFAULTS)!;
  const nums = (linha: string) => [...linha.matchAll(/R\$\s?([\d.]+)/g)].map((m) => Number(m[1]!.replace(/\./g, "")));
  it("quanto sai no total quitando no mês 18 = parcelas pagas + quitação", () => {
    const linha = t.texto.split("\n").find((l) => l.startsWith("- em 240 meses:"))!;
    const [min, max, totalMin, totalMax] = nums(/depois de 18 meses, ([^;]+)/.exec(linha)![1]!);
    expect(min).toBeGreaterThan(900_000);
    // 18 parcelas de R$ 11 mil a R$ 16 mil, mais a quitação.
    expect(totalMin! - min!).toBeGreaterThan(18 * 11_000);
    expect(totalMax! - max!).toBeLessThan(18 * 16_500);
  });
  it("a SAC sai mais barata que a Price no total, e os números valem na conferência", () => {
    const linhas = t.texto.split("\n");
    const price = nums(linhas.slice(linhas.findIndex((l) => l.startsWith("Soma de todas"))).find((l) => l.startsWith("- 120 meses"))!);
    const sac = nums(/soma de todas ([^;]+)/.exec(linhas.find((l) => l.startsWith("- 120 meses: a primeira"))!)![1]!);
    expect(sac[0]).toBeLessThan(price[0]!);
    expect(sac[1]).toBeLessThan(price[1]!);
    expect(t.numeros.reais.some((n) => Math.round(n) === sac[0])).toBe(true);
  });
});

// Respostas do owner de 29/12/2026: parcela fixa, carência, avaliação e renda de outra pessoa.
describe("condições que o owner confirmou", () => {
  const t = tabelaDeParcelas(700_000, 1_300_000, SIMULACAO_FAIXA_DEFAULTS)!;
  const permitidos = {
    ...t.numeros,
    percentuais: [...t.numeros.percentuais, TAXA_FIXA_AM.min, TAXA_FIXA_AM.media],
    nossos: [],
  };
  const linhaFixa = t.texto.split("\n").find((l) => l.startsWith("- 240 meses") && l.includes("CET"))!;
  const [menor, maior] = [...linhaFixa.matchAll(/R\$\s?([\d.]+)/g)].map((m) => m[1]!);
  const [cetMenor, cetMaior] = [...linhaFixa.matchAll(/([\d,]+)%/g)].map((m) => m[1]!);

  it("parcela fixa: valores, taxas, CET e renda passam na conferência", () => {
    const renda = /240 meses: com IPCA.*parcela fixa, de R\$\s?([\d.]+)/.exec(t.texto)![1]!;
    expect(
      problemaNoTexto(
        `Em 240 meses a fixa fica em R$ ${menor}, com 1,5% ao mês, ou R$ ${maior}, com 1,7%. O CET vai de ${cetMenor}% a ${cetMaior}% ao mês. A referência é a parcela em até 30% da renda, algo perto de R$ ${renda}.`,
        permitidos,
      ),
    ).toBeNull();
    expect(problemaNoTexto("A fixa sai a 1,2% ao mês.", permitidos)).toContain("1,2%");
  });
  it("com 90 dias de carência, a fixa sobe os dois meses de juros a mais", () => {
    const num = (v: string) => Number(v.replace(/\./g, ""));
    const linha = t.texto.slice(t.texto.indexOf("Com 90 dias")).split("\n").find((l) => l.startsWith("- 240 meses"))!;
    const [min, max] = [...linha.split("parcela fixa")[1]!.matchAll(/R\$\s?([\d.]+)/g)].map((m) => num(m[1]!));
    // O seguro do imóvel não cresce com a dívida: a conta exata fica um pouco abaixo.
    expect(min! / num(menor!)).toBeGreaterThan(1.028);
    expect(min! / num(menor!)).toBeLessThanOrEqual(1.015 ** 2 + 0.0002);
    expect(max! / num(maior!)).toBeGreaterThan(1.032);
    expect(max! / num(maior!)).toBeLessThanOrEqual(1.017 ** 2 + 0.0002);
  });
  it("CET da fixa fica acima da taxa, porque soma IOF e seguros", () => {
    const n = (v: string) => Number(v.replace(",", "."));
    expect(n(cetMenor!)).toBeGreaterThan(TAXA_FIXA_AM.min);
    expect(n(cetMaior!)).toBeGreaterThan(TAXA_FIXA_AM.media);
    expect(n(cetMaior!)).toBeLessThan(2);
  });
  it("os três atendimentos sabem as mesmas respostas", () => {
    for (const prompt of [PROMPT_ASSISTENTE, PROMPT_PILOTO]) {
      expect(prompt).toContain(CONDICOES_DA_OPERACAO);
    }
    // O texto da Heloísa de sempre não é exportado: confere no arquivo.
    expect(readFileSync("src/lib/whatsapp/heloisa.ts", "utf8")).toContain("${CONDICOES_DA_OPERACAO}");
    expect(CONDICOES_DA_OPERACAO).toMatch(/1,5% ao mês.*1,7%/);
    expect(CONDICOES_DA_OPERACAO).toContain("até 90 dias");
    expect(CONDICOES_DA_OPERACAO).toMatch(/Nome negativado.*não impede/);
    expect(CONDICOES_DA_OPERACAO).toMatch(/perguntar o valor: custa em média R\$ 5 mil/);
    expect(CONDICOES_DA_OPERACAO).toMatch(/no CPF e no CNPJ, sem multa/);
    expect(CONDICOES_DA_OPERACAO).toMatch(/o banco só dá a resposta com o RG ou a CNH dele/);
    expect(CONDICOES_DA_OPERACAO).not.toContain("—");
  });
});

// Owner, 29/12/2026: a simulação passou a somar 2% para avaliação e cartório.
describe("avaliação e cartório na conversa", () => {
  const tabela = (credito: number, despesasPct = 2) =>
    tabelaDeParcelas(credito, 1_300_000, { ...SIMULACAO_FAIXA_DEFAULTS, despesasPct })!;
  const conferir = (t: ReturnType<typeof tabela>, texto: string) => problemaNoTexto(texto, { ...t.numeros, nossos: [] });

  it("somados: a IA sabe quanto entrou e pode dizer", () => {
    const t = tabela(700_000);
    expect(t.texto).toMatch(/já com IOF, seguros e 2% do crédito para avaliação do imóvel e cartório \(R\$\s?14\.000\)/);
    expect(t.texto).not.toMatch(/ainda não estão|falta avaliação/);
    expect(conferir(t, "A parcela já conta com R$ 14.000, 2% do crédito, para avaliação e cartório.")).toBeNull();
  });
  it("crédito pequeno: conta que só a avaliação costuma passar da estimativa", () => {
    expect(tabela(100_000).texto).toMatch(/custa em média R\$\s?5\.000, mais do que os R\$\s?2\.000/);
    expect(tabela(250_000).texto).not.toContain("mais do que os");
  });
  it("cliente com simulação antiga, sem as despesas: diz que ainda não estão nas parcelas", () => {
    const t = tabela(700_000, 0);
    expect(t.texto).toContain("Avaliação do imóvel e cartório ainda não estão nestas parcelas.");
    expect(t.texto).toContain("falta avaliação e cartório");
  });
  it("os textos fixos não dizem se estão ou não na parcela: quem diz é o contexto", () => {
    for (const prompt of [PROMPT_ASSISTENTE, PROMPT_PILOTO, readFileSync("src/lib/whatsapp/heloisa.ts", "utf8")]) {
      expect(prompt).not.toMatch(/ainda não est[aá] nela|ainda não tem avaliação|Fora dela ficam/);
    }
  });
});
