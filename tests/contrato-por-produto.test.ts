import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { escolherComissaoPorData, produtosLiberados } from "@/lib/portal-parceiro/contrato/cobertura";
import { mesclarContrato } from "@/lib/portal-parceiro/contrato/mescla";
import {
  coberturaDoContrato,
  CONTRATO_MODELO_V3,
  CONTRATO_MODELO_V4,
  CONTRATO_MODELO_V5,
  montarModeloV6,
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

  it("percentual do contrato em vigor na data da indicação (cláusula 2.7)", () => {
    const contratos = [
      { versaoModelo: 5, produtos: null, comissoesBps: { CGI: 300, CONDOMINIO: 300 }, assinadoEm: new Date("2026-10-01") },
      { versaoModelo: 6, produtos: ["CGI", "CONDOMINIO"], comissoesBps: { CGI: 300, CONDOMINIO: 400 }, assinadoEm: new Date("2026-12-01") },
    ];
    expect(escolherComissaoPorData(contratos, "CONDOMINIO", new Date("2026-11-15"))).toBe(300);
    expect(escolherComissaoPorData(contratos, "CONDOMINIO", new Date("2026-12-02"))).toBe(400);
    // Indicação anterior a qualquer contrato: vale o primeiro que cobre.
    expect(escolherComissaoPorData(contratos, "CONDOMINIO", new Date("2026-01-01"))).toBe(300);
    expect(escolherComissaoPorData([contratos[0]!], "CGI", new Date())).toBe(300);
    expect(
      escolherComissaoPorData(
        [{ versaoModelo: 2, produtos: null, comissoesBps: { CGI: 300 }, assinadoEm: new Date() }],
        "CONDOMINIO",
        new Date(),
      ),
    ).toBeNull();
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
