import type { Perfil } from "@/lib/auth/types";
import { formatBrlShort } from "@/lib/formatters/currency";
import { SORT_LEAD_KEYS, type SortLeadKey } from "@/lib/leads/sort-options";

/**
 * Filtros da lista e do kanban de leads (plano de design, 3.4, 3.5 e C11).
 *
 * Tudo aqui é puro: lê e escreve os parâmetros da URL, que continuam sendo os
 * de sempre (`status`, `consultorId`, `source`, `origem`, `channel`, `estado`,
 * `dispositivo`, `produto`, `valorMin`, `valorMax`, `dataDe`, `dataAte`,
 * `incluirEncerrados`, `incluirFechados`, `q`, `sortBy`, `sortDir`). Links
 * externos (Meu desempenho, relatórios, visões salvas) dependem dos nomes.
 */

export type MudancasUrl = Record<string, string | null>;

/** Sentinela do filtro "Sem dono" (lê-se `consultor_id IS NULL` em `list-leads.ts`). */
export const SEM_DONO = "__none__";

/** Parâmetros que são filtros: somem em "Limpar tudo". A busca e a ordenação ficam de fora. */
export const CHAVES_FILTRO = [
  "status",
  "consultorId",
  "source",
  "origem",
  "channel",
  "estado",
  "dispositivo",
  "produto",
  "parceiroId",
  "atendimento",
  "valorMin",
  "valorMax",
  "dataDe",
  "dataAte",
  "incluirEncerrados",
  "incluirFechados",
  // Atalhos dos cartões de saúde (Meu desempenho → "Ver lista").
  "ultimoContato",
  "sla",
  "acao",
] as const;

/** Os três filtros que ficam sempre à vista, por perfil (C11). */
export type FiltroFixo = "status" | "consultor" | "canal" | "produto";

export function filtrosFixosDoPerfil(perfil: Perfil): FiltroFixo[] {
  if (perfil === "marketing") return ["status", "canal", "produto"];
  if (perfil === "consultor") return ["status", "produto"];
  return ["status", "consultor", "produto"];
}

/** O que vai dentro de "＋ Filtro", na ordem da tela. */
export type FiltroExtra =
  | "atendimento"
  | "canal"
  | "fonte"
  | "estado"
  | "dispositivo"
  | "valor"
  | "periodo"
  | "consultor";

export function filtrosExtrasDoPerfil(perfil: Perfil): FiltroExtra[] {
  if (perfil === "marketing") {
    // Canal já é fixo para o marketing; o consultor entra aqui.
    return ["fonte", "estado", "dispositivo", "valor", "periodo", "consultor"];
  }
  return ["atendimento", "canal", "fonte", "estado", "dispositivo", "valor", "periodo"];
}

/** Atendimento por IA: quem escolheu a Heloísa no fim da simulação. */
export const OPCOES_ATENDIMENTO = [
  { valor: "ia", rotulo: "Escolheram a Heloísa" },
  { valor: "ia-agora", rotulo: "Com a Heloísa agora" },
] as const;

/** O consultor vê só os leads dele: não existe filtro de consultor para ele. */
export function temFiltroConsultor(perfil: Perfil): boolean {
  return perfil !== "consultor";
}

export function lerLista(valor: string | null | undefined): string[] {
  if (!valor) return [];
  return valor.split(",").map((s) => s.trim()).filter(Boolean);
}

/**
 * Aplica mudanças aos parâmetros. `null` ou vazio remove a chave. Mudar
 * qualquer coisa volta para a primeira página (como sempre foi), a menos que a
 * própria mudança traga `page`.
 */
export function aplicarMudancas(
  base: URLSearchParams | string,
  mudancas: MudancasUrl,
): URLSearchParams {
  const p = new URLSearchParams(typeof base === "string" ? base : base.toString());
  for (const [chave, valor] of Object.entries(mudancas)) {
    if (valor == null || valor === "") p.delete(chave);
    else p.set(chave, valor);
  }
  if (!("page" in mudancas)) p.delete("page");
  return p;
}

