// O campo de valor: o que a pessoa digita ou cola vira reais inteiros. Puro.

import { dinheiro } from "@/lib/condominio/textos";

/** "R$ 300.000,00" → 300000. Null = campo vazio. */
export function lerReais(texto: string): number | null {
  const digitos = texto.replace(/,.*$/, "").replace(/\D/g, "");
  return digitos ? Number(digitos) : null;
}

/**
 * Põe os pontos enquanto se digita. Os centavos digitados continuam visíveis até
 * sair do campo: se sumissem na hora, "300.000,00" viraria 30 milhões.
 */
export function comPontos(texto: string): string {
  const [antes = "", ...depois] = texto.split(",");
  const reais = antes
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "")
    .replace(/\B(?=(\d{3})+$)/g, ".");
  return reais && depois.length ? `${reais},${depois.join("").replace(/\D/g, "").slice(0, 2)}` : reais;
}

/** Onde fica o cursor depois de pôr os pontos: à esquerda dos mesmos algarismos de antes. */
export function posicaoDoCursor(digitado: string, cursor: number, formatado: string): number {
  let aDireita = digitado.slice(cursor).replace(/[^\d,]/g, "").length;
  let i = formatado.length;
  while (i > 0 && aDireita > 0) if (formatado[--i] !== ".") aDireita--;
  // Antes do ponto, e não depois: senão apagar o ponto não sai do lugar.
  return formatado[i - 1] === "." ? i - 1 : i;
}

/** "R$ 20 mil", "R$ 1,5 milhão". Nunca arredonda: valor quebrado sai por inteiro. */
export function curto(v: number): string {
  if (v >= 1_000_000 && v % 100_000 === 0) {
    return `R$ ${(v / 1_000_000).toLocaleString("pt-BR")} ${v < 2_000_000 ? "milhão" : "milhões"}`;
  }
  if (v >= 1_000 && v < 1_000_000 && v % 1_000 === 0) return `R$ ${v / 1_000} mil`;
  return dinheiro(v);
}

/** De quanto em quanto os botões mudam o valor. */
export const passoDoValor = (v: number): number => (v < 200_000 ? 10_000 : v < 1_000_000 ? 50_000 : 100_000);
