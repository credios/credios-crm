// Textos do lembrete da reunião ao cliente (owner, 25/12/2026): UM só, uma hora
// antes, com o WhatsApp do consultor para quem quiser adiantar a conversa.
// Puro — testável.
//
// O modelo `lembrete_reuniao_1h` é aprovado no Meta (utilidade, pt_BR). Mudou o
// texto lá → mudar aqui: é o que fica no histórico que a Heloísa lê.

import { variavelLimpa } from "@/lib/notifications/aviso-lead-texto";
import type { QuemFala } from "@/lib/promessas/texto";
import { comArtigo, maiuscula } from "@/lib/promessas/texto";

/** Cobre a rodada de 10 em 10 min: sai entre 55 e 65 min antes. */
export const LEMBRETE_ATE_MIN = 65;
/** Falhou o envio, tenta de novo até aqui; mais perto que isso já atrapalha. */
export const LEMBRETE_DESDE_MIN = 20;
/** Reunião marcada tão em cima da hora que o convite acabou de sair. */
export const MARCADA_AGORA_MIN = 90;

const partes = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "15h", "9h30". */
export function horaFalada(d: Date): string {
  const p = partes.formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const min = g("minute");
  return `${Number(g("hour"))}h${min === "00" ? "" : min}`;
}

/**
 * O cliente acabou de marcar (ou remarcar) para daqui a pouco: o convite com o
 * link saiu agora, e o lembrete seria a segunda mensagem igual.
 */
export function marcadaEmCimaDaHora(marcadaEm: Date, inicio: Date): boolean {
  return inicio.getTime() - marcadaEm.getTime() < MARCADA_AGORA_MIN * 60_000;
}

/** Código da sala ("abc-defg-hij"), que completa o botão "Entrar na reunião". */
export function codigoDaSala(meetLink: string | null): string | null {
  return meetLink?.match(/^https:\/\/meet\.google\.com\/([a-z0-9-]+)/i)?.[1] ?? null;
}

export function variaveisLembrete(input: { leadNome: string; inicio: Date; quem: QuemFala }): string[] {
  const quem = variavelLimpa(comArtigo(input.quem));
  return [
    variavelLimpa(input.leadNome.trim().split(/\s+/)[0] ?? input.leadNome),
    horaFalada(input.inicio),
    quem,
    quem,
  ];
}

/** O texto do modelo com as variáveis (histórico da conversa). */
export function textoLembrete([nome, hora, quem, chamar]: string[]): string {
  return [
    `Oi, ${nome}! Passando para lembrar da nossa reunião de hoje, às ${hora}, com ${quem}, da Credios.`,
    `Se quiser tirar alguma dúvida antes, é só chamar ${chamar} no WhatsApp: a conversa já começa por lá e a reunião rende mais.`,
    "Precisa mudar o horário? É só responder esta mensagem.",
  ].join("\n\n");
}

/** Sem botões (reserva em texto livre): os dois links vão escritos. */
export function textoLembreteLivre(
  vars: string[],
  links: { falar: string; sala: string | null },
): string {
  const chamar = maiuscula(vars[3] ?? "consultor");
  return [
    textoLembrete(vars),
    `${chamar} no WhatsApp: ${links.falar}${links.sala ? `\nEntrar na reunião: ${links.sala}` : ""}`,
  ].join("\n\n");
}

/** O que o cliente já encontra escrito quando abre a conversa com o consultor. */
export function mensagemAoConsultor(input: {
  leadNome: string;
  quem: QuemFala | null;
  inicio: Date;
  agora: Date;
}): string {
  const nome = input.leadNome.trim().split(/\s+/)[0] ?? "";
  const oi = input.quem ? `Oi, ${input.quem.nome}!` : "Oi!";
  const eu = nome ? ` Aqui é ${nome}.` : "";
  if (input.inicio.getTime() <= input.agora.getTime()) return `${oi}${eu}`;
  return `${oi}${eu} Temos reunião às ${horaFalada(input.inicio)} e eu queria adiantar uma dúvida:`;
}
