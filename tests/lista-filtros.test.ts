import { describe, expect, it } from "vitest";

import {
  aplicarMudancas,
  buscandoEmTodosOsStatus,
  CHAVES_FILTRO,
  dataCurta,
  faixaDaPagina,
  filtrosExtrasDoPerfil,
  filtrosFixosDoPerfil,
  fontesDoCanal,
  lerEstadoStatus,
  lerOrdenacao,
  limparFiltros,
  montarChips,
  mudancasCanal,
  mudancasFonte,
  mudancasStatusSelecao,
  MUDANCAS_STATUS_ATIVOS,
  MUDANCAS_STATUS_TODOS,
  ORDENACAO_KANBAN,
  proximaOrdenacao,
  resumoStatus,
  rotuloConsultor,
  rotuloPeriodo,
  rotuloValor,
  SEM_DONO,
  temFiltroConsultor,
  type ContextoChips,
  type FonteRef,
} from "@/lib/leads/filtros-lista";
import { listLeadsQuerySchema } from "@/lib/validators/lead";

const p = (qs: string) => new URLSearchParams(qs);
/** O Intl separa "R$" e "mil" com espaço sem quebra; compara com espaço comum. */
const n = (s: string | null) => (s ?? "").replace(/\u00a0/g, " ");

const NOMES: Record<string, string> = {
  novo: "Novo",
  conversa_inicial: "Conversa inicial",
  em_negociacao: "Em negociação",
  fechado: "Fechado",
  perdido: "Perdido",
  desqualificado: "Desqualificado",
};
const rotuloStatus = (k: string) => NOMES[k] ?? k;

const FONTES: FonteRef[] = [
  { source: "google_ads", channel: "Paid Search", displayName: "Google Ads" },
  { source: "meta_ads", channel: "Paid Social", displayName: "Meta Ads" },
  { source: "instagram", channel: "Organic Social", displayName: "Instagram" },
];

const ctx: ContextoChips = {
  consultores: [
    { id: "c-1", nome: "Rodrigo Audi" },
    { id: "c-2", nome: "Gabriel Meirelles" },
  ],
  fontes: FONTES,
  meuId: "c-2",
  rotuloStatus,
  rotuloProduto: (v) => (v === "CONDOMINIO" ? "Condomínio" : v),
};

describe("filtros fixos por perfil (C11)", () => {
  it("admin e gerente: Status, Consultor, Produto", () => {
    expect(filtrosFixosDoPerfil("admin")).toEqual(["status", "consultor", "produto"]);
    expect(filtrosFixosDoPerfil("gerente")).toEqual(["status", "consultor", "produto"]);
  });
  it("consultor não tem filtro de consultor", () => {
    expect(filtrosFixosDoPerfil("consultor")).toEqual(["status", "produto"]);
    expect(temFiltroConsultor("consultor")).toBe(false);
    expect(temFiltroConsultor("admin")).toBe(true);
  });
  it("marketing: Status, Canal, Produto; o consultor vai para o ＋ Filtro", () => {
    expect(filtrosFixosDoPerfil("marketing")).toEqual(["status", "canal", "produto"]);
    expect(filtrosExtrasDoPerfil("marketing")).toContain("consultor");
    expect(filtrosExtrasDoPerfil("marketing")).not.toContain("canal");
  });
  it("os demais perfis têm Canal dentro do ＋ Filtro e nunca o consultor", () => {
    for (const perfil of ["admin", "gerente", "consultor"] as const) {
      expect(filtrosExtrasDoPerfil(perfil)).toContain("canal");
      expect(filtrosExtrasDoPerfil(perfil)).not.toContain("consultor");
    }
  });
  it("atendimento por IA: todos menos o marketing", () => {
    for (const perfil of ["admin", "gerente", "consultor"] as const) {
      expect(filtrosExtrasDoPerfil(perfil)).toContain("atendimento");
    }
    expect(filtrosExtrasDoPerfil("marketing")).not.toContain("atendimento");
  });
});

