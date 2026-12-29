import { describe, expect, it } from "vitest";

import { MOTIVOS_DESQUALIFICACAO } from "@/lib/constants";
import {
  abaixoDoMinimo,
  contaOMinimo,
  decidirMinimo,
  MOTIVO_ABAIXO_DO_MINIMO,
  msgAbaixoDoMinimo,
  textoDoMinimo,
} from "@/lib/whatsapp/credito-minimo";

const IMOVEL = 40_000_000;
const decidir = (p: Partial<Parameters<typeof decidirMinimo>[0]>) =>
  decidirMinimo({ dito: undefined, resposta: null, emAberto: false, imovelCentavos: IMOVEL, ...p });

describe("decidirMinimo", () => {
  it("simulou 240 mil e baixou para 50 mil: explica, e o valor não vai para o cadastro", () => {
    expect(decidir({ dito: 50_000 })).toEqual({ passo: "explicar", valor: undefined });
    expect(decidir({ dito: 99_999 }).passo).toBe("explicar");
    expect(decidir({ dito: 100_000 })).toEqual({ passo: "segue", valor: 100_000 });
  });

  it("depois de ouvir o mínimo: aceita, recusa, muda de assunto ou insiste", () => {
    expect(decidir({ emAberto: true, resposta: "aceita" })).toEqual({ passo: "segue", valor: 100_000 });
    expect(decidir({ emAberto: true, resposta: "aceita", dito: 120_000 })).toEqual({ passo: "segue", valor: 120_000 });
    expect(decidir({ emAberto: true, dito: 240_000 })).toEqual({ passo: "segue", valor: 240_000 });
    expect(decidir({ emAberto: true, resposta: "recusa" }).passo).toBe("encerrar");
    expect(decidir({ emAberto: true, resposta: "recusa", dito: 50_000 }).passo).toBe("encerrar");
    expect(decidir({ emAberto: true })).toEqual({ passo: "aguardar", valor: undefined });
    expect(decidir({ emAberto: true, dito: 60_000 }).passo).toBe("explicar");
  });

  it("ninguém é encerrado sem ter ouvido o mínimo", () => {
    expect(decidir({ dito: 50_000, resposta: "recusa" }).passo).toBe("explicar");
    expect(decidir({ dito: 50_000, resposta: "recusa", jaOuviu: true }).passo).toBe("encerrar");
    expect(decidir({ resposta: "recusa", jaOuviu: true }).passo).toBe("segue");
    // Recusa junto de um valor aceito é leitura errada da IA.
    expect(decidir({ emAberto: true, resposta: "recusa", dito: 150_000 })).toEqual({ passo: "segue", valor: 150_000 });
  });

  it("imóvel que não comporta o mínimo segue o fluxo de antes", () => {
    expect(decidir({ dito: 50_000, imovelCentavos: 15_000_000 })).toEqual({ passo: "segue", valor: 50_000 });
    expect(decidir({ dito: 50_000, imovelCentavos: null }).passo).toBe("explicar");
  });
});

describe("textos do mínimo", () => {
  it("reconhece quando a resposta conta o mínimo", () => {
    expect(contaOMinimo("Hoje a gente trabalha a partir de R$ 100 mil.")).toBe(true);
    expect(contaOMinimo("O mínimo nesse tipo de crédito é R$ 100.000,00.")).toBe(true);
    expect(contaOMinimo("R$ 100 mil é o mínimo.")).toBe(true);
    expect(contaOMinimo("Combinado, seguimos com R$ 100 mil.")).toBe(false);
    expect(contaOMinimo("A taxa é a partir de 1,09%. Os R$ 100 mil saem em 240 meses.")).toBe(false);
  });

  it("usa a resposta dela só quando conta o mínimo e pergunta", () => {
    const pronto = "Hoje a gente trabalha com crédito a partir de R$ 100 mil. Esse valor te interessa?";
    expect(textoDoMinimo("Anotado, R$ 50 mil!")).toBe(pronto);
    expect(textoDoMinimo("")).toBe(pronto);
    expect(textoDoMinimo("O mínimo é R$ 100 mil.")).toBe("O mínimo é R$ 100 mil. Esse valor te interessa?");
    expect(textoDoMinimo("O mínimo é R$ 100 mil: serve para você?")).toBe("O mínimo é R$ 100 mil: serve para você?");
  });

  it("despedida e motivo", () => {
    expect(msgAbaixoDoMinimo("Teresa")).toMatch(/^Entendo, Teresa\. /);
    expect(msgAbaixoDoMinimo("")).toMatch(/^Entendo\. /);
    expect(msgAbaixoDoMinimo("Teresa")).not.toMatch(/pedido/i);
    expect(MOTIVOS_DESQUALIFICACAO).toContain(MOTIVO_ABAIXO_DO_MINIMO);
  });

  it("abaixoDoMinimo ignora valor ausente", () => {
    expect([null, undefined, 0, 9_999_999, 10_000_000].map(abaixoDoMinimo)).toEqual([false, false, false, true, false]);
  });
});
