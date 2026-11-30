/**
 * Filtros e busca da lista de parceiros (plano de design, 3.9 e decisão 33).
 * Lógica pura: a página monta o SQL a partir daqui e os testes cobrem as
 * regras sem banco.
 */
import { PARCEIRO_SEGMENTOS, type ParceiroSegmento } from "./constants";

/** Alternador da lista: uma fileira só, com contadores. */
export const FILTROS_PARCEIROS = [
  "todos",
  "triagem",
  "andamento",
  "ativos",
  "perdidos",
] as const;
export type FiltroParceiros = (typeof FILTROS_PARCEIROS)[number];

export const FILTRO_PARCEIROS_ROTULO: Record<FiltroParceiros, string> = {
  todos: "Todos",
  triagem: "Triagem",
  andamento: "Em andamento",
  ativos: "Ativos",
  perdidos: "Perdidos",
};

/** Estados que contam como "em andamento" (do candidato novo ao convidado). */
export const STATUS_EM_ANDAMENTO = [
  "novo",
  "em_contato",
  "reuniao",
  "proposta_enviada",
  "convidado_portal",
] as const;

/** Valor de `responsavel` na URL para "sem dono". */
export const RESPONSAVEL_SEM_DONO = "sem";

export function lerFiltroParceiros(valor: string | null | undefined): FiltroParceiros {
  return (FILTROS_PARCEIROS as readonly string[]).includes(valor ?? "")
    ? (valor as FiltroParceiros)
    : "todos";
}

export function lerSegmentoParceiro(valor: string | null | undefined): ParceiroSegmento | null {
  return (PARCEIRO_SEGMENTOS as readonly string[]).includes(valor ?? "")
    ? (valor as ParceiroSegmento)
    : null;
}

type ParceiroBasico = { status: string; consultorId: string | null };

/** Candidato novo, sem responsável: a fila que o admin tria. */
export function emTriagem(p: ParceiroBasico): boolean {
  return p.status === "novo" && p.consultorId == null;
}

/** O parceiro entra neste filtro? (mesma regra que o SQL da página aplica) */
export function pertenceAoFiltro(p: ParceiroBasico, filtro: FiltroParceiros): boolean {
  switch (filtro) {
    case "todos":
      return true;
    case "triagem":
      return emTriagem(p);
    case "andamento":
      return (STATUS_EM_ANDAMENTO as readonly string[]).includes(p.status);
    case "ativos":
      return p.status === "ativo";
    case "perdidos":
      return p.status === "perdido";
  }
}

/** Contadores do alternador, no mesmo recorte da lista. */
export function contarPorFiltro<T extends ParceiroBasico>(
  parceiros: readonly T[],
): Record<FiltroParceiros, number> {
  const contagem = { todos: 0, triagem: 0, andamento: 0, ativos: 0, perdidos: 0 };
  for (const p of parceiros) {
    for (const f of FILTROS_PARCEIROS) {
      if (pertenceAoFiltro(p, f)) contagem[f]++;
    }
  }
  return contagem;
}

/**
 * Texto da busca por nome ou empresa: sem espaços sobrando, no máximo 80
 * caracteres; vazio vira `null` (sem filtro).
 */
export function termoDeBuscaParceiro(texto: string | null | undefined): string | null {
  const termo = (texto ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  return termo ? termo : null;
}

/** Escapa `%`, `_` e `\` para o termo valer como texto num `ILIKE`. */
export function escaparLike(termo: string): string {
  return termo.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Padrão `ILIKE` ("contém") para o termo, já escapado. */
export function padraoDeBusca(termo: string): string {
  return `%${escaparLike(termo)}%`;
}

/** Versão em memória da busca: o parceiro bate com o termo (nome ou empresa)? */
export function bateComBusca(
  p: { nome: string; empresa: string | null },
  termo: string | null,
): boolean {
  if (!termo) return true;
  const alvo = termo.toLocaleLowerCase("pt-BR");
  return (
    p.nome.toLocaleLowerCase("pt-BR").includes(alvo) ||
    (p.empresa ?? "").toLocaleLowerCase("pt-BR").includes(alvo)
  );
}

/**
 * Um matiz por significado, não por estado (plano de design, 6.9): novo pede
 * atenção (azul), os de andamento são neutros, ativo é ganho (verde) e perdido
 * é encerrado (vermelho).
 */
export type SignificadoStatusParceiro = "info" | "neutral" | "success" | "danger";

export function significadoDoStatusParceiro(status: string): SignificadoStatusParceiro {
  if (status === "novo") return "info";
  if (status === "ativo") return "success";
  if (status === "perdido") return "danger";
  return "neutral";
}