/** "Limpar tudo": tira filtros, busca e página; mantém a ordenação escolhida. */
export function limparFiltros(base: URLSearchParams | string): URLSearchParams {
  const p = new URLSearchParams(typeof base === "string" ? base : base.toString());
  for (const chave of CHAVES_FILTRO) p.delete(chave);
  p.delete("q");
  p.delete("page");
  return p;
}

/** Quantidade de parâmetros de filtro presentes (sem contar busca e ordenação). */
export function temFiltroAtivo(params: URLSearchParams): boolean {
  return CHAVES_FILTRO.some((c) => !!params.get(c));
}

// ---------------------------------------------------------------------------
// Status (decisão 29): atalhos "Ativos" e "Todos" + escolha por status
// ---------------------------------------------------------------------------

export type EstadoStatus =
  | { modo: "ativos" }
  | { modo: "todos" }
  /** Link antigo: só um dos dois interruptores de encerrados ligado. */
  | { modo: "incluindo"; perdidos: boolean; fechados: boolean }
  | { modo: "selecao"; chaves: string[] };

export function lerEstadoStatus(params: URLSearchParams): EstadoStatus {
  const chaves = lerLista(params.get("status"));
  if (chaves.length > 0) return { modo: "selecao", chaves };
  const perdidos = params.get("incluirEncerrados") === "1";
  const fechados = params.get("incluirFechados") === "1";
  if (perdidos && fechados) return { modo: "todos" };
  if (perdidos || fechados) return { modo: "incluindo", perdidos, fechados };
  return { modo: "ativos" };
}

export const MUDANCAS_STATUS_ATIVOS: MudancasUrl = {
  status: null,
  incluirEncerrados: null,
  incluirFechados: null,
};

export const MUDANCAS_STATUS_TODOS: MudancasUrl = {
  status: null,
  incluirEncerrados: "1",
  incluirFechados: "1",
};

/** Escolher status um a um: vira `status=a,b`; sem nenhum, volta para "Ativos". */
export function mudancasStatusSelecao(chaves: string[]): MudancasUrl {
  if (chaves.length === 0) return MUDANCAS_STATUS_ATIVOS;
  return { status: chaves.join(","), incluirEncerrados: null, incluirFechados: null };
}

/** Texto do status no botão do filtro (`curto`) ou na etiqueta ativa. `null` = padrão, sem filtro. */
export function resumoStatus(
  estado: EstadoStatus,
  rotulo: (chave: string) => string,
  curto: boolean,
): string | null {
  switch (estado.modo) {
    case "ativos":
      return null;
    case "todos":
      return "Todos";
    case "incluindo": {
      const extras = [
        ...(estado.perdidos ? [rotulo("perdido"), rotulo("desqualificado")] : []),
        ...(estado.fechados ? [rotulo("fechado")] : []),
      ];
      return curto ? "Ativos +" : `Ativos + ${extras.join(", ")}`;
    }
    case "selecao": {
      const nomes = estado.chaves.map(rotulo);
      if (nomes.length === 1) return nomes[0]!;
      if (curto) return String(nomes.length);
      return nomes.length === 2 ? nomes.join(", ") : `${nomes.length} selecionados`;
    }
  }
}

/** Com texto na busca a listagem procura em todos os status (`list-leads.ts`). */
export function buscandoEmTodosOsStatus(params: URLSearchParams): boolean {
  if (!(params.get("q") ?? "").trim()) return false;
  const modo = lerEstadoStatus(params).modo;
  return modo !== "selecao" && modo !== "todos";
}

// ---------------------------------------------------------------------------
// Canal e fonte caminham juntos
// ---------------------------------------------------------------------------

export type FonteRef = { source: string; channel: string; displayName: string };

/** Trocar o canal limpa a fonte que não pertence a ele. */
export function mudancasCanal(
  params: URLSearchParams,
  canal: string | null,
  fontes: FonteRef[],
): MudancasUrl {
  const m: MudancasUrl = { channel: canal };
  const fonteAtual = params.get("source") ?? params.get("origem");
  if (canal && fonteAtual) {
    const aindaValida = fontes.some((f) => f.source === fonteAtual && f.channel === canal);
    if (!aindaValida) {
      m.source = null;
      m.origem = null;
    }
  }
  return m;
}

