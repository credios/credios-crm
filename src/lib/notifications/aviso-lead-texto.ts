// Montagem das variáveis do modelo `aviso_lead_consultor` (aprovado na Meta).
// Puro — testável. O modelo diz:
//   "Olá, {{1}}! Um lead {{2}} entrou no funil e está com você.
//    Nome: {{3}} / Crédito pedido: {{4}} / Imóvel: {{5}} ..."  + botão "Abrir no CRM".

/** Variável de modelo não aceita quebra de linha, tab nem espaços em sequência. */
export function variavelLimpa(v: string, max = 60): string {
  const limpo = v.replace(/\s+/g, " ").trim().slice(0, max);
  return limpo || "não informado";
}

const reais = (centavos: number | null) =>
  centavos == null
    ? "não informado"
    : `R$ ${Math.round(centavos / 100).toLocaleString("pt-BR")}`;

export function variaveisDoAviso(input: {
  consultorNome: string;
  perfil: "A1" | "A2";
  leadNome: string;
  valorCreditoCentavos: number | null;
  valorImovelCentavos: number | null;
}): string[] {
  return [
    variavelLimpa(input.consultorNome.split(/\s+/)[0] ?? input.consultorNome),
    input.perfil,
    variavelLimpa(input.leadNome),
    reais(input.valorCreditoCentavos),
    reais(input.valorImovelCentavos),
  ];
}
