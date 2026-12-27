// Frases da promessa de contato. Quem escreve hora e nome é o código, nunca a
// IA (heloisa.ts proíbe; guardas.ts confere). Puro.

import { rotuloPromessa } from "@/lib/promessas/hora";

export type QuemFala = {
  /** Primeiro nome. */
  nome: string;
  /** Número de trabalho, em dígitos com DDI (5547…). Sem número, a frase omite. */
  numero: string | null;
  /** "o" | "a" quando sabemos; "" = nome sem artigo. */
  artigo: "o" | "a" | "";
};

export type SituacaoPromessa =
  /** Acabou de ser criada (ou o cliente trocou o horário). */
  | "nova"
  /** Já existia: a hora combinada continua valendo. */
  | "mantida"
  /** Já existia e o consultor perdeu a hora. */
  | "atrasada";

export type PromessaDita = {
  situacao: SituacaoPromessa;
  para: Date;
  pedida: boolean;
  ajustada: boolean;
  quem: QuemFala;
};

/** +55 47 93385-2630 → (47) 93385-2630 */
export function telefoneNaFrase(digitos: string): string {
  const d = digitos.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : digitos;
}

/** "o Rodrigo"; sem saber o artigo, só o nome. */
export const comArtigo = (q: QuemFala) => (q.artigo ? `${q.artigo} ${q.nome}` : q.nome);
export const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Quem fala, quando e por qual número. */
export function frasePromessa(p: PromessaDita, agora: Date): string {
  const quem = comArtigo(p.quem);
  const numero = p.quem.numero ? telefoneNaFrase(p.quem.numero) : null;
  if (p.situacao === "atrasada") {
    return `Desculpe a demora! ${maiuscula(quem)} ainda não conseguiu falar com você. Acabei de avisar de novo, como prioridade${numero ? `, e o contato vem deste número: ${numero}` : ""}.`;
  }
  const quando = rotuloPromessa(p.para, agora, p.pedida);
  if (p.situacao === "mantida") {
    return `${maiuscula(quem)} vai falar com você ${quando}${numero ? `, pelo número ${numero}` : ""}. Já deixei a sua mensagem anotada por aqui.`;
  }
  const ajuste = p.ajustada
    ? "O nosso atendimento é de segunda a sexta, das 8h às 18h, então deixei para o horário mais próximo. "
    : "";
  const fim = p.pedida && !p.ajustada ? "" : " Se outro horário for melhor, é só me dizer 🙂";
  return `${ajuste}Quem vai falar com você é ${quem}, da equipe da Credios, ${quando}${numero ? `, por este número: ${numero}` : ""}.${fim}`;
}

/** O cliente está sozinho na videochamada. `jaAvisado`: ele insistiu dentro dos 10 minutos. */
export function fraseNaSala(quem: QuemFala | null, jaAvisado = false): string {
  if (!quem) return "Desculpe pela espera! Já avisei a nossa equipe agora mesmo, com urgência.";
  if (jaAvisado) {
    return `Obrigada por esperar! O aviso já chegou para ${comArtigo(quem)}, e o retorno vem na própria chamada ou por mensagem.`;
  }
  const numero = quem.numero ? ` Se preferir sair da sala, o contato vem deste número: ${telefoneNaFrase(quem.numero)}.` : "";
  return `Desculpe pela espera! Já avisei ${comArtigo(quem)} agora mesmo: em até 10 minutos você tem um retorno, na própria chamada ou por mensagem.${numero}`;
}
