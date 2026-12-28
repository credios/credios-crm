// Peças puras das simulações: taxa ao mês → ao ano e o código das simulações
// que o parceiro gera no portal. A conta do condomínio mora em
// src/lib/condominio/simulacao.ts (link do síndico e portal, a mesma).

export function anualiza(taxaAmPct: number): number {
  return (Math.pow(1 + taxaAmPct / 100, 12) - 1) * 100;
}

/** CD = condomínio, HE = garantia de imóvel. Seis algarismos; a proposta do CRM (HE) tem quatro. */
export const CODIGO_SIMULACAO_PARCEIRO_REGEX = /^(CD|HE)-\d{4}-\d{6}$/;

export function gerarCodigoSimulacaoParceiro(
  prefixo: "CD" | "HE",
  agora: Date = new Date(),
  rand: () => number = Math.random,
): string {
  const seq = Math.floor(rand() * 1_000_000)
    .toString()
    .padStart(6, "0");
  // Ano de Brasília: no servidor (UTC), 31/12 depois das 21h já seria o ano seguinte.
  const ano = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(agora);
  return `${prefixo}-${ano}-${seq}`;
}
