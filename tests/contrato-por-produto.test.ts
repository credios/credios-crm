import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { comissaoDaOperacao, TABELA_VIGENTE } from "@/lib/parceiros/comissao-regras";
import {
  escolherComissaoPorData,
  produtosLiberados,
  type ContratoComissao,
} from "@/lib/portal-parceiro/contrato/cobertura";
import { mesclarContrato, type DadosParceiroContrato } from "@/lib/portal-parceiro/contrato/mescla";
import {
  coberturaDoContrato,
  CONTRATO_MODELO_V3,
  CONTRATO_MODELO_V4,
  CONTRATO_MODELO_V5,
  montarModeloV6,
  montarModeloV7,
  normalizarProdutos,
} from "@/lib/portal-parceiro/contrato/modelo";
import { listaDeProdutos } from "@/lib/portal-parceiro/produtos-texto";

// Contrato v6 montado por produto (plano de 04/12/2026, seção 4).

const COMBOS = [["CGI"], ["CONDOMINIO"], ["CGI", "CONDOMINIO"]] as const;
const semTags = (t: string) => t.replace(/<[^>]+>/g, " ");
const palavras = (t: string) => semTags(t).split(/\s+/).filter(Boolean).length;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

const DADOS = {
  nome: "Ana Souza",
  empresa: null,
  cpfCnpj: "52998224725",
  email: "ana@example.com",
  whatsapp: "+5547999990000",
  comissaoPadraoBps: 250,
  comissaoCondominioBps: 350,
};