describe("aplicarMudancas", () => {
  it("define, troca e remove chaves e volta para a primeira página", () => {
    const r = aplicarMudancas(p("page=3&produto=CGI&estado=SC"), {
      produto: "CONDOMINIO",
      estado: null,
      q: "ana",
    });
    expect(r.get("produto")).toBe("CONDOMINIO");
    expect(r.has("estado")).toBe(false);
    expect(r.get("q")).toBe("ana");
    expect(r.has("page")).toBe(false);
  });
  it("aplica várias mudanças de uma vez (source e origem juntos)", () => {
    const r = aplicarMudancas(p(""), { source: "google_ads", origem: "google_ads" });
    expect(r.get("source")).toBe("google_ads");
    expect(r.get("origem")).toBe("google_ads");
  });
  it("mantém a página quando a própria mudança traz page", () => {
    expect(aplicarMudancas(p("produto=CGI"), { page: "2" }).get("page")).toBe("2");
  });
  it("valor vazio remove a chave", () => {
    expect(aplicarMudancas(p("q=ana"), { q: "" }).has("q")).toBe(false);
  });
  it("não altera os parâmetros recebidos", () => {
    const base = p("produto=CGI");
    aplicarMudancas(base, { produto: null });
    expect(base.get("produto")).toBe("CGI");
  });
});

describe("limparFiltros", () => {
  it("tira filtros, busca e página, e mantém a ordenação", () => {
    const r = limparFiltros(
      p("q=ana&status=novo&incluirFechados=1&consultorId=c-1&page=2&sortBy=valor_credito&sortDir=asc&sla=atrasado"),
    );
    expect(r.toString()).toBe("sortBy=valor_credito&sortDir=asc");
  });
  it("cobre todas as chaves de filtro", () => {
    const todas = new URLSearchParams(CHAVES_FILTRO.map((c) => `${c}=1`).join("&"));
    expect(limparFiltros(todas).toString()).toBe("");
  });
});

describe("status: atalhos Ativos e Todos, e a escolha por status (decisão 29)", () => {
  it("sem parâmetros é Ativos", () => {
    expect(lerEstadoStatus(p(""))).toEqual({ modo: "ativos" });
    expect(resumoStatus({ modo: "ativos" }, rotuloStatus, true)).toBeNull();
  });
  it("os dois interruptores antigos ligados são Todos", () => {
    expect(lerEstadoStatus(p("incluirEncerrados=1&incluirFechados=1"))).toEqual({ modo: "todos" });
  });
  it("um interruptor só (link antigo) é Ativos + os encerrados dele", () => {
    const e = lerEstadoStatus(p("incluirEncerrados=1"));
    expect(e).toEqual({ modo: "incluindo", perdidos: true, fechados: false });
    expect(resumoStatus(e, rotuloStatus, false)).toBe("Ativos + Perdido, Desqualificado");
    expect(lerEstadoStatus(p("incluirFechados=1"))).toEqual({
      modo: "incluindo",
      perdidos: false,
      fechados: true,
    });
  });
  it("status escolhidos têm prioridade sobre os interruptores", () => {
    expect(lerEstadoStatus(p("status=novo,perdido&incluirFechados=1"))).toEqual({
      modo: "selecao",
      chaves: ["novo", "perdido"],
    });
  });
  it("Ativos e Todos mapeiam para status e os dois interruptores", () => {
    const ativos = aplicarMudancas(p("status=novo&incluirEncerrados=1&page=2"), MUDANCAS_STATUS_ATIVOS);
    expect(ativos.toString()).toBe("");
    const todos = aplicarMudancas(p("status=novo"), MUDANCAS_STATUS_TODOS);
    expect(todos.get("incluirEncerrados")).toBe("1");
    expect(todos.get("incluirFechados")).toBe("1");
    expect(todos.has("status")).toBe(false);
  });
  it("escolher status limpa os interruptores; sem nenhum volta para Ativos", () => {
    const r = aplicarMudancas(p("incluirFechados=1"), mudancasStatusSelecao(["novo", "fechado"]));
    expect(r.get("status")).toBe("novo,fechado");
    expect(r.has("incluirFechados")).toBe(false);
    expect(mudancasStatusSelecao([])).toEqual(MUDANCAS_STATUS_ATIVOS);
  });
  it("a URL gerada é entendida pela listagem (mesmos nomes de parâmetro)", () => {
    const todos = listLeadsQuerySchema.parse(
      Object.fromEntries(aplicarMudancas(p(""), MUDANCAS_STATUS_TODOS)),
    );
    expect(todos.incluirEncerrados).toBe(true);
    expect(todos.incluirFechados).toBe(true);
    const sel = listLeadsQuerySchema.parse(
      Object.fromEntries(aplicarMudancas(p(""), mudancasStatusSelecao(["novo", "perdido"]))),
    );
    expect(sel.status).toEqual(["novo", "perdido"]);
  });
  it("resumo curto do botão e longo da etiqueta", () => {
    const um = lerEstadoStatus(p("status=novo"));
    expect(resumoStatus(um, rotuloStatus, true)).toBe("Novo");
    const dois = lerEstadoStatus(p("status=novo,conversa_inicial"));
    expect(resumoStatus(dois, rotuloStatus, true)).toBe("2");
    expect(resumoStatus(dois, rotuloStatus, false)).toBe("Novo, Conversa inicial");
    const tres = lerEstadoStatus(p("status=novo,conversa_inicial,fechado"));
    expect(resumoStatus(tres, rotuloStatus, false)).toBe("3 selecionados");
    expect(resumoStatus({ modo: "todos" }, rotuloStatus, true)).toBe("Todos");
  });
});

