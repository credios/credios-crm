// Texto do modelo `avaliacao_google_ano_novo` (Meta, Marketing, pt_BR), com
// botão fixo para a avaliação da Credios no Google. Puro — testável.
// Vale para janeiro; fora dele há o `avaliacao_google_atendimento`, sem a saudação.
// Mudou o texto lá → mudar aqui: é o que fica no histórico do cliente.
// "do {{2}}" e "trabalho dele": o modelo só serve para consultor homem.
//
// Regras do Google (contribution policy): não oferecer nada em troca, não
// sugerir nota nem o que escrever (inclusive citar o nome do consultor).

import { variavelLimpa } from "@/lib/notifications/aviso-lead-texto";

const primeiro = (nome: string) => variavelLimpa(nome.trim().split(/\s+/)[0] ?? nome);

export function variaveisAvaliacao(input: { leadNome: string; consultorNome: string }): string[] {
  return [primeiro(input.leadNome), primeiro(input.consultorNome)];
}

export function textoAvaliacao([nome, consultor]: string[]): string {
  return [
    `Oi, ${nome}! Aqui é a Heloísa, da Credios. Feliz Ano Novo para você e sua família!`,
    `Estamos começando 2027 ouvindo os nossos clientes, e queremos saber o que você achou do atendimento do ${consultor}. Você pode contar a sua experiência no Google? Leva cerca de um minuto.`,
    "A avaliação vale para a Credios e também para o trabalho dele, então a sua opinião faz diferença.",
    "Obrigada pela confiança!",
  ].join("\n\n");
}