describe("v6: montagem por produto", () => {
  for (const combo of COMBOS) {
    const nome = combo.join("+");
    const html = montarModeloV6([...combo]);
    const mesclado = mesclarContrato(html, { ...DADOS, produtos: [...combo] }, new Date("2026-12-04T12:00:00Z"));

    it(`${nome}: todos os campos preenchidos e só as tags que o PDF entende`, () => {
      expect(mesclado).not.toMatch(/\{\{/);
      const tags = new Set([...html.matchAll(/<\/?([a-z0-9]+)/gi)].map((m) => m[1]!.toLowerCase()));
      for (const t of tags) expect(["h1", "h2", "p", "strong"]).toContain(t);
    });

    it(`${nome}: cláusulas numeradas sem buraco`, () => {
      for (const secao of [1, 2]) {
        const nums = [...html.matchAll(new RegExp(`<p>${secao}\\.(\\d+)\\.`, "g"))].map((m) => Number(m[1]));
        expect(nums).toEqual(nums.map((_, i) => i + 1));
        expect(nums.length).toBeGreaterThan(2);
      }
    });

    it(`${nome}: frases curtas (nenhuma com mais de 70 palavras)`, () => {
      const frases = semTags(html).split(/(?<=[.;:])\s/).map((f) => f.trim().split(/\s+/).length);
      expect(Math.max(...frases)).toBeLessThanOrEqual(70);
    });
  }

  it("só de condomínio não fala de garantia de imóvel nem de correspondente bancário", () => {
    const t = montarModeloV6(["CONDOMINIO"]);
    expect(t).not.toMatch(/garantia de im[óo]vel/i);
    expect(t).not.toMatch(/correspondente/i);
    expect(t).toContain("{{comissao.condominio}}");
    expect(t).not.toContain("{{comissao.cgi}}");
  });

  it("só de CGI não fala de condomínio nas comissões", () => {
    const t = montarModeloV6(["CGI"]);
    expect(t).not.toContain("{{comissao.condominio}}");
    expect(t).not.toMatch(/Crédito para condomínio:/);
  });

  it("contrato de um produto é menor que o dos dois", () => {
    expect(palavras(montarModeloV6(["CGI"]))).toBeLessThan(palavras(montarModeloV6(["CGI", "CONDOMINIO"])));
    expect(palavras(montarModeloV6(["CONDOMINIO"]))).toBeLessThan(
      palavras(montarModeloV6(["CGI", "CONDOMINIO"])),
    );
  });

  it("percentual de cada produto vem do cadastro", () => {
    const t = mesclarContrato(
      montarModeloV6(["CGI", "CONDOMINIO"]),
      { ...DADOS, produtos: ["CGI", "CONDOMINIO"] },
      new Date(),
    );
    expect(t).toContain("2,50%");
    expect(t).toContain("3,50%");
  });

  it("seções 3 a 7 iguais à v5, palavra por palavra", () => {
    const fixo = CONTRATO_MODELO_V5.slice(CONTRATO_MODELO_V5.indexOf("<h2>3. Seus compromissos</h2>")).trim();
    for (const combo of COMBOS) expect(montarModeloV6([...combo])).toContain(fixo);
  });

  it("recusa lista vazia e produto desconhecido; repetido vale uma vez", () => {
    expect(() => montarModeloV6([])).toThrow();
    expect(() => montarModeloV6(["FINANCIAMENTO"])).toThrow();
    expect(() => montarModeloV6(["CGI", "FINANCIAMENTO"])).toThrow();
    expect(montarModeloV6(["CGI", "CGI"])).toBe(montarModeloV6(["CGI"]));
  });

  it("versões já assinadas não mudam (impressão digital fixa)", () => {
    // Se um destes falhar, alguém editou um texto que já foi assinado:
    // crie uma versão nova em vez disso.
    expect(sha(CONTRATO_MODELO_V3)).toMatchInlineSnapshot(`"ad470796eaf5618143a61bfafed21692c51f53cac816180f1337aa6895691baa"`);
    expect(sha(CONTRATO_MODELO_V4)).toMatchInlineSnapshot(`"6d346287ddbdd09b210ccb813e06739ce9486ae7503e7d83596bce8265238305"`);
    expect(sha(CONTRATO_MODELO_V5)).toMatchInlineSnapshot(`"4f325def80409d4faf7e65aa3abc514d96a291f0177e0d89064b84a8404ae725"`);
    expect(sha(COMBOS.map((c) => montarModeloV6([...c])).join(" --- "))).toMatchInlineSnapshot(`"7f9c5f5b655293f159eaa0cdd096a18498ffaa8dd1a3cb177d0cd6650be0ec1d"`);
  });
});

// v7 (28/12/2026): tabela por faixa, CPF e CNPJ, condomínio sem "Financiador".
describe("v7: o que muda e o que não muda em relação à v6", () => {
  const EM = new Date("2026-12-28T15:00:00Z");
  const semPercentual = { ...DADOS, comissaoPadraoBps: null, comissaoCondominioBps: null };
  const v7 = (produtos: readonly string[], dados: DadosParceiroContrato = semPercentual) =>
    mesclarContrato(montarModeloV7(produtos), { ...dados, produtos: [...produtos] }, EM);
  const v6 = (produtos: readonly string[]) =>
    mesclarContrato(montarModeloV6(produtos), { ...DADOS, produtos: [...produtos] }, EM);
  const paragrafos = (html: string) => html.split("\n").filter((l) => l.startsWith("<"));
  const resumoDe = (html: string) => html.split("<h2>Resumo</h2>")[1]!.split("<h2>1.")[0]!;

  for (const combo of COMBOS) {
    const nome = combo.join("+");
    for (const [caso, html] of [["tabela", v7(combo)], ["percentual combinado", v7(combo, DADOS)]] as const) {
      it(`${nome}, ${caso}: campos preenchidos, tags do PDF e numeração sem buraco`, () => {
        expect(html).not.toMatch(/\{\{|\}\}|undefined|NaN/);
        const tags = new Set([...html.matchAll(/<\/?([a-z0-9]+)/gi)].map((m) => m[1]!.toLowerCase()));
        for (const t of tags) expect(["h1", "h2", "p", "strong"]).toContain(t);
        for (const secao of [1, 2]) {
          const nums = [...html.matchAll(new RegExp(`<p>${secao}\\.(\\d+)\\.`, "g"))].map((m) => Number(m[1]));
          expect(nums).toEqual(nums.map((_, i) => i + 1));
        }
      });

      it(`${nome}, ${caso}: texto novo sem travessão e com frases curtas`, () => {
        const antigos = new Set(paragrafos(v6(combo)));
        for (const p of paragrafos(html).filter((x) => !antigos.has(x))) expect(p).not.toMatch(/[—–]/);
        const frases = semTags(html).split(/(?<=[.;:])\s/).map((f) => f.trim().split(/\s+/).length);
        expect(Math.max(...frases)).toBeLessThanOrEqual(70);
      });
    }
  }

  it("CGI pela tabela: faixas, valor inteiro e o exemplo do degrau, na cláusula e no resumo", () => {
    for (const combo of [["CGI"], ["CGI", "CONDOMINIO"]]) {
      const html = v7(combo);
      expect(html).toContain("1,50% (um vírgula cinco zero por cento) sobre o valor líquido liberado ao cliente, quando esse valor for de até R$ 1.000.000,00, inclusive");
      expect(html).toContain("2,00% (dois vírgula zero zero por cento), quando passar de R$ 1.000.000,00");
      expect(html).toContain("O percentual da faixa vale para o valor líquido inteiro da operação");
      expect(html).toContain("valor líquido de R$ 1.000.000,00 gera comissão de R$ 15.000,00");
      expect(html).toContain("valor líquido de R$ 1.000.000,01 gera comissão de R$ 20.000,00");
      expect(html).toContain("A comissão é paga em até 10 dias úteis após a liberação.");
      expect(resumoDe(html)).toMatch(/1,50% do valor líquido liberado(?: ao cliente)?, ou 2,00% se ele passar de R\$ 1\.000\.000,00/);
      expect(html).not.toContain("3,00%");
    }
  });

  it("o texto e o cálculo dão o mesmo valor nas fronteiras da faixa", () => {
    const reais = (c: number) => `R$ ${(c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
    const html = v7(["CGI"]);
    for (const base of [100_000_000, 100_000_001]) {
      const { valorCentavos } = comissaoDaOperacao(TABELA_VIGENTE.CGI, base);
      expect(html).toContain(`valor líquido de ${reais(base)} gera comissão de ${reais(valorCentavos)}`);
    }
    expect(comissaoDaOperacao(TABELA_VIGENTE.CGI, 99_999_999)).toEqual({ bps: 150, valorCentavos: 1_500_000 });
  });

  it("condomínio pela tabela: 3,5%, na cláusula e no resumo", () => {
    for (const combo of [["CONDOMINIO"], ["CGI", "CONDOMINIO"]]) {
      const html = v7(combo);
      expect(html).toContain("3,50% (três vírgula cinco zero por cento) sobre o valor líquido total contratado");
      expect(resumoDe(html)).toContain("3,50% do valor líquido contratado");
      expect(html).toContain("após a assinatura do contrato de crédito, ainda que o crédito seja liberado em parcelas");
    }
  });

  it("percentual combinado: comissão com a redação fixa da v6, palavra por palavra", () => {
    // Só CGI: resumo e cláusulas de comissão são idênticos aos da v6.
    const secao2 = (h: string) => h.split("<h2>2. Comissão</h2>")[1]!;
    expect(resumoDe(v7(["CGI"], DADOS))).toBe(resumoDe(v6(["CGI"])));
    expect(secao2(v7(["CGI"], DADOS))).toBe(secao2(v6(["CGI"])));
    expect(resumoDe(v7(["CONDOMINIO"], DADOS))).toBe(resumoDe(v6(["CONDOMINIO"])));
    const ambos = v7(["CGI", "CONDOMINIO"], DADOS);
    expect(resumoDe(ambos)).toBe(resumoDe(v6(["CGI", "CONDOMINIO"])));
    expect(ambos).toContain("2,50% (dois vírgula cinco zero por cento) sobre o valor líquido liberado ao cliente, pago em até 10 dias úteis após a liberação.");
    expect(ambos).not.toMatch(/faixa|1\.000\.000/);
    // Zero é percentual combinado, não ausência dele.
    expect(v7(["CGI"], { ...DADOS, comissaoPadraoBps: 0 })).toContain("0,00% (zero vírgula zero zero por cento)");
  });

  it("um produto combinado e o outro pela tabela convivem no mesmo contrato", () => {
    // Quem assinou 3% de CGI no portal antigo e agora inclui condomínio.
    const html = v7(["CGI", "CONDOMINIO"], { ...semPercentual, comissaoPadraoBps: 300 });
    expect(html).toContain("3,00% (três vírgula zero zero por cento) sobre o valor líquido liberado ao cliente, pago em até");
    expect(html).toContain("3,50% (três vírgula cinco zero por cento) sobre o valor líquido total contratado");
    expect(html).not.toMatch(/faixa/);
  });

  it("só de condomínio: nada de financiador, banco ou fundo, nem diz quem concede o crédito", () => {
    for (const html of [v7(["CONDOMINIO"]), v7(["CONDOMINIO"], DADOS)]) {
      expect(html).not.toMatch(/financiador|\bbancos?\b|bancári|\bfundos?\b|fidc|securitiz|investidor|correspondente/i);
      expect(html).not.toMatch(/conced|empresta|crédito próprio|garantia de im[óo]vel/i);
      expect(html).toContain("A Credios não é instituição financeira. Cada operação depende de análise e aprovação.");
      expect(html).toContain("Valor líquido é o valor efetivamente depositado para o cliente");
      expect(html).toContain("3.3. Não prometer aprovação, taxa, prazo ou condição em nome da Credios.</p>");
      expect(html).toContain("só para analisar e formalizar o crédito,");
    }
  });

  it("com CGI, 'Financiador' é definido e só aparece no que é de CGI", () => {
    expect(v7(["CGI"])).toContain('("Financiador"). Só o Financiador aprova cada operação.');
    const ambos = v7(["CGI", "CONDOMINIO"]);
    expect(ambos).toContain('("Financiador")');
    const doCondominio = paragrafos(ambos).filter((p) => /Crédito para condomínio:|Valor líquido é/.test(p));
    expect(doCondominio).toHaveLength(2);
    for (const p of doCondominio) expect(p).not.toContain("Financiador");
    expect(ambos).toContain("No crédito para condomínio, cada operação depende de análise e aprovação.");
  });

  it("CPF e CNPJ: aceita os dois, sem número de volume nem CNAE, e a comissão continua devida", () => {
    const pj = { ...semPercentual, empresa: "Exemplo Ltda", cpfCnpj: "11222333000181" };
    for (const combo of COMBOS) {
      for (const html of [v7(combo), v7(combo, pj)]) {
        const p = paragrafos(html).find((x) => x.startsWith("<p>1.5."))!;
        expect(p).toContain("de preferência, com pessoa jurídica cuja atividade inclua a intermediação de negócios");
        expect(p).toContain("Pessoa física também é aceita no início.");
        expect(p).toContain("pode exigir um CNPJ para a emissão de nota fiscal e avisa você por escrito");
        expect(p).toContain("A comissão das operações já indicadas continua devida.");
        expect(p.replace("1.5.", "")).not.toMatch(/\d|CNAE/i);
      }
    }
    expect(v7(["CGI"])).toContain("inscrito(a) no CPF/CNPJ sob nº 529.982.247-25");
    expect(v7(["CGI"], pj)).toContain("Exemplo Ltda, inscrito(a) no CPF/CNPJ sob nº 11.222.333/0001-81, neste ato representada por Ana Souza");
  });

  it("objeto: serviço de intermediação por indicação; o vínculo é tratado uma vez só (5.1)", () => {
    for (const combo of COMBOS) {
      const html = v7(combo);
      expect(html).toContain("<p>1.1. Este é um contrato de prestação de serviço de intermediação por indicação:");
      expect(html.match(/vínculo de emprego/g)).toHaveLength(1);
    }
  });

  it("o resto é a v6: só mudam os parágrafos previstos", () => {
    const mudou = (combo: readonly string[]) => {
      const novos = new Set(paragrafos(v7(combo)));
      return paragrafos(v6(combo)).filter((p) => !novos.has(p)).map((p) => semTags(p).trim().split(" ")[0]);
    };
    // "Quanto" = linha do resumo; o resto é o número da cláusula na v6. Só de
    // condomínio o resumo não muda aqui porque o exemplo já usa 3,5%.
    expect(mudou(["CGI"])).toEqual(["Quanto", "1.1.", "2.1."]);
    expect(mudou(["CONDOMINIO"])).toEqual(["1.1.", "1.4.", "2.1.", "2.2.", "3.3.", "4.2."]);
    expect(mudou(["CGI", "CONDOMINIO"])).toEqual(["Quanto", "1.1.", "1.4.", "2.1.", "2.2.", "2.3."]);
  });

  it("recusa lista vazia e produto desconhecido", () => {
    expect(() => montarModeloV7([])).toThrow();
    expect(() => montarModeloV7(["CGI", "FINANCIAMENTO"])).toThrow();
    expect(montarModeloV7(["CONDOMINIO", "CGI"])).toBe(montarModeloV7(["CGI", "CONDOMINIO"]));
  });

  it("v7 congelada (impressão digital fixa)", () => {
    // Mesma regra das anteriores: se falhar, alguém mudou um texto que já pode
    // ter sido assinado. Crie a v8. A primeira cobre o modelo; as outras duas,
    // o texto pronto, porque a redação da comissão é escolhida na mescla.
    expect(sha(COMBOS.map((c) => montarModeloV7(c)).join(" --- "))).toMatchInlineSnapshot(`"969f8408d9d239b0145bc36a22cdce8b0f7c6a9cf3eb97e722d503cf65206b1c"`);
    expect(sha(COMBOS.map((c) => v7(c)).join(" --- "))).toMatchInlineSnapshot(`"ebd501742d5ded6f20051192f4f02d38eb510cbbe7fb4034596510b18767047c"`);
    expect(sha(COMBOS.map((c) => v7(c, DADOS)).join(" --- "))).toMatchInlineSnapshot(`"85b26fd3e0607962b7e502b5e1b4dcc72cf393f483fdf42a8856523f5db47961"`);
  });
});

describe("cobertura e liberação por produto", () => {
  it("v1/v2 cobrem só CGI; v3 a v5 os dois; v6 o que estiver gravado", () => {
    expect(coberturaDoContrato({ versaoModelo: 1 })).toEqual(["CGI"]);
    expect(coberturaDoContrato({ versaoModelo: 2, produtos: null })).toEqual(["CGI"]);
    expect(coberturaDoContrato({ versaoModelo: 3 })).toEqual(["CGI", "CONDOMINIO"]);
    expect(coberturaDoContrato({ versaoModelo: 5 })).toEqual(["CGI", "CONDOMINIO"]);
    expect(coberturaDoContrato({ versaoModelo: 6, produtos: ["CONDOMINIO"] })).toEqual(["CONDOMINIO"]);
    expect(() => coberturaDoContrato({ versaoModelo: 6, produtos: null })).toThrow();
  });

  it("liberado = habilitado ∩ coberto; faltando = habilitado sem contrato", () => {
    expect(produtosLiberados(["CGI", "CONDOMINIO"], ["CGI"])).toEqual({
      liberados: ["CGI"],
      faltando: ["CONDOMINIO"],
    });
    // Parceiro v5 que passa a ter condomínio no cadastro: já coberto.
    expect(produtosLiberados(["CGI", "CONDOMINIO"], ["CGI", "CONDOMINIO"]).faltando).toEqual([]);
    // Cobertura maior que o cadastro não libera o que não está habilitado.
    expect(produtosLiberados(["CGI"], ["CGI", "CONDOMINIO"]).liberados).toEqual(["CGI"]);
    expect(produtosLiberados([], ["CGI"]).liberados).toEqual([]);
    expect(produtosLiberados(["FINANCIAMENTO"], ["CGI"]).liberados).toEqual([]);
  });

  const contrato = (c: Partial<ContratoComissao>): ContratoComissao => ({
    versaoModelo: 7,
    produtos: null,
    comissoesBps: null,
    comissoesRegras: null,
    assinadoEm: new Date("2026-12-29"),
    ...c,
  });
  const fixa = (bps: number) => ({ situacao: "contrato", regra: { tipo: "fixa", bps } });

  it("percentual do contrato em vigor na data da indicação (cláusula 2 do contrato)", () => {
    const contratos = [
      contrato({ versaoModelo: 5, comissoesBps: { CGI: 300, CONDOMINIO: 300 }, assinadoEm: new Date("2026-10-01") }),
      contrato({ versaoModelo: 6, produtos: ["CGI", "CONDOMINIO"], comissoesBps: { CGI: 300, CONDOMINIO: 400 }, assinadoEm: new Date("2026-12-01") }),
    ];
    expect(escolherComissaoPorData(contratos, "CONDOMINIO", new Date("2026-11-15"))).toEqual(fixa(300));
    expect(escolherComissaoPorData(contratos, "CONDOMINIO", new Date("2026-12-02"))).toEqual(fixa(400));
    // Indicação anterior a qualquer contrato: vale o primeiro que cobre.
    expect(escolherComissaoPorData(contratos, "CONDOMINIO", new Date("2026-01-01"))).toEqual(fixa(300));
    expect(escolherComissaoPorData([contratos[0]!], "CGI", new Date())).toEqual(fixa(300));
    expect(
      escolherComissaoPorData([contrato({ versaoModelo: 2, comissoesBps: { CGI: 300 } })], "CONDOMINIO", new Date()),
    ).toEqual({ situacao: "sem_contrato" });
    expect(escolherComissaoPorData([], "CGI", new Date())).toEqual({ situacao: "sem_contrato" });
  });

  it("contrato antigo (v2 e v6) segue pagando 3%, abaixo e acima de R$ 1 milhão", () => {
    for (const antigo of [
      contrato({ versaoModelo: 2, comissoesBps: { CGI: 300 } }),
      contrato({ versaoModelo: 6, produtos: ["CGI"], comissoesBps: { CGI: 300 } }),
    ]) {
      const r = escolherComissaoPorData([antigo], "CGI", new Date());
      if (r.situacao !== "contrato") throw new Error(r.situacao);
      expect(comissaoDaOperacao(r.regra, 80_000_000)).toEqual({ bps: 300, valorCentavos: 2_400_000 });
      expect(comissaoDaOperacao(r.regra, 200_000_000)).toEqual({ bps: 300, valorCentavos: 6_000_000 });
    }
  });

  it("quem assinou 3% e depois a v7 recebe cada indicação pelo contrato da data dela", () => {
    const contratos = [
      contrato({ versaoModelo: 2, comissoesBps: { CGI: 300 }, assinadoEm: new Date("2026-05-10") }),
      contrato({ produtos: ["CGI"], comissoesBps: {}, comissoesRegras: { CGI: TABELA_VIGENTE.CGI } }),
    ];
    expect(escolherComissaoPorData(contratos, "CGI", new Date("2026-12-28"))).toEqual(fixa(300));
    expect(escolherComissaoPorData(contratos, "CGI", new Date("2026-12-30"))).toEqual({
      situacao: "contrato",
      regra: TABELA_VIGENTE.CGI,
    });
  });

  it("v7: a regra gravada manda, mesmo com o campo antigo diferente", () => {
    const c = contrato({
      produtos: ["CGI", "CONDOMINIO"],
      comissoesBps: { CGI: 999, CONDOMINIO: 999 },
      comissoesRegras: { CGI: TABELA_VIGENTE.CGI, CONDOMINIO: { tipo: "fixa", bps: 350 } },
    });
    expect(escolherComissaoPorData([c], "CONDOMINIO", new Date())).toEqual(fixa(350));
    expect(escolherComissaoPorData([c], "CGI", new Date())).toEqual({ situacao: "contrato", regra: TABELA_VIGENTE.CGI });
  });

  it("nada que se leia vira 'ilegivel', nunca um percentual padrão", () => {
    const ilegiveis = [
      // regra estragada não cai no campo antigo
      contrato({ produtos: ["CGI"], comissoesBps: { CGI: 300 }, comissoesRegras: { CGI: { tipo: "faixas", faixas: [] } } }),
      contrato({ produtos: ["CGI"], comissoesBps: { CGI: 300 }, comissoesRegras: "1,5%" }),
      contrato({ produtos: ["CGI"], comissoesBps: { CGI: 300 }, comissoesRegras: { CONDOMINIO: { tipo: "fixa", bps: 350 } } }),
      // contrato antigo sem percentual, ou com texto no lugar do número
      contrato({ versaoModelo: 2, comissoesBps: null }),
      contrato({ versaoModelo: 2, comissoesBps: { CGI: "3%" } }),
      contrato({ versaoModelo: 6, produtos: ["CGI"], comissoesBps: { CGI: { tipo: "faixas" } } }),
      // v6+ sem os produtos gravados: não dá para saber o que cobre
      contrato({ versaoModelo: 7, produtos: null, comissoesRegras: { CGI: TABELA_VIGENTE.CGI } }),
    ];
    for (const c of ilegiveis) {
      expect(escolherComissaoPorData([c], "CGI", new Date())).toEqual({ situacao: "ilegivel" });
    }
  });

  it("normaliza a lista de produtos", () => {
    expect(normalizarProdutos(["CONDOMINIO", "CGI", "CGI", "X"])).toEqual(["CGI", "CONDOMINIO"]);
  });

  it("nome dos produtos dentro da frase", () => {
    expect(listaDeProdutos(["CGI", "CONDOMINIO"])).toBe(
      "crédito com garantia de imóvel e crédito para condomínio",
    );
    expect(listaDeProdutos(["CONDOMINIO"])).toBe("crédito para condomínio");
  });
});
