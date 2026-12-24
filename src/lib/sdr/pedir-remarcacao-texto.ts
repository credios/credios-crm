// Texto do modelo `pedido_remarcacao_reuniao` (aprovado no Meta). Puro — testável.
// Mudou o texto lá → mudar aqui: é o que fica no histórico que a Heloísa lê.

import { toYmdInBrt } from "@/lib/datetime/brt";
import { variavelLimpa } from "@/lib/notifications/aviso-lead-texto";

const fmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "24/12 às 17h30"; no próprio dia, "hoje (24/12) às 17h". */
function dataHora(d: Date, agora: Date): string {
  const p = fmt.formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const min = g("minute");
  const dia = `${g("day")}/${g("month")}`;
  const quando = toYmdInBrt(d) === toYmdInBrt(agora) ? `hoje (${dia})` : dia;
  return `${quando} às ${Number(g("hour"))}h${min === "00" ? "" : min}`;
}

export function variaveisPedidoRemarcacao(input: {
  leadNome: string;
  inicio: Date;
  consultorNome: string;
  opcoes: string;
  agora?: Date;
}): string[] {
  return [
    variavelLimpa(input.leadNome.trim().split(/\s+/)[0] ?? input.leadNome),
    dataHora(input.inicio, input.agora ?? new Date()),
    variavelLimpa(input.consultorNome.split(/\s+/)[0] ?? input.consultorNome),
    variavelLimpa(input.opcoes, 120),
  ];
}

export function textoPedidoRemarcacao([nome, quando, consultor, opcoes]: string[]): string {
  return [
    `Olá, ${nome}! Aqui é a Heloísa, assistente virtual da Credios.`,
    `Houve um engano no agendamento da sua reunião por vídeo de ${quando}: não estamos funcionando nesse dia. Pedimos desculpas pelo transtorno.`,
    `Podemos remarcar com o consultor ${consultor} para ${opcoes}, em qualquer horário dentro do horário comercial.`,
    "Qual dia e horário ficam melhores para você? É só responder por aqui.",
  ].join("\n\n");
}
