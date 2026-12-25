// Até quando o consultor promete falar com o cliente (owner, 25/12/2026).
// Puro, sem banco: quem escreve a frase é `texto.ts`; quem grava é
// `registrar.ts`. Calendário de `src/lib/horario-comercial.ts` (feriados
// nacionais, recesso, seg–sex 8h–18h, Brasília).
//
//  - dentro do expediente até 17h: 2 horas de atendimento, sem contar o almoço
//    (12h–13h), arredondado para a hora cheia seguinte, no máximo 18h;
//  - a partir das 17h, à noite, fim de semana ou feriado: próximo dia útil às 10h;
//  - antes das 8h de um dia útil: hoje às 10h;
//  - o cliente pediu um horário: vale o dele, se for possível.

import { semExpediente } from "@/lib/horario-comercial";

const TZ = "America/Sao_Paulo";
const ABRE = 8;
const FECHA = 18;
const ALMOCO_DE = 12;
const ALMOCO_ATE = 13;
/** Depois disso não dá mais para prometer para hoje. */
const CORTE = 17;
const PRIMEIRA_DO_DIA = 10;
const HORAS_DE_ATENDIMENTO = 2;
/** Pedido em cima da hora não é horário: vale a régua normal. */
const FOLGA_DO_PEDIDO_MS = 15 * 60_000;
/** Mais longe que isso é data mal lida. */
const PEDIDO_MAX_DIAS = 90;
export const MINUTOS_NA_SALA = 10;

type Partes = { ymd: string; hora: number };

function partesBrt(d: Date): Partes {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "0";
  const hora = Number(v("hour")) % 24;
  return { ymd: `${v("year")}-${v("month")}-${v("day")}`, hora: hora + Number(v("minute")) / 60 };
}

/** Dia (YYYY-MM-DD) + hora decimal de Brasília → instante. */
function em(ymd: string, hora: number): Date {
  const h = Math.floor(hora);
  const m = Math.round((hora - h) * 60);
  return new Date(`${ymd}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-03:00`);
}

function somarDias(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function diaUtil(ymd: string): boolean {
  const semana = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  return semana !== 0 && semana !== 6 && !semExpediente(em(ymd, 12));
}

/** Primeiro dia útil depois deste. */
export function proximoDiaUtil(ymd: string): string {
  let d = somarDias(ymd, 1);
  for (let i = 0; i < 20 && !diaUtil(d); i++) d = somarDias(d, 1);
  return d;
}

function horarioPadrao(agora: Date): Date {
  const { ymd, hora } = partesBrt(agora);
  if (!diaUtil(ymd) || hora >= CORTE) return em(proximoDiaUtil(ymd), PRIMEIRA_DO_DIA);
  if (hora < ABRE) return em(ymd, PRIMEIRA_DO_DIA);
  let inicio = hora;
  let falta = HORAS_DE_ATENDIMENTO;
  if (inicio >= ALMOCO_DE && inicio < ALMOCO_ATE) inicio = ALMOCO_ATE;
  if (inicio < ALMOCO_DE && inicio + falta > ALMOCO_DE) {
    falta -= ALMOCO_DE - inicio;
    inicio = ALMOCO_ATE;
  }
  return em(ymd, Math.min(FECHA, Math.ceil(inicio + falta - 1e-9)));
}

export type HoraPrometida = {
  para: Date;
  /** O cliente disse quando prefere — a frase diz "às", não "até as". */
  pedida: boolean;
  /** O horário pedido caiu fora do atendimento e foi para o mais próximo. */
  ajustada: boolean;
};

/** Horário pedido pelo cliente: "AAAA-MM-DDTHH:MM" (Brasília). "" ou ilegível → null. */
export function lerHorarioPedido(v: string | null | undefined): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec((v ?? "").trim());
  if (!m) return null;
  const hora = Number(m[2]);
  const minuto = Number(m[3]);
  if (hora > 23 || minuto > 59) return null;
  const d = new Date(`${m[1]}T${m[2]}:${m[3]}:00-03:00`);
  return Number.isNaN(d.getTime()) || partesBrt(d).ymd !== m[1] ? null : d;
}

/** Até quando prometer o contato. */
export function prometerPara(agora: Date, pedido?: Date | null): HoraPrometida {
  const padrao = { para: horarioPadrao(agora), pedida: false, ajustada: false };
  if (!pedido) return padrao;
  const distancia = pedido.getTime() - agora.getTime();
  if (distancia < FOLGA_DO_PEDIDO_MS || distancia > PEDIDO_MAX_DIAS * 86_400_000) return padrao;

  const { ymd, hora } = partesBrt(pedido);
  if (!diaUtil(ymd)) return { para: em(proximoDiaUtil(ymd), PRIMEIRA_DO_DIA), pedida: true, ajustada: true };
  if (hora >= ABRE && hora <= FECHA) return { para: em(ymd, hora), pedida: true, ajustada: false };
  // Fora do expediente num dia útil: a ponta mais próxima do mesmo dia, se
  // ainda der tempo; senão, o próximo dia útil.
  const para = em(ymd, hora < ABRE ? ABRE : FECHA);
  if (para.getTime() - agora.getTime() < 30 * 60_000) {
    return { para: em(proximoDiaUtil(ymd), PRIMEIRA_DO_DIA), pedida: true, ajustada: true };
  }
  return { para, pedida: true, ajustada: true };
}

/** O cliente está sozinho na videochamada: minutos, não horas. */
export function prometerNaSala(agora: Date): HoraPrometida {
  return { para: new Date(agora.getTime() + MINUTOS_NA_SALA * 60_000), pedida: false, ajustada: false };
}

const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** "15h" ou "14h15" (Brasília). */
export function rotuloHora(d: Date): string {
  const { hora } = partesBrt(d);
  const h = Math.floor(hora + 1e-9);
  const m = Math.round((hora - h) * 60);
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/** Para quem atende: "Cliente espera o seu contato hoje até as 15h". */
export function tituloPromessa(
  p: { para: Date; pedida: boolean; dita: boolean },
  agora: Date,
): { titulo: string; vencida: boolean } {
  const vencida = agora >= p.para;
  if (!vencida) {
    const quando = rotuloPromessa(p.para, agora, p.pedida);
    return { titulo: `${p.dita ? "Cliente espera o seu contato" : "Falar com o cliente"} ${quando}`, vencida };
  }
  const dia = partesBrt(p.para).ymd;
  const desde =
    dia === partesBrt(agora).ymd
      ? `as ${rotuloHora(p.para)}`
      : `${dia.slice(8, 10)}/${dia.slice(5, 7)}, ${rotuloHora(p.para)}`;
  return { titulo: p.dita ? `Cliente esperando desde ${desde}` : `Falar com o cliente: era até ${desde}`, vencida };
}

/**
 * "hoje até as 15h", "amanhã às 15h", "segunda-feira, 28/12, até as 10h".
 * `pedida` troca "até as" por "às".
 */
export function rotuloPromessa(para: Date, agora: Date, pedida = false): string {
  const alvo = partesBrt(para).ymd;
  const hoje = partesBrt(agora).ymd;
  const hora = `${pedida ? "às" : "até as"} ${rotuloHora(para)}`;
  if (alvo === hoje) return `hoje ${hora}`;
  if (alvo === somarDias(hoje, 1)) return `amanhã ${hora}`;
  const semana = SEMANA[new Date(`${alvo}T12:00:00Z`).getUTCDay()];
  return `${semana}, ${alvo.slice(8, 10)}/${alvo.slice(5, 7)}, ${hora}`;
}
