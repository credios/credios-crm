// Funil dos relatórios: quantos leads passaram DE VERDADE por cada etapa. Puro.
//
// O começo do atendimento não é uma fila: a maioria marca a reunião direto pelo
// site, e outros conversam antes. Supor que quem chegou a uma etapa passou por
// todas as anteriores inflava as etapas do meio (em 26/12/2026, 80 leads em
// "Conversa inicial" quando 41 tinham passado por ela).

export type EtapaDoFunil = {
  status: string;
  nome: string;
  /** Leads que estão ou já estiveram nesta etapa. */
  leads: number;
  /** Parte do total de leads do período, de 0 a 1. */
  parcela: number;
};

export type FunilPorEtapa = { total: number; etapas: EtapaDoFunil[] };

/** `etapas` na ordem do admin; `passaram`: status → leads que passaram por ele. */
export function montarFunil(
  etapas: readonly { key: string; nome: string }[],
  passaram: ReadonlyMap<string, number>,
  total: number,
): FunilPorEtapa {
  return {
    total,
    etapas: etapas.map((e) => {
      const leads = passaram.get(e.key) ?? 0;
      return { status: e.key, nome: e.nome, leads, parcela: total > 0 ? leads / total : 0 };
    }),
  };
}
