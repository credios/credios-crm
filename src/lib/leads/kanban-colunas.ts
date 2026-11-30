/**
 * Quais colunas o kanban mostra e para onde se pode soltar um cartão (plano de
 * design, 3.5 e 2.4.7). Só as etapas em andamento viram coluna; Fechado,
 * Perdido e Desqualificado aparecem como alvos de soltar enquanto se arrasta.
 * Se o filtro Status inclui um encerrado, ele vira coluna normal.
 */

export type StatusColuna = { key: string; label: string; eTerminal: boolean };

export type FiltroColunas = {
  /** Status escolhidos no filtro (`?status=a,b`). Vazio = sem filtro. */
  status: string[];
  incluirEncerrados: boolean;
  incluirFechados: boolean;
};

/**
 * Colunas do quadro, na ordem da configuração.
 *
 * - Sem filtro de status: todas as etapas em andamento, mais o encerrado que os
 *   interruptores antigos (`incluirEncerrados`, `incluirFechados`) trouxeram
 *   para a lista, senão os leads dele não teriam onde aparecer.
 * - Com filtro de status: o filtro decide quais colunas aparecem.
 */
export function colunasDoQuadro(
  statuses: StatusColuna[],
  filtro: FiltroColunas,
): StatusColuna[] {
  const emAndamento = statuses.filter((s) => !s.eTerminal);
  const escolhidas = filtro.status.length > 0;

  const colunas = statuses.filter((s) => {
    if (escolhidas) return filtro.status.includes(s.key);
    if (!s.eTerminal) return true;
    return s.key === "fechado" ? filtro.incluirFechados : filtro.incluirEncerrados;
  });

  // Filtro que não casa com nenhuma etapa conhecida (status desativado, link
  // antigo): melhor mostrar o quadro padrão do que um quadro vazio.
  return colunas.length > 0 ? colunas : emAndamento;
}

export type AlvoEncerramento = {
  key: string;
  /** Texto do alvo: "Fechar", "Perder", "Desqualificar". */
  rotulo: string;
  /** Só o fechamento muda de ícone e de regra (admin). */
  ganho: boolean;
};

const ROTULO_ALVO: Record<string, string> = {
  fechado: "Fechar",
  perdido: "Perder",
  desqualificado: "Desqualificar",
};

/**
 * Alvos de soltar: os status encerrados que NÃO são coluna. "Fechar" só para
 * quem pode fechar (admin). Um encerrado criado pelo admin entra com o próprio nome.
 */
export function alvosDeEncerramento(
  statuses: StatusColuna[],
  colunas: StatusColuna[],
  podeFechar: boolean,
): AlvoEncerramento[] {
  const visiveis = new Set(colunas.map((c) => c.key));
  return statuses
    .filter((s) => s.eTerminal && !visiveis.has(s.key))
    .filter((s) => s.key !== "fechado" || podeFechar)
    .map((s) => ({
      key: s.key,
      rotulo: ROTULO_ALVO[s.key] ?? s.label,
      ganho: s.key === "fechado",
    }));
}

/**
 * Só o admin fecha ou reabre: soltar em Fechado, ou tirar um cartão de Fechado,
 * é recusado para os demais perfis (comissão por banco é receita confidencial).
 */
export function movimentoRecusado(
  de: string,
  para: string,
  podeFechar: boolean,
): boolean {
  return !podeFechar && (de === "fechado" || para === "fechado");
}

/**
 * Agrupa por status. Lead com status que não é coluna (desativado, ou
 * encerrado que o filtro não pediu) vai para a primeira coluna, como sempre foi.
 */
export function agruparPorStatus<T extends { status: string }>(
  leads: T[],
  chaves: string[],
): Record<string, T[]> {
  const grupos: Record<string, T[]> = {};
  for (const chave of chaves) grupos[chave] = [];
  const reserva = chaves[0];
  if (reserva === undefined) return grupos;
  const conhecidas = new Set(chaves);
  for (const lead of leads) {
    grupos[conhecidas.has(lead.status) ? lead.status : reserva]!.push(lead);
  }
  return grupos;
}

/**
 * Coluna vazia encolhe para 44 px (2.4.7). Durante o arrasto o tamanho fica
 * congelado no que era ao pegar o cartão, senão o quadro se mexeria debaixo do
 * cursor a cada pré-visualização.
 */
export function colunaEncolhida(
  chave: string,
  itens: number,
  congeladas: ReadonlySet<string> | null,
): boolean {
  if (congeladas) return congeladas.has(chave);
  return itens === 0;
}

/** Colunas vazias neste instante (para congelar ao começar o arrasto). */
export function colunasVazias(grupos: Record<string, unknown[]>): Set<string> {
  return new Set(
    Object.entries(grupos)
      .filter(([, itens]) => itens.length === 0)
      .map(([chave]) => chave),
  );
}
