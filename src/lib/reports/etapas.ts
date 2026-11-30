/**
 * "Pipeline ativo por etapa" de Meu desempenho (decisão 14: a antiga tela
 * Consultores virou uma seção de lá): os leads ativos de um consultor
 * agrupados por status, na ordem em que o admin configurou o funil.
 */

export type StatusOrdem = { key: string; ordem: number };

export type EtapaResumo = {
  status: string;
  leads: number;
  valorCentavos: number;
};

/**
 * Agrupa por status e ordena pela configuração do admin (`ordem` crescente).
 * Status que não está na configuração (apagado, criado depois) vai para o fim,
 * em ordem alfabética. Etapa sem lead não aparece.
 */
export function agruparPorEtapa(
  leads: { status: string; valorCreditoCentavos: number | null }[],
  statuses: StatusOrdem[],
): EtapaResumo[] {
  const porStatus = new Map<string, EtapaResumo>();
  for (const l of leads) {
    const atual = porStatus.get(l.status) ?? {
      status: l.status,
      leads: 0,
      valorCentavos: 0,
    };
    atual.leads += 1;
    atual.valorCentavos += l.valorCreditoCentavos ?? 0;
    porStatus.set(l.status, atual);
  }

  return ordenarPorEtapa(Array.from(porStatus.values()), statuses);
}

/**
 * Ordena linhas que têm `status` pela configuração do admin: as que ele
 * conhece por `ordem` crescente, as demais no fim, em ordem alfabética.
 */
export function ordenarPorEtapa<T extends { status: string }>(
  linhas: T[],
  statuses: StatusOrdem[],
): T[] {
  const ordemDe = new Map(statuses.map((s) => [s.key, s.ordem]));
  return [...linhas].sort((a, b) => {
    const oa = ordemDe.get(a.status);
    const ob = ordemDe.get(b.status);
    if (oa != null && ob != null) return oa - ob;
    if (oa != null) return -1;
    if (ob != null) return 1;
    return a.status.localeCompare(b.status, "pt-BR");
  });
}

/** Total da carteira: número de leads e soma do valor buscado. */
export function totalDasEtapas(etapas: EtapaResumo[]): {
  leads: number;
  valorCentavos: number;
} {
  return etapas.reduce(
    (t, e) => ({
      leads: t.leads + e.leads,
      valorCentavos: t.valorCentavos + e.valorCentavos,
    }),
    { leads: 0, valorCentavos: 0 },
  );
}
