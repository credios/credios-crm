/**
 * Primeiro nome para a saudação de e-mail automático, ou "" quando o que foi
 * digitado não parece nome.
 *
 * O simulador é aberto e o e-mail vai para o endereço digitado, sem ninguém
 * conferir. Com o nome livre, um robô manda link de golpe a terceiros com o
 * nosso remetente (em 28/12/2026 fizeram isso pelo formulário de contato do
 * site). Só passam letras, hífen e apóstrofo, com ponto apenas no fim ("M."):
 * sem ponto no meio não há endereço, e sem < e > não há HTML.
 */
const PRIMEIRO_NOME = /^\p{L}[\p{L}\p{M}'’-]{0,29}\.?$/u;
const ENDERECO_OU_CODIGO = /[<>@/\\]|www\./i;

export function nomeNaSaudacao(nome: string | null | undefined): string {
  const digitado = (nome ?? "").trim();
  if (ENDERECO_OU_CODIGO.test(digitado)) return "";
  const primeiro = digitado.split(/\s+/)[0] ?? "";
  return PRIMEIRO_NOME.test(primeiro) ? primeiro : "";
}

/** "Ana, vamos adiantar…" ou, sem nome, "Vamos adiantar…". */
export function comSaudacao(nome: string, frase: string): string {
  return nome ? `${nome}, ${frase}` : frase.charAt(0).toUpperCase() + frase.slice(1);
}
