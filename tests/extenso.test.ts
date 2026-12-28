import { expect, it } from "vitest";

import { reaisPorExtenso } from "@/lib/formatters/extenso";

it.each([
  [0, "zero reais"],
  [1, "um real"],
  [0.01, "um centavo"],
  [100, "cem reais"],
  [101.5, "cento e um reais e cinquenta centavos"],
  [1_000, "mil reais"],
  [1_100, "mil e cem reais"],
  [1_234, "mil, duzentos e trinta e quatro reais"],
  [2_045, "dois mil e quarenta e cinco reais"],
  [23_456.78, "vinte e três mil, quatrocentos e cinquenta e seis reais e setenta e oito centavos"],
  [500_000, "quinhentos mil reais"],
  [1_000_000, "um milhão de reais"],
  [1_250_000, "um milhão, duzentos e cinquenta mil reais"],
  [2_000_300, "dois milhões e trezentos reais"],
  [20_000_000, "vinte milhões de reais"],
])("%s por extenso", (valor, texto) => {
  expect(reaisPorExtenso(valor)).toBe(texto);
});
