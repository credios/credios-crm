// Lógica PURA da tela "Sem dono" (plano de design, 3.6; decisão 16): recorte por
// idade, LTV, rótulo da Heloísa e a frase de "por que está sem dono". Sem banco,
// para ser testada (tests/mesa-triagem.test.ts) e usada por componentes de cliente.

import { LTV_MAX } from "@/lib/politica-credito";

/** Passou disso desde que chegou, o lead é "parado". */
export const DIAS_LEAD_PARADO = 30;

const DIA_MS = 24 * 60 * 60 * 1000;

export type RecorteSemDono = "recentes" | "parados" | "todos";

/** Chegou há mais de 30 dias. */
export function ehParado(chegouEm: Date, agora: Date = new Date()): boolean {
  return agora.getTime() - chegouEm.getTime() > DIAS_LEAD_PARADO * DIA_MS;
}

export function contarRecortes(
  chegadas: Date[],
  agora: Date = new Date(),
): Record<RecorteSemDono, number> {
  const parados = chegadas.filter((c) => ehParado(c, agora)).length;
  return { recentes: chegadas.length - parados, parados, todos: chegadas.length };
}

/** Abre em "Recentes" se houver algum; senão em "Todos". */
export function recorteInicial(contagem: Record<RecorteSemDono, number>): RecorteSemDono {
  return contagem.recentes > 0 ? "recentes" : "todos";
}

export function noRecorte(
  recorte: RecorteSemDono,
  chegouEm: Date,
  agora: Date = new Date(),
): boolean {
  if (recorte === "todos") return true;
  return recorte === "parados" ? ehParado(chegouEm, agora) : !ehParado(chegouEm, agora);
}

/**
 * "há 5 min", "há 3 h", "há 12 d", "há 3 m" (meses), "há 1 a" (anos): a idade do
 * lead numa coluna estreita.
 */
export function chegouHa(chegouEm: Date, agora: Date = new Date()): string {
  const min = Math.max(0, Math.floor((agora.getTime() - chegouEm.getTime()) / 60_000));
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 60) return `há ${d} d`;
  const meses = Math.floor(d / 30);
  if (meses < 12) return `há ${meses} m`;
  return `há ${Math.floor(d / 365)} a`;
}

/**
 * LTV em %: o crédito total (o buscado mais o saldo devedor a quitar) sobre o
 * valor do imóvel. `null` sem um dos dois valores.
 */
export function ltvPercent(
  creditoCentavos: number | null | undefined,
  imovelCentavos: number | null | undefined,
): number | null {
  if (creditoCentavos == null || !imovelCentavos || imovelCentavos <= 0) return null;
  return Math.round((creditoCentavos / imovelCentavos) * 100);
}

/** Acima de 60% o lead está fora da política (a trava da simulação). */
export function ltvForaDaPolitica(ltv: number | null): boolean {
  return ltv != null && ltv > LTV_MAX * 100;
}

/**
 * O que a Heloísa fez com o lead (campo `qualif_whatsapp_status`), em palavras do
 * consultor. Vazio = ela nem chegou a abordar.
 */
export function rotuloHeloisa(status: string | null | undefined): string {
  switch (status) {
    case null:
    case undefined:
    case "":
      return "Não abordou";
    case "template_enviado":
      return "Sem resposta";
    case "em_andamento":
    case "agendando":
    case "remarcando":
      return "Conversando";
    case "agenda":
      return "Reunião marcada";
    case "optout":
      return "Pediu pausa";
    case "concluida":
      return "Concluída";
    default:
      return "Conversando";
  }
}

type EventoSistema = { conteudo: string | null };

/**
 * Uma frase de por que o lead está sem dono, lida dos eventos que o sistema
 * gravou na timeline (do mais novo para o mais antigo). `null` quando não dá
 * para saber.
 */
export function motivoSemDono(eventos: EventoSistema[]): string | null {
  for (const e of eventos) {
    const texto = e.conteudo ?? "";
    if (/^Lead movido para pool não-atribuído$/.test(texto)) {
      return "Alguém tirou o consultor e devolveu o lead para sem dono.";
    }
    let m = texto.match(/^Lead criado via webhook \(([^)]+)\)/);
    if (m) {
      return m[1] === "pool_default"
        ? "Chegou pelo site e nenhuma regra de distribuição se aplicou."
        : `Chegou pelo site e a regra “${m[1]}” mandou para sem dono.`;
    }
    m = texto.match(/^Lead criado manualmente por ([\s\S]+?)(?: \(engine: [^)]*\))?(?: — [\s\S]*)?$/);
    if (m) return `Criado à mão por ${m[1]}, sem consultor.`;
  }
  return null;
}