describe("busca em todos os status", () => {
  it("avisa quando há texto e o status não foi escolhido", () => {
    expect(buscandoEmTodosOsStatus(p("q=ana"))).toBe(true);
    expect(buscandoEmTodosOsStatus(p("q=ana&incluirEncerrados=1"))).toBe(true);
  });
  it("não avisa sem texto, com status escolhido ou com Todos", () => {
    expect(buscandoEmTodosOsStatus(p(""))).toBe(false);
    expect(buscandoEmTodosOsStatus(p("q=%20%20"))).toBe(false);
    expect(buscandoEmTodosOsStatus(p("q=ana&status=novo"))).toBe(false);
    expect(buscandoEmTodosOsStatus(p("q=ana&incluirEncerrados=1&incluirFechados=1"))).toBe(false);
  });
});

describe("canal e fonte", () => {
  it("escolher a fonte preenche o canal e espelha origem", () => {
    expect(mudancasFonte("meta_ads", FONTES)).toEqual({
      source: "meta_ads",
      origem: "meta_ads",
      channel: "Paid Social",
    });
  });
  it("limpar a fonte limpa também origem", () => {
    expect(mudancasFonte(null, FONTES)).toEqual({ source: null, origem: null });
  });
  it("trocar o canal limpa a fonte que não pertence a ele", () => {
    expect(mudancasCanal(p("source=google_ads&origem=google_ads"), "Paid Social", FONTES)).toEqual({
      channel: "Paid Social",
      source: null,
      origem: null,
    });
  });
  it("trocar para o canal da própria fonte mantém a fonte", () => {
    expect(mudancasCanal(p("source=google_ads"), "Paid Search", FONTES)).toEqual({
      channel: "Paid Search",
    });
  });
  it("lê a fonte também pelo parâmetro antigo origem", () => {
    expect(mudancasCanal(p("origem=google_ads"), "Paid Social", FONTES).origem).toBeNull();
  });
  it("as fontes oferecidas seguem o canal", () => {
    expect(fontesDoCanal(FONTES, "Paid Social").map((f) => f.source)).toEqual(["meta_ads"]);
    expect(fontesDoCanal(FONTES, null)).toHaveLength(3);
  });
});

