import { describe, expect, it } from "vitest";

import { TABELA_VIGENTE, type RegraComissao } from "@/lib/parceiros/comissao-regras";
import { PRAZOS_CONDOMINIO } from "@/lib/condominio/simulacao";
import { gruposDeDuvidas, textoDaDuvida, type ContextoDuvidas } from "@/lib/portal-parceiro/duvidas";

const abertas = gruposDeDuvidas({ remuneracao: null, prazosCondominio: PRAZOS_CONDOMINIO });
const logado = (r: ContextoDuvidas["remuneracao"]) => gruposDeDuvidas({ remuneracao: r, prazosCondominio: PRAZOS_CONDOMINIO });
const tabela = logado([
  { produto: "CGI", regra: TABELA_VIGENTE.CGI },
  { produto: "CONDOMINIO", regra: TABELA_VIGENTE.CONDOMINIO },
]);
const todas = (g: typeof abertas) => g.flatMap((x) => x.duvidas);
const texto = (g: typeof abertas) => todas(g).map(textoDaDuvida).join("\n");
const resposta = (g: typeof abertas, id: string) => textoDaDuvida(todas(g).find((d) => d.id === id)!);

describe("dúvidas frequentes do portal", () => {
  it("três grupos, com todas as perguntas do plano", () => {
    expect(abertas.map((g) => [g.id, g.duvidas.length])).toEqual([
      ["parceria", 10],
      ["garantia-de-imovel", 8],
      ["condominio", 9],
    ]);
  });

  it("endereços únicos e válidos, e nenhuma resposta vazia", () => {
    for (const g of [abertas, tabela]) {
      const ids = [...g.map((x) => x.id), ...todas(g).map((d) => d.id)];
      expect(new Set(ids).size).toBe(ids.length);
      for (const d of todas(g)) {
        expect(d.id).toMatch(/^[a-z0-9-]+$/);
        expect(d.pergunta).toMatch(/\?$/);
        expect(d.resposta.length).toBeGreaterThan(0);
        for (const t of [...d.resposta, ...(d.lista?.itens ?? [])]) expect(t.trim().length).toBeGreaterThan(5);
        if (d.lista) expect(d.lista.itens.length).toBeGreaterThan(0);
      }
    }
  });

  it("sem travessão, sem variável solta e sem valor quebrado", () => {
    for (const t of [texto(abertas), texto(tabela)]) {
      expect(t).not.toMatch(/[—–]/);
      expect(t).not.toMatch(/undefined|null|NaN|\{\{|\bSeu\(?s?\)? RG/);
    }
  });

  it("condomínio nunca cita quem financia, nem promete o que não pode", () => {
    const t = texto([abertas.find((g) => g.id === "condominio")!]);
    expect(t).not.toMatch(
      /\bbancos?\b|financiador|\bfundos?\b(?! de reserva)|fidc|investidor|intermedia|melhor(es)? proposta|isent|igual a um empréstimo|musashi/i,
    );
  });

  it("sem login, nenhum percentual de comissão", () => {
    const parceria = texto([abertas.find((g) => g.id === "parceria")!]);
    expect(parceria).not.toMatch(/%/);
    // Os percentuais que restam na página aberta são do valor do imóvel (LTV).
    for (const p of ["1,5%", "3,5%", "2%"]) {
      expect(texto(abertas).split(/[^\d,%]+/)).not.toContain(p);
    }
    // Nem link para a área logada.
    expect(todas(abertas).filter((d) => d.link)).toEqual([]);
  });

  it("com login, mostra a regra do próprio parceiro", () => {
    const r = resposta(tabela, "quanto-recebo");
    expect(r).toContain("1,5% até R$ 1 milhão e 2% acima disso");
    expect(r).toContain("3,5%");

    const combinado: RegraComissao = { tipo: "fixa", bps: 300 };
    const antigo = resposta(logado([{ produto: "CGI", regra: combinado }]), "quanto-recebo");
    expect(antigo).toContain("3%");
    expect(antigo).not.toMatch(/1,5%|condomínio/);
  });

  it("percentual ilegível no contrato: avisa e não mostra número", () => {
    const r = resposta(logado([{ produto: "CGI", regra: null }]), "quanto-recebo");
    expect(r).toMatch(/estamos conferindo/i);
    expect(r).not.toMatch(/%/);
  });

  it("valores e prazos definidos pelo dono", () => {
    expect(resposta(abertas, "valor-minimo-e-maximo")).toContain("De R$ 100 mil a R$ 20 milhões");
    expect(resposta(abertas, "quanto-do-imovel-vira-credito")).toMatch(/Apartamento[^\n]*60%/);
    expect(resposta(abertas, "tipos-de-imovel")).toMatch(/terreno em condomínio[\s\S]*rural não é aceito/);
    expect(resposta(abertas, "prazo-garantia-de-imovel")).toMatch(/20 a 40 dias úteis/);
    expect(resposta(abertas, "quando-recebo")).toMatch(/10 dias úteis[\s\S]*10 dias corridos/);
    expect(resposta(abertas, "prazos-e-carencia-condominio")).toMatch(/6, 12, 18, 24, 36, 48 ou 60 meses/);
  });
});