/** Escolher a fonte preenche o canal dela; `origem` acompanha `source` (listagens antigas). */
export function mudancasFonte(fonte: string | null, fontes: FonteRef[]): MudancasUrl {
  const m: MudancasUrl = { source: fonte, origem: fonte };
  if (fonte) {
    const achada = fontes.find((f) => f.source === fonte);
    if (achada) m.channel = achada.channel;
  }
  return m;
}

/** Fontes que cabem no canal escolhido (todas, sem canal). */
export function fontesDoCanal(fontes: FonteRef[], canal: string | null): FonteRef[] {
  return canal ? fontes.filter((f) => f.channel === canal) : fontes;
}

// ---------------------------------------------------------------------------
// Etiquetas dos filtros ativos
// ---------------------------------------------------------------------------

export type ChipLista = {
  chave: string;
  rotulo: string;
  /** Mudanças que desfazem este filtro. */
  remover: MudancasUrl;
};

export type ContextoChips = {
  consultores: { id: string; nome: string }[];
  fontes: FonteRef[];
  /** Id de quem está logado: "Meus leads". */
  meuId?: string | null;
  /** O marketing não tem este filtro: a listagem ignora, e a etiqueta não aparece. */
  semAtendimento?: boolean;
  rotuloStatus: (chave: string) => string;
  rotuloProduto: (produto: string) => string;
};

