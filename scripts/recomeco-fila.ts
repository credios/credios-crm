// Distribuição do recomeço da fila de janeiro de 2027 (scripts/mensagens-2027.ts).
// Puro: tests/recomeco-fila.test.ts.

import { addDaysYmd } from "@/lib/datetime/brt";
import { ehDiaUtil } from "@/lib/minha-mesa/grupos";

/** 1 respondeu por último · 2 Perfil A · 3 reunião ou documento · 4 conversa recente · 5 parado. */
export type GrupoFila = 1 | 2 | 3 | 4 | 5;

export type ClienteDaFila = {
  id: string;
  consultorId: string | null;
  status: string;
  valorCentavos: number;
  perfilA: boolean;
  teveReuniaoOuDocumento: boolean;
  /** Última mensagem dele, no que o CRM vê. */
  clienteFalouEm: Date | null;
  /** Último contato nosso. */
  nosFalamosEm: Date | null;
};

const DIA_MS = 86_400_000;

export function grupoDaFila(c: ClienteDaFila, agora: Date): GrupoFila {
  const ha = (d: Date | null) => (d ? (agora.getTime() - d.getTime()) / DIA_MS : Infinity);
  if (c.clienteFalouEm && ha(c.clienteFalouEm) <= 30 && c.clienteFalouEm > (c.nosFalamosEm ?? new Date(0))) {
    return 1;
  }
  if (c.perfilA) return 2;
  if (c.teveReuniaoOuDocumento) return 3;
  // Contato nosso há pouco também conta: a resposta pode ter ido para um número
  // que o CRM não acompanha.
  return ha(c.clienteFalouEm) <= 60 || ha(c.nosFalamosEm) <= 30 ? 4 : 5;
}

/** Perfil A em conversa inicial começa pela ligação; os outros, do começo. */
export function passoInicial(c: Pick<ClienteDaFila, "status" | "perfilA">): number {
  return c.perfilA && c.status === "conversa_inicial" ? 1 : 0;
}

/**
 * Tarefa que mantém a data quando a cadência muda: continua do mesmo tipo.
 * Decisão → a última; ligação → a de ligar; o resto recomeça.
 */
export function passoEquivalente(
  tipoAntigo: string | undefined,
  passosNovos: readonly { tipo: string }[],
): number {
  if (tipoAntigo === "decisao") return passosNovos.length - 1;
  if (tipoAntigo === "ligacao") return Math.max(0, passosNovos.findIndex((p) => p.tipo === "ligacao"));
  return 0;
}

export type LugarNaFila = { cliente: ClienteDaFila; grupo: GrupoFila; dia: string; passo: number };

/** Chave de `ocupados`: quantas tarefas o consultor já tem naquele dia. */
export const vagaDe = (consultorId: string | null, dia: string) => `${consultorId ?? ""}|${dia}`;

/**
 * Até `porDia` clientes por dia útil para cada consultor, a partir de `inicio`
 * (YYYY-MM-DD), contando os que já estavam marcados para o dia. Primeiro o
 * grupo, depois quem teve contato nos últimos 30 dias, depois o valor. Cada
 * cliente continua com o consultor dele.
 */
export function distribuirFila(
  clientes: ClienteDaFila[],
  {
    inicio,
    porDia,
    agora,
    ocupados,
  }: { inicio: string; porDia: number; agora: Date; ocupados?: ReadonlyMap<string, number> },
): LugarNaFila[] {
  const recente = (c: ClienteDaFila) =>
    c.nosFalamosEm && agora.getTime() - c.nosFalamosEm.getTime() <= 30 * DIA_MS ? 0 : 1;
  const filas = new Map<string, LugarNaFila[]>();
  for (const cliente of clientes) {
    const dono = cliente.consultorId ?? "";
    const fila = filas.get(dono) ?? [];
    fila.push({ cliente, grupo: grupoDaFila(cliente, agora), dia: "", passo: passoInicial(cliente) });
    filas.set(dono, fila);
  }
  for (const fila of filas.values()) {
    fila.sort(
      (a, b) =>
        a.grupo - b.grupo ||
        recente(a.cliente) - recente(b.cliente) ||
        b.cliente.valorCentavos - a.cliente.valorCentavos ||
        a.cliente.id.localeCompare(b.cliente.id),
    );
    let dia = inicio;
    let postos = 0;
    for (const lugar of fila) {
      const jaTem = () => ocupados?.get(vagaDe(lugar.cliente.consultorId, dia)) ?? 0;
      while (!ehDiaUtil(dia) || postos + jaTem() >= porDia) {
        dia = addDaysYmd(dia, 1);
        postos = 0;
      }
      lugar.dia = dia;
      postos++;
    }
  }
  return [...filas.values()].flat();
}