describe("etiquetas dos filtros ativos", () => {
  it("sem filtro não há etiqueta", () => {
    expect(montarChips(p("q=ana&sortBy=nome"), ctx)).toEqual([]);
  });

  it("monta uma etiqueta por filtro, com o que remove", () => {
    const chips = montarChips(
      p(
        "status=novo,conversa_inicial&consultorId=c-1&produto=CONDOMINIO&channel=Paid%20Search&source=google_ads&origem=google_ads&estado=SC&dispositivo=Mobile&valorMin=50000000&dataDe=2026-11-01&dataAte=2026-11-30",
      ),
      ctx,
    );
    const porChave = Object.fromEntries(chips.map((c) => [c.chave, c]));
    expect(chips.map((c) => c.chave)).toEqual([
      "status",
      "consultor",
      "produto",
      "canal",
      "fonte",
      "estado",
      "dispositivo",
      "valor",
      "periodo",
    ]);
    expect(porChave.status!.rotulo).toBe("Status: Novo, Conversa inicial");
    expect(porChave.consultor!.rotulo).toBe("Consultor: Rodrigo Audi");
    expect(porChave.produto!.rotulo).toBe("Produto: Condomínio");
    expect(porChave.canal!.rotulo).toBe("Canal: Paid Search");
    expect(porChave.fonte!.rotulo).toBe("Fonte: Google Ads");
    expect(porChave.fonte!.remover).toEqual({ source: null, origem: null });
    expect(porChave.estado!.rotulo).toBe("UF: SC");
    expect(n(porChave.valor!.rotulo)).toBe("Valor: R$ 500 mil+");
    expect(porChave.periodo!.rotulo).toBe("Criado: 01/11/2026 a 30/11/2026");
    expect(porChave.periodo!.remover).toEqual({ dataDe: null, dataAte: null });
  });

  it("remover a etiqueta tira só aquele filtro", () => {
    const params = p("status=novo&produto=CGI&valorMin=1&valorMax=2");
    const chips = montarChips(params, ctx);
    const valor = chips.find((c) => c.chave === "valor")!;
    expect(aplicarMudancas(params, valor.remover).toString()).toBe("status=novo&produto=CGI");
    const status = chips.find((c) => c.chave === "status")!;
    expect(aplicarMudancas(params, status.remover).has("status")).toBe(false);
  });

  it('o consultor aparece como "Meus leads" e "Sem dono"', () => {
    expect(rotuloConsultor("c-2", ctx.consultores, "c-2")).toBe("Meus leads");
    expect(rotuloConsultor(SEM_DONO, ctx.consultores, "c-2")).toBe("Sem dono");
    expect(rotuloConsultor("c-1", ctx.consultores, "c-2")).toBe("Rodrigo Audi");
    expect(rotuloConsultor("fora-da-lista", ctx.consultores, "c-2")).toBe("Consultor");
    expect(montarChips(p(`consultorId=${SEM_DONO}`), ctx)[0]!.rotulo).toBe("Consultor: Sem dono");
  });

  it("Ativos (padrão) não vira etiqueta; Todos vira", () => {
    expect(montarChips(p(""), ctx)).toEqual([]);
    expect(montarChips(p("incluirEncerrados=1&incluirFechados=1"), ctx)[0]!.rotulo).toBe(
      "Status: Todos",
    );
  });

  it("valor e período em todas as combinações", () => {
    expect(n(rotuloValor(50000000, null))).toBe("R$ 500 mil+");
    expect(n(rotuloValor(null, 100000000))).toBe("até R$ 1 mi");
    expect(n(rotuloValor(50000000, 100000000))).toBe("R$ 500 mil – R$ 1 mi");
    expect(rotuloValor(null, null)).toBeNull();
    expect(rotuloPeriodo("2026-11-01", null)).toBe("desde 01/11/2026");
    expect(rotuloPeriodo(null, "2026-11-30")).toBe("até 30/11/2026");
    expect(rotuloPeriodo(null, null)).toBeNull();
    expect(dataCurta("2026-01-05")).toBe("05/01/2026");
  });

  it("valor inválido na URL não vira etiqueta", () => {
    expect(montarChips(p("valorMin=abc"), ctx)).toEqual([]);
  });
});