/** "2026-11-30" → "30/11/2026", sem passar por Date (não depende de fuso). */
export function dataCurta(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function rotuloConsultor(
  valor: string,
  consultores: { id: string; nome: string }[],
  meuId?: string | null,
): string {
  if (valor === SEM_DONO) return "Sem dono";
  if (meuId && valor === meuId) return "Meus leads";
  return consultores.find((c) => c.id === valor)?.nome ?? "Consultor";
}

function inteiroOuNull(v: string | null): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function rotuloValor(min: number | null, max: number | null): string | null {
  if (min != null && max != null) return `${formatBrlShort(min)} – ${formatBrlShort(max)}`;
  if (min != null) return `${formatBrlShort(min)}+`;
  if (max != null) return `até ${formatBrlShort(max)}`;
  return null;
}

export function rotuloPeriodo(de: string | null, ate: string | null): string | null {
  if (de && ate) return `${dataCurta(de)} a ${dataCurta(ate)}`;
  if (de) return `desde ${dataCurta(de)}`;
  if (ate) return `até ${dataCurta(ate)}`;
  return null;
}

export function montarChips(params: URLSearchParams, ctx: ContextoChips): ChipLista[] {
  const chips: ChipLista[] = [];

  const estado = lerEstadoStatus(params);
  const resumo = resumoStatus(estado, ctx.rotuloStatus, false);
  if (resumo) {
    chips.push({ chave: "status", rotulo: `Status: ${resumo}`, remover: MUDANCAS_STATUS_ATIVOS });
  }

  const consultor = params.get("consultorId");
  if (consultor) {
    chips.push({
      chave: "consultor",
      rotulo: `Consultor: ${rotuloConsultor(consultor, ctx.consultores, ctx.meuId)}`,
      remover: { consultorId: null },
    });
  }

  const produto = params.get("produto");
  if (produto) {
    chips.push({
      chave: "produto",
      rotulo: `Produto: ${ctx.rotuloProduto(produto)}`,
      remover: { produto: null },
    });
  }

  const parceiro = params.get("parceiroId");
  if (parceiro) {
    chips.push({
      chave: "parceiro",
      rotulo:
        parceiro === "qualquer"
          ? "Indicados por parceiros"
          : `Parceiro: ${params.get("parceiroNome") ?? "selecionado"}`,
      remover: { parceiroId: null, parceiroNome: null },
    });
  }

  const atendimento = OPCOES_ATENDIMENTO.find((o) => o.valor === params.get("atendimento"));
  if (atendimento && !ctx.semAtendimento) {
    chips.push({ chave: "atendimento", rotulo: atendimento.rotulo, remover: { atendimento: null } });
  }

  const canal = params.get("channel");
  if (canal) chips.push({ chave: "canal", rotulo: `Canal: ${canal}`, remover: { channel: null } });

  const fonte = params.get("source") ?? params.get("origem");
  if (fonte) {
    const nome = ctx.fontes.find((f) => f.source === fonte)?.displayName ?? fonte;
    chips.push({
      chave: "fonte",
      rotulo: `Fonte: ${nome}`,
      remover: { source: null, origem: null },
    });
  }

  const uf = params.get("estado");
  if (uf) chips.push({ chave: "estado", rotulo: `UF: ${uf}`, remover: { estado: null } });

  const dispositivo = params.get("dispositivo");
  if (dispositivo) {
    chips.push({
      chave: "dispositivo",
      rotulo: `Dispositivo: ${dispositivo}`,
      remover: { dispositivo: null },
    });
  }

  const valor = rotuloValor(inteiroOuNull(params.get("valorMin")), inteiroOuNull(params.get("valorMax")));
  if (valor) {
    chips.push({
      chave: "valor",
      rotulo: `Valor: ${valor}`,
      remover: { valorMin: null, valorMax: null },
    });
  }

  const periodo = rotuloPeriodo(params.get("dataDe"), params.get("dataAte"));
  if (periodo) {
    chips.push({
      chave: "periodo",
      rotulo: `Criado: ${periodo}`,
      remover: { dataDe: null, dataAte: null },
    });
  }

  return chips;
}

// ---------------------------------------------------------------------------
// Ordenação por clique no cabeçalho
// ---------------------------------------------------------------------------

export type Direcao = "asc" | "desc";

/** Direção ao escolher uma coluna pela primeira vez: recente/maior primeiro, texto de A a Z. */
export const DIRECAO_PADRAO: Record<SortLeadKey, Direcao> = {
  criado_em: "desc",
  atualizado_em: "desc",
  ultimo_contato: "desc",
  nome: "asc",
  valor_credito: "desc",
  status: "asc",
  origem: "asc",
};

export type Ordenacao = { sortBy: SortLeadKey; sortDir: Direcao };

export const ORDENACAO_LISTA: Ordenacao = { sortBy: "criado_em", sortDir: "desc" };
/** No kanban, o último contato mais antigo vem primeiro: o que está sendo esquecido sobe. */
export const ORDENACAO_KANBAN: Ordenacao = { sortBy: "ultimo_contato", sortDir: "asc" };

export function lerOrdenacao(
  params: URLSearchParams,
  padrao: Ordenacao = ORDENACAO_LISTA,
): Ordenacao {
  const by = params.get("sortBy");
  const dir = params.get("sortDir");
  const sortBy = (SORT_LEAD_KEYS as readonly string[]).includes(by ?? "")
    ? (by as SortLeadKey)
    : padrao.sortBy;
  const sortDir: Direcao = dir === "asc" || dir === "desc" ? dir : padrao.sortDir;
  return { sortBy, sortDir };
}

/** Clicar na coluna já ordenada inverte; clicar em outra usa a direção padrão dela. */
export function proximaOrdenacao(atual: Ordenacao, clicada: SortLeadKey): Ordenacao {
  if (atual.sortBy === clicada) {
    return { sortBy: clicada, sortDir: atual.sortDir === "asc" ? "desc" : "asc" };
  }
  return { sortBy: clicada, sortDir: DIRECAO_PADRAO[clicada] };
}

// ---------------------------------------------------------------------------
// Paginação
// ---------------------------------------------------------------------------

/** "1–50 de 124" (e "0 leads" sem resultado). */
export function faixaDaPagina(page: number, pageSize: number, total: number): string {
  if (total === 0) return "0 leads";
  const inicio = (page - 1) * pageSize + 1;
  const fim = Math.min(total, page * pageSize);
  return `${inicio}–${fim} de ${total}`;
}
