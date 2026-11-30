/**
 * Saúde da carteira (Meu desempenho): o ponto de cor de cada número e o
 * endereço do "Ver lista". O número do cartão e o total da lista abertos pelo
 * link têm de bater — por isso o link leva o consultor e o mesmo atalho que a
 * lista entende (`condicoesAtalhoSaude`, em lib/leads/busca.ts).
 */

export type TomSaude = "warning" | "danger" | undefined;

/** Zero não marca nada; até 3 pede atenção (âmbar); acima disso é vermelho. */
export function toneSaude(n: number): TomSaude {
  if (n <= 0) return undefined;
  return n <= 3 ? "warning" : "danger";
}

export type AtalhoSaude =
  | { ultimoContato: "esfriando" }
  | { sla: "atrasado" }
  | { acao: "pendente" };

/** Endereço da lista de leads com o atalho de saúde, do consultor dado. */
export function hrefVerLista(consultorId: string, atalho: AtalhoSaude): string {
  const params = new URLSearchParams({ consultorId });
  for (const [k, v] of Object.entries(atalho)) params.set(k, v);
  return `/leads?${params.toString()}`;
}
