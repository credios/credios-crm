/**
 * Horário comercial conforme CLAUDE.md §6.8:
 * 08:00–18:00 horário de Brasília, segunda a sexta, exceto feriados nacionais
 * e os dias em que a Credios não abre (DIAS_SEM_EXPEDIENTE).
 * Feriados: fixos + móveis (Carnaval, Sexta-feira Santa, Corpus Christi),
 * calculados pela Páscoa (Meeus) — sem dependência externa.
 */
const TIMEZONE = "America/Sao_Paulo";
const ABRE_HORA = 8;
const FECHA_HORA = 18; // exclusivo: 18:00 já é fora do horário

export type HoraBrt = {
  diaSemana: number; // 0=domingo, 6=sábado
  hora: number; // 0-23
};

// Criar um Intl.DateTimeFormat é caro, e minutosUteisEntre chama isto por minuto.
const FMT_SEMANA_HORA = new Intl.DateTimeFormat("en-US", {
  timeZone: TIMEZONE,
  weekday: "short",
  hour: "2-digit",
  hour12: false,
});
const FMT_YMD = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function obterHoraBrt(date: Date = new Date()): HoraBrt {
  const parts = FMT_SEMANA_HORA.formatToParts(date);
  const weekdayShort = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const hourStr = parts.find((p) => p.type === "hour")?.value ?? "0";
  const map: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    diaSemana: map[weekdayShort] ?? 0,
    hora: parseInt(hourStr, 10),
  };
}

// ── Feriados nacionais ──
// Páscoa pelo algoritmo de Meeus/Jones/Butcher (gregoriano).
function pascoa(ano: number): { mes: number; dia: number } {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return { mes, dia };
}

function ymdMaisDias(ano: number, mes: number, dia: number, delta: number): string {
  const d = new Date(Date.UTC(ano, mes - 1, dia + delta));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

const feriadosCache = new Map<number, Set<string>>();

/** Feriados nacionais do ano (YYYY-MM-DD). */
export function feriadosNacionais(ano: number): Set<string>  {
  const hit = feriadosCache.get(ano);
  if (hit) return hit;
  const p = pascoa(ano);
  const fixos = [
    `${ano}-01-01`, // Confraternização
    `${ano}-04-21`, // Tiradentes
    `${ano}-05-01`, // Trabalho
    `${ano}-09-07`, // Independência
    `${ano}-10-12`, // N. Sra. Aparecida
    `${ano}-11-02`, // Finados
    `${ano}-11-15`, // Proclamação
    `${ano}-11-20`, // Consciência Negra (nacional desde 2024)
    `${ano}-12-25`, // Natal
  ];
  const moveis = [
    ymdMaisDias(ano, p.mes, p.dia, -48), // Carnaval (segunda)
    ymdMaisDias(ano, p.mes, p.dia, -47), // Carnaval (terça)
    ymdMaisDias(ano, p.mes, p.dia, -2), // Sexta-feira Santa
    ymdMaisDias(ano, p.mes, p.dia, 60), // Corpus Christi
  ];
  const set = new Set([...fixos, ...moveis]);
  feriadosCache.set(ano, set);
  return set;
}

function ymdBrt(date: Date): string {
  return FMT_YMD.format(date);
}

export function ehFeriadoNacional(date: Date = new Date()): boolean {
  const ymd = ymdBrt(date);
  return feriadosNacionais(Number(ymd.slice(0, 4))).has(ymd);
}

/**
 * Dias úteis em que a Credios NÃO abre (recesso, ponte), YYYY-MM-DD. Não aceitam
 * reunião nem contam como horário comercial. Feriado nacional não precisa entrar
 * aqui. Definidos pelo owner em 24/12/2026.
 */
export const DIAS_SEM_EXPEDIENTE: ReadonlySet<string> = new Set([
  "2026-12-24", // véspera de Natal
  "2026-12-31", // véspera de Ano-Novo
]);

/** A Credios não abre neste dia: feriado nacional ou recesso. */
export function semExpediente(date: Date = new Date()): boolean {
  return ehFeriadoNacional(date) || DIAS_SEM_EXPEDIENTE.has(ymdBrt(date));
}

/** O dia que cai `n` dias úteis depois de `desde` (seg a sex, sem feriado nem recesso). */
export function somarDiasUteis(desde: Date, n: number): Date {
  let d = desde;
  for (let faltam = n; faltam > 0; ) {
    d = new Date(d.getTime() + 86_400_000);
    const { diaSemana } = obterHoraBrt(d);
    if (diaSemana !== 0 && diaSemana !== 6 && !semExpediente(d)) faltam -= 1;
  }
  return d;
}

export function dentroHorarioComercial(date: Date = new Date()): boolean {
  const { diaSemana, hora } = obterHoraBrt(date);
  if (diaSemana === 0 || diaSemana === 6) return false;
  if (hora < ABRE_HORA || hora >= FECHA_HORA) return false;
  if (semExpediente(date)) return false;
  return true;
}

/**
 * Minutos de horário comercial entre `desde` e `ate` (resolução de 1 minuto,
 * limitado a 10 dias — o suficiente pra qualquer prazo de atendimento).
 */
export function minutosUteisEntre(desde: Date, ate: Date = new Date()): number {
  const fim = Math.min(ate.getTime(), desde.getTime() + 10 * 86_400_000);
  let minutos = 0;
  for (let t = desde.getTime(); t + 60_000 <= fim; t += 60_000) {
    if (dentroHorarioComercial(new Date(t))) minutos += 1;
  }
  return minutos;
}

/**
 * Antecedência mínima para o cliente marcar reunião (owner, 29/11/2026): 2 horas
 * ÚTEIS, para o consultor conseguir ver o convite antes.
 */
export const ANTECEDENCIA_REUNIAO_MIN_UTEIS = 120;

/**
 * Primeiro instante em que já passaram `minutos` de horário comercial a partir
 * de `agora`. Ex.: sexta 17h + 120 → segunda 9h.
 */
export function primeiroInicioComAntecedencia(
  agora: Date = new Date(),
  minutos: number = ANTECEDENCIA_REUNIAO_MIN_UTEIS,
): Date {
  let t = agora.getTime();
  let acumulados = 0;
  const limite = t + 15 * 86_400_000;
  while (acumulados < minutos && t < limite) {
    if (dentroHorarioComercial(new Date(t))) acumulados += 1;
    t += 60_000;
  }
  return new Date(t);
}
