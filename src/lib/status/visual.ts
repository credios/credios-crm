/**
 * Aparência de um status do funil (plano de design, 4.6).
 *
 * O status deixou de ter uma cor própria: é um ícone de progresso mais o nome.
 * A aparência vem de dados que já existem em `status_lead_config` (`ordem`,
 * `e_terminal`, chave), então um status criado pelo admin sai certo sem tocar em
 * código — antes ficava cinza.
 *
 *  - entrada:   primeiro status ativo não terminal (hoje `novo`) → anel tracejado
 *  - andamento: demais não terminais → anel com fatia (1/6 a 5/6, pela posição)
 *  - ganho:     `fechado` → círculo cheio com ✓ (verde)
 *  - encerrado: demais terminais (perdido, desqualificado…) → círculo cheio com ✕ (cinza)
 *  - desconhecido: chave fora da lista → anel pontilhado (cinza)
 */

export type StatusFase = "entrada" | "andamento" | "ganho" | "encerrado" | "desconhecido";

export type StatusVisual = {
  fase: StatusFase;
  /** Sextos preenchidos (1 a 5) quando `fase` é "andamento"; 0 nas demais. */
  fracao: number;
};

export type StatusRef = {
  key: string;
  label?: string;
  ordem: number;
  ativo?: boolean;
  eTerminal: boolean;
};

/**
 * Configuração padrão, a de produção hoje. Usada quando a tela não recebe a
 * configuração do admin (componente fora do provedor, testes).
 */
export const STATUS_PADRAO: StatusRef[] = [
  { key: "novo", ordem: 10, ativo: true, eTerminal: false },
  { key: "aguardando_resposta", ordem: 20, ativo: true, eTerminal: false },
  { key: "conversa_inicial", ordem: 30, ativo: true, eTerminal: false },
  { key: "reuniao_agendada", ordem: 35, ativo: true, eTerminal: false },
  { key: "aguardando_documentacao", ordem: 40, ativo: true, eTerminal: false },
  { key: "documentacao_enviada", ordem: 50, ativo: true, eTerminal: false },
  { key: "aguardando_cadastro", ordem: 60, ativo: true, eTerminal: false },
  { key: "em_negociacao", ordem: 70, ativo: true, eTerminal: false },
  { key: "fechado", ordem: 80, ativo: true, eTerminal: true },
  { key: "perdido", ordem: 90, ativo: true, eTerminal: true },
  { key: "desqualificado", ordem: 100, ativo: true, eTerminal: true },
];

/** Chave do status que significa "ganho" (única com regra própria no código). */
export const STATUS_GANHO = "fechado";

export function statusVisual(
  key: string,
  statuses: StatusRef[] = STATUS_PADRAO,
): StatusVisual {
  const alvo = statuses.find((s) => s.key === key);
  if (!alvo) return { fase: "desconhecido", fracao: 0 };

  if (alvo.eTerminal) {
    return { fase: key === STATUS_GANHO ? "ganho" : "encerrado", fracao: 0 };
  }

  // Posição entre os não terminais, por `ordem`. Os inativos entram na conta,
  // para um lead num status desativado ainda cair no lugar certo do funil.
  const andamento = statuses
    .filter((s) => !s.eTerminal)
    .sort((a, b) => a.ordem - b.ordem);
  const primeiroAtivo = andamento.find((s) => s.ativo !== false);
  if (primeiroAtivo && primeiroAtivo.key === key) return { fase: "entrada", fracao: 0 };

  const pos = andamento.findIndex((s) => s.key === key);
  const n = andamento.length;
  if (n <= 1 || pos <= 0) return { fase: "entrada", fracao: 0 };
  const sextos = Math.round((pos / (n - 1)) * 6);
  return { fase: "andamento", fracao: Math.min(5, Math.max(1, sextos)) };
}

/** Nome mostrado: o da configuração do admin; senão o padrão; senão a chave legível. */
export function statusRotulo(
  key: string,
  statuses: StatusRef[] = STATUS_PADRAO,
  padrao: Record<string, string> = {},
): string {
  const cfg = statuses.find((s) => s.key === key)?.label;
  if (cfg) return cfg;
  if (padrao[key]) return padrao[key];
  const legivel = key.replace(/_/g, " ").trim();
  return legivel.charAt(0).toUpperCase() + legivel.slice(1);
}