describe("ordenação por cabeçalho", () => {
  it("lê a ordenação da URL e cai no padrão quando falta ou é inválida", () => {
    expect(lerOrdenacao(p(""))).toEqual({ sortBy: "criado_em", sortDir: "desc" });
    expect(lerOrdenacao(p("sortBy=valor_credito&sortDir=asc"))).toEqual({
      sortBy: "valor_credito",
      sortDir: "asc",
    });
    expect(lerOrdenacao(p("sortBy=xyz&sortDir=lado"))).toEqual({
      sortBy: "criado_em",
      sortDir: "desc",
    });
    expect(lerOrdenacao(p(""), ORDENACAO_KANBAN)).toEqual({
      sortBy: "ultimo_contato",
      sortDir: "asc",
    });
  });

  it("clicar na coluna ordenada inverte a direção", () => {
    expect(proximaOrdenacao({ sortBy: "criado_em", sortDir: "desc" }, "criado_em")).toEqual({
      sortBy: "criado_em",
      sortDir: "asc",
    });
    expect(proximaOrdenacao({ sortBy: "criado_em", sortDir: "asc" }, "criado_em")).toEqual({
      sortBy: "criado_em",
      sortDir: "desc",
    });
  });

  it("clicar em outra coluna usa a direção padrão dela", () => {
    const atual = { sortBy: "criado_em", sortDir: "asc" } as const;
    expect(proximaOrdenacao(atual, "valor_credito")).toEqual({ sortBy: "valor_credito", sortDir: "desc" });
    expect(proximaOrdenacao(atual, "status")).toEqual({ sortBy: "status", sortDir: "asc" });
    expect(proximaOrdenacao(atual, "origem")).toEqual({ sortBy: "origem", sortDir: "asc" });
    expect(proximaOrdenacao(atual, "ultimo_contato")).toEqual({ sortBy: "ultimo_contato", sortDir: "desc" });
  });
});

describe("faixa da página", () => {
  it('mostra "1–50 de N"', () => {
    expect(faixaDaPagina(1, 50, 124)).toBe("1–50 de 124");
    expect(faixaDaPagina(3, 50, 124)).toBe("101–124 de 124");
    expect(faixaDaPagina(1, 50, 7)).toBe("1–7 de 7");
    expect(faixaDaPagina(1, 50, 0)).toBe("0 leads");
  });
});

describe("filtro Atendimento por IA", () => {
  const ctx: ContextoChips = { consultores: [], fontes: [], rotuloStatus: (c) => c, rotuloProduto: (v) => v };
  it("a listagem entende os dois valores e ignora o desconhecido", () => {
    expect(listLeadsQuerySchema.parse({ atendimento: "ia" }).atendimento).toBe("ia");
    expect(listLeadsQuerySchema.parse({ atendimento: "ia-agora" }).atendimento).toBe("ia-agora");
    expect(listLeadsQuerySchema.parse({ atendimento: "xpto" }).atendimento).toBeUndefined();
  });
  it("vira etiqueta removível, e o valor desconhecido não", () => {
    const [chip] = montarChips(new URLSearchParams("atendimento=ia"), ctx);
    expect(chip).toEqual({ chave: "atendimento", rotulo: "Escolheram a Heloísa", remover: { atendimento: null } });
    expect(montarChips(new URLSearchParams("atendimento=ia-agora"), ctx)[0]?.rotulo).toBe("Com a Heloísa agora");
    expect(montarChips(new URLSearchParams("atendimento=xpto"), ctx)).toEqual([]);
    expect(montarChips(new URLSearchParams("atendimento=ia"), { ...ctx, semAtendimento: true })).toEqual([]);
  });
});
