import { describe, expect, it } from "vitest";

import {
  bpsDaEscolha,
  bpsDePct,
  comissaoEmVigor,
  descricaoDaTabela,
  escolhaInicial,
  mudancaDeComissao,
  parametroDaPrevia,
  percentuaisDaEmissao,
} from "@/components/parceiros/comissao-tela";
import { TABELA_VIGENTE } from "@/lib/parceiros/comissao-regras";

// "Emitir contrato" gravava 3% fixo em todo contrato emitido pelo admin. A
// tabela da Credios vai como null; percentual, só quando foi combinado.

const TABELA_CGI = "1,5% até R$ 1 milhão e 2% acima disso";

describe("escolha da comissão em Emitir contrato", () => {
  it("cadastro sem percentual abre na tabela e emite null, nunca 3%", () => {
    const e = escolhaInicial(null);
    expect(e.modo).toBe("tabela");
    expect(bpsDaEscolha(e)).toBeNull();
    expect(parametroDaPrevia(e)).toBe("tabela");
    expect(percentuaisDaEmissao(["CGI", "CONDOMINIO"], { CGI: e, CONDOMINIO: e })).toEqual({
      invalido: false,
      corpo: { comissaoCgiBps: null, comissaoCondominioBps: null },
    });
  });

  it("cadastro com 300 abre no percentual combinado de 3%", () => {
    const e = escolhaInicial(300);
    expect(e).toEqual({ modo: "combinado", texto: "3" });
    expect(bpsDaEscolha(e)).toBe(300);
    expect(parametroDaPrevia(e)).toBe("300");
  });

  it("zero combinado continua zero", () => {
    expect(bpsDaEscolha(escolhaInicial(0))).toBe(0);
  });

  it("percentual em branco ou fora de 0 a 100 é inválido, não zero", () => {
    for (const texto of ["", "  ", "abc", "101", "-1"]) {
      expect(bpsDePct(texto)).toBeNull();
      const e = { modo: "combinado" as const, texto };
      expect(bpsDaEscolha(e)).toBeUndefined();
      expect(parametroDaPrevia(e)).toBeUndefined();
      expect(percentuaisDaEmissao(["CGI"], { CGI: e, CONDOMINIO: e }).invalido).toBe(true);
    }
    expect(bpsDePct("2,75")).toBe(275);
  });

  it("produto desmarcado não vai no pedido e não trava a emissão", () => {
    const r = percentuaisDaEmissao(["CONDOMINIO"], {
      CGI: { modo: "combinado", texto: "" },
      CONDOMINIO: { modo: "combinado", texto: "4" },
    });
    expect(r).toEqual({ invalido: false, corpo: { comissaoCondominioBps: 400 } });
  });

  it("avisa quando o contrato novo muda o que o assinado paga", () => {
    expect(mudancaDeComissao("CGI", "3%", { modo: "tabela", texto: "3" })).toEqual({
      de: "3%",
      para: TABELA_CGI,
    });
    expect(mudancaDeComissao("CGI", "3%", { modo: "combinado", texto: "3" })).toBeNull();
    expect(mudancaDeComissao("CGI", null, { modo: "tabela", texto: "" })).toBeNull();
    expect(mudancaDeComissao("CGI", "3%", { modo: "combinado", texto: "" })).toBeNull();
  });

  it("descreve a tabela de cada produto", () => {
    expect(descricaoDaTabela("CGI")).toBe(TABELA_CGI);
    expect(descricaoDaTabela("CONDOMINIO")).toBe("3,5%");
  });
});

describe("regra em vigor na Gestão comercial", () => {
  it("o contrato assinado manda, e o próximo mostra o que muda", () => {
    const contratada = { situacao: "contrato", regra: { tipo: "fixa", bps: 300 } } as const;
    expect(comissaoEmVigor("CGI", 300, contratada)).toEqual({
      descricao: "3%",
      origem: "contrato",
      proximo: null,
    });
    expect(comissaoEmVigor("CGI", null, contratada).proximo).toBe(TABELA_CGI);
  });

  it("sem contrato: percentual do cadastro ou a tabela, cada produto com a sua", () => {
    const sem = { situacao: "sem_contrato" } as const;
    expect(comissaoEmVigor("CONDOMINIO", null, sem)).toEqual({
      descricao: "3,5%",
      origem: "tabela",
      proximo: null,
    });
    expect(comissaoEmVigor("CONDOMINIO", 400, sem)).toMatchObject({
      descricao: "4%",
      origem: "cadastro",
    });
  });

  it("contrato que não se lê não vira padrão nenhum", () => {
    expect(comissaoEmVigor("CGI", 300, { situacao: "ilegivel" })).toEqual({
      descricao: null,
      origem: "contrato",
      proximo: "3%",
    });
  });

  it("contrato na tabela vigente não anuncia mudança", () => {
    const c = comissaoEmVigor("CGI", null, { situacao: "contrato", regra: TABELA_VIGENTE.CGI });
    expect(c).toEqual({ descricao: TABELA_CGI, origem: "contrato", proximo: null });
  });
});
