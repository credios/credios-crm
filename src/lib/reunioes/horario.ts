// Mudar o horário de uma reunião marcada e registrar a que aconteceu antes da
// hora (owner, 28/12/2026): regras puras. Testes: tests/reuniao-horario.test.ts.

/** Horário que a tela manda ("2026-12-28T09:00:00-03:00"), ou null. */
export function lerHorario(v: unknown): Date | null {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Por que o horário não pode mudar, ou null. Vale para antes ou depois, até no
 * mesmo dia e com a reunião já começada; terminada, o caminho é o registro.
 */
export function impedeMudarHorario(
  r: { status: string; inicio: Date; fim: Date },
  novo: Date | null,
  agora: Date = new Date(),
): string | null {
  if (r.status !== "agendada") return "Esta reunião já foi registrada ou cancelada. Atualize a página.";
  if (r.fim <= agora) return "O horário desta reunião já passou. Registre como foi: lá dá para remarcar.";
  if (!novo) return "Escolha o novo dia e o horário.";
  if (novo <= agora) return "Esse horário já passou. Se a reunião já aconteceu, marque como realizada.";
  if (novo.getTime() === r.inicio.getTime()) return "A reunião já está marcada para esse horário.";
  return null;
}

const FMT_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
const FMT_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Valores para os campos de dia e hora da tela, em Brasília. */
export function diaEHora(d: Date): { dia: string; hora: string } {
  return { dia: FMT_DIA.format(d), hora: FMT_HORA.format(d) };
}

const DURACAO_MIN_MS = 15 * 60_000;

export function duracaoDaReuniao(r: { inicio: Date; fim: Date }): number {
  return Math.max(DURACAO_MIN_MS, r.fim.getTime() - r.inicio.getTime());
}

/**
 * Realizada antes da hora: o horário vira o de agora (termina no registro), com
 * a mesma duração. Assim nada mais olha para o horário antigo. Null quando ela
 * já tinha começado.
 */
export function horarioAntecipado(
  r: { inicio: Date; fim: Date },
  agora: Date = new Date(),
): { inicio: Date; fim: Date } | null {
  if (r.inicio <= agora) return null;
  return { inicio: new Date(agora.getTime() - duracaoDaReuniao(r)), fim: agora };
}
