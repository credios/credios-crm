// Valor em reais por extenso ("cento e vinte mil reais"), para textos de ata.

const UNIDADES = [
  "", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez",
  "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove",
];
const DEZENAS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CENTENAS = [
  "", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos",
  "seiscentos", "setecentos", "oitocentos", "novecentos",
];

function ate999(n: number): string {
  if (n === 100) return "cem";
  const resto = n % 100;
  const partes = [
    CENTENAS[Math.floor(n / 100)]!,
    resto < 20 ? UNIDADES[resto]! : DEZENAS[Math.floor(resto / 10)]!,
    resto >= 20 ? UNIDADES[resto % 10]! : "",
  ];
  return partes.filter(Boolean).join(" e ");
}

/** Inteiro de 0 a 999.999.999.999, por extenso. */
export function inteiroPorExtenso(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0 || n > 999_999_999_999) return "";
  if (n === 0) return "zero";
  const escalas: [number, string, string][] = [
    [1_000_000_000, "bilhão", "bilhões"],
    [1_000_000, "milhão", "milhões"],
    [1_000, "mil", "mil"],
    [1, "", ""],
  ];
  let resto = n;
  const grupos: { valor: number; texto: string }[] = [];
  for (const [escala, um, varios] of escalas) {
    const g = Math.floor(resto / escala);
    resto %= escala;
    if (!g) continue;
    const texto = escala === 1_000 && g === 1 ? "mil" : [ate999(g), g === 1 ? um : varios].filter(Boolean).join(" ");
    grupos.push({ valor: g, texto });
  }
  // "e" antes do último grupo quando ele é menor que 100 ou centena exata.
  const ultimo = grupos.at(-1)!;
  if (grupos.length === 1) return ultimo.texto;
  const liga = ultimo.valor < 100 || ultimo.valor % 100 === 0 ? " e " : ", ";
  return grupos.slice(0, -1).map((g) => g.texto).join(", ") + liga + ultimo.texto;
}

/** 23456.78 → "vinte e três mil, quatrocentos e cinquenta e seis reais e setenta e oito centavos". */
export function reaisPorExtenso(valor: number): string {
  const total = Math.round(valor * 100);
  const reais = Math.floor(total / 100);
  const cents = total % 100;
  const partes: string[] = [];
  if (reais > 0 || cents === 0) {
    const de = reais >= 1_000_000 && reais % 1_000_000 === 0 ? "de " : "";
    partes.push(`${inteiroPorExtenso(reais)} ${de}${reais === 1 ? "real" : "reais"}`);
  }
  if (cents > 0) partes.push(`${inteiroPorExtenso(cents)} ${cents === 1 ? "centavo" : "centavos"}`);
  return partes.join(" e ");
}
