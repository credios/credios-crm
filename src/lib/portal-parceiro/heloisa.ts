import { linkWhatsApp, NUMERO_HELOISA } from "@/components/portal/textos";

// O parceiro é sempre convidado a chamar a Heloísa (owner, 28/12/2026): na tela
// final do cadastro e nos e-mails. Ela só escreve primeiro depois de um dia útil
// sem mensagem dele (`chamarQuemNaoChamou`, em whatsapp/parceiros). Puro.

/**
 * A mensagem que já vai escrita. A conversa reconhece cada uma sem a IA
 * (`ehFalaPronta`), e o filtro de entrada precisa ler todas como parceria.
 */
const FALA = {
  cadastro: "Olá, Heloísa! Fiz o meu cadastro de parceiro da Credios.",
  email: "Olá, Heloísa! Recebi o e-mail do meu cadastro de parceiro da Credios.",
  duvida: "Olá, Heloísa! Já sou parceiro da Credios e tenho uma dúvida.",
  interesse: "Olá, Heloísa! Quero ser parceiro da Credios.",
} as const;

export type FalaHeloisa = keyof typeof FALA;

export const FALAS_PARA_HELOISA: readonly string[] = Object.values(FALA);

export const linkHeloisa = (fala: FalaHeloisa): string => linkWhatsApp(NUMERO_HELOISA, FALA[fala]);

/** Veio pelo botão da tela ou do e-mail, sem mudar o texto. */
export const ehFalaPronta = (texto: string): boolean => FALAS_PARA_HELOISA.includes(texto.trim());
