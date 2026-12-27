// Registro obrigatório da reunião (owner, 25/12/2026): regras puras. Sem banco,
// usadas pelo servidor e pela tela — testadas em tests/reuniao-desfecho.test.ts.

import { etapaSemReuniao } from "@/lib/cadencia/tipos";
import { minutosUteisEntre, primeiroInicioComAntecedencia } from "@/lib/horario-comercial";

/**
 * Só reuniões a partir daqui são cobradas. As antigas sem registro ficam onde
 * sempre estiveram (Minha mesa) e não travam ninguém.
 */
export const INICIO_OBRIGATORIO = new Date("2026-12-28T00:00:00-03:00");

export const RESULTADOS = ["realizada", "no_show", "consultor_ausente", "remarcada"] as const;
export type ResultadoReuniao = (typeof RESULTADOS)[number];

/** aviso (ainda sem cobrança) → atencao (âmbar) → urgente (vermelho) → travado (só o registro na tela). */
export type NivelPendencia = "aviso" | "atencao" | "urgente" | "travado";

/** Minutos de expediente desde o fim da reunião em que cada nível começa. */
export const ATENCAO_MIN = 30;
export const URGENTE_MIN = 60;
export const TRAVA_MIN = 240;
/** Reunião em curso ou começando em menos disso: nada cobre a tela. */
export const FOLGA_OUTRA_REUNIAO_MIN = 30;
/** "Preciso de 10 minutos": quanto dura a saída da tela travada. */
export const SAIDA_MIN = 10;

// Contar minuto a minuto é barato, mas a tela pergunta a cada minuto pelas
// mesmas reuniões: o resultado é fixo, então fica guardado.
const instantes = new Map<string, Date>();
function depoisDe(fim: Date, minutos: number): Date {
  const chave = `${fim.getTime()}:${minutos}`;
  let d = instantes.get(chave);
  if (!d) {
    if (instantes.size > 500) instantes.clear();
    d = primeiroInicioComAntecedencia(fim, minutos);
    instantes.set(chave, d);
  }
  return d;
}

export function nivelDaPendencia(fim: Date, agora: Date = new Date()): NivelPendencia {
  if (agora >= depoisDe(fim, TRAVA_MIN)) return "travado";
  if (agora >= depoisDe(fim, URGENTE_MIN)) return "urgente";
  if (agora >= depoisDe(fim, ATENCAO_MIN)) return "atencao";
  return "aviso";
}

/** Quando o CRM pausa se ninguém registrar ("sexta 17h" + 4 h úteis → segunda 11h). */
export function momentoDaTrava(fim: Date): Date {
  return depoisDe(fim, TRAVA_MIN);
}

/** 0 a 1: quanto do prazo até a pausa já passou. */
export function progressoAteATrava(fim: Date, agora: Date = new Date()): number {
  if (agora >= momentoDaTrava(fim)) return 1;
  return Math.min(1, minutosUteisEntre(fim, agora) / TRAVA_MIN);
}

/** Outra reunião agora ou logo em seguida: o consultor precisa da tela livre. */
export function outraReuniaoPerto(
  reunioes: readonly { inicio: Date; fim: Date }[],
  agora: Date = new Date(),
): boolean {
  const limite = agora.getTime() + FOLGA_OUTRA_REUNIAO_MIN * 60_000;
  return reunioes.some((r) => r.inicio.getTime() <= limite && r.fim.getTime() > agora.getTime());
}

export const RESUMO_MIN_CARACTERES = 60;
export const RESUMO_MIN_PALAVRAS = 10;
export const RESUMO_MAX = 4000;

const palavras = (t: string) => t.split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p));

/** O que falta para o resumo valer, ou null quando está bom. */
export function faltaNoResumo(texto: string | null | undefined): string | null {
  const t = (texto ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "Conte em poucas frases o que vocês conversaram.";
  const faltam = RESUMO_MIN_CARACTERES - t.length;
  if (faltam > 0) return faltam === 1 ? "Falta 1 letra." : `Faltam ${faltam} letras.`;
  const lista = palavras(t);
  if (lista.length < RESUMO_MIN_PALAVRAS) return "Conte um pouco mais, com frases inteiras.";
  // "ok ok ok ok…" passa no tamanho e não conta nada.
  if (new Set(lista.map((p) => p.toLowerCase())).size < RESUMO_MIN_PALAVRAS * 0.6) {
    return "Conte o que foi combinado, sem repetir palavras.";
  }
  return null;
}

/** O que a lista de pendências manda para a tela (datas em ISO). */
/**
 * Etapa do lead depois do registro. Quem faltou e já marcou outro horário
 * sozinho continua em "reunião agendada": não volta para a fila de reconvite.
 */
export function etapaDepoisDoRegistro(
  resultado: ResultadoReuniao,
  temNovaReuniao: boolean,
  statusAtual: string,
): string {
  if (resultado === "realizada") return "aguardando_documentacao";
  if (resultado === "remarcada" || temNovaReuniao) return "reuniao_agendada";
  return etapaSemReuniao(statusAtual);
}

export type PendenciaReuniao = {
  reuniaoId: string;
  leadId: string;
  leadNome: string;
  leadWhatsapp: string | null;
  inicio: string;
  fim: string;
  /** "hoje às 10h", "ontem às 15h30", "segunda, 28/12, às 8h". */
  quando: string;
  nivel: NivelPendencia;
  /** "hoje às 14h30": quando o CRM pausa. */
  travaQuando: string;
  /** 0 a 1: quanto do prazo até a pausa já passou (a barra da faixa). */
  progresso: number;
  /** A reunião é de quem está olhando (admin vê também as dos outros). */
  minha: boolean;
  /** O lead pode ter passado para outra pessoa: aí a ficha não abre. */
  abreFicha: boolean;
  consultorNome: string | null;
};

const FMT_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
const FMT_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "numeric",
  minute: "2-digit",
});
const FMT_SEMANA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
});

/** "hoje às 10h", "ontem às 15h30", "amanhã às 9h", "segunda-feira, 28/12, às 8h". */
export function quandoFalado(d: Date, agora: Date = new Date()): string {
  const [h, m] = FMT_HORA.format(d).split(":");
  const hora = `às ${Number(h)}h${m === "00" ? "" : m}`;
  const dia = FMT_DIA.format(d);
  const outro = (dias: number) => FMT_DIA.format(new Date(agora.getTime() + dias * 86_400_000));
  if (dia === outro(0)) return `hoje ${hora}`;
  if (dia === outro(-1)) return `ontem ${hora}`;
  if (dia === outro(1)) return `amanhã ${hora}`;
  return `${FMT_SEMANA.format(d)}, ${hora}`;
}

/**
 * Trava desligada por variável de ambiente (sem mexer no código): a faixa e os
 * avisos continuam, nada cobre a tela e o lead não congela.
 */
export function travaLigada(env: string | undefined = process.env.TRAVA_REUNIAO): boolean {
  return (env ?? "").trim().toLowerCase() !== "off";
}
