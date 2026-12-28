import { describe, expect, it } from "vitest";

import {
  comPontos,
  curto,
  lerReais,
  passoDoValor,
  posicaoDoCursor,
} from "@/components/condominio-link/valor-digitado";

describe("campo de valor da simulação do condomínio", () => {
  it("lê o que se digita e o que se cola", () => {
    expect(lerReais("300000")).toBe(300_000);
    expect(lerReais("300.000")).toBe(300_000);
    expect(lerReais("R$ 300.000,00")).toBe(300_000);
    expect(lerReais("300000,5")).toBe(300_000);
    expect(lerReais("")).toBeNull();
    expect(lerReais("R$ ")).toBeNull();
  });

  it("põe os pontos sem transformar centavos em zeros a mais", () => {
    expect(comPontos("3000")).toBe("3.000");
    expect(comPontos("1234567")).toBe("1.234.567");
    expect(comPontos("0300")).toBe("300");
    expect(comPontos("R$ 300.000,00")).toBe("300.000,00");
    expect(comPontos("300.000,")).toBe("300.000,");
    expect(comPontos("300.000,001")).toBe("300.000,00");
    expect(lerReais(comPontos("300.000,00"))).toBe(300_000);
    expect(comPontos("abc")).toBe("");
    expect(comPontos(",5")).toBe("");
  });

  it("o cursor continua junto dos mesmos algarismos", () => {
    // "300000|" → fim do campo
    expect(posicaoDoCursor("300000", 6, "300.000")).toBe(7);
    // "35|0.000" (digitou o 5 no meio de 30.000)
    expect(posicaoDoCursor("350.000", 2, "350.000")).toBe(2);
    // Apagou o ponto de "500.|000": o cursor passa para antes dele.
    expect(posicaoDoCursor("500000", 3, "500.000")).toBe(3);
    expect(posicaoDoCursor("1.000", 0, "1.000")).toBe(0);
  });

  it("valores curtos, sem arredondar", () => {
    expect(curto(20_000)).toBe("R$ 20 mil");
    expect(curto(1_000_000)).toBe("R$ 1 milhão");
    expect(curto(1_500_000)).toBe("R$ 1,5 milhão");
    expect(curto(20_000_000)).toBe("R$ 20 milhões");
    expect(curto(1_250_000)).toBe("R$ 1.250.000");
    expect(curto(347_500)).toBe("R$ 347.500");
    expect(curto(500)).toBe("R$ 500");
  });

  it("passo dos botões acompanha o valor", () => {
    expect([150_000, 200_000, 999_999, 1_000_000].map(passoDoValor)).toEqual([10_000, 50_000, 50_000, 100_000]);
  });
});
