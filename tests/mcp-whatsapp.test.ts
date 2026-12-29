import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AppUser } from "@/lib/auth/get-app-user";

// Conversas do número do consultor no conector do Claude: quem vê o quê, a
// ordem entre os dois números e a paginação. O banco é uma fila de respostas, e
// os filtros são conferidos pelo SQL que o Drizzle monta.

const NUM_RODRIGO = "111111111111111";
const NUM_GABRIEL = "222222222222222";
const RODRIGO = "00000000-0000-4000-8000-000000000001";
const GABRIEL = "00000000-0000-4000-8000-000000000002";
const LEAD = "00000000-0000-4000-8000-0000000000b1";
const LEAD_2 = "00000000-0000-4000-8000-0000000000b2";

const banco = vi.hoisted(() => ({ tabelas: {} as Record<string, unknown[]>, filtros: [] as [string, unknown][] }));
const esperando = vi.hoisted(() => ({ mapa: new Map<string, Date>() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", async () => {
  const { getTableName, is, Table } = await import("drizzle-orm");
  const consulta = () => {
    let tabela = "";
    let limite = Infinity;
    const q: Record<string, unknown> = {
      from: (t: unknown) => ((tabela = is(t, Table) ? getTableName(t) : ""), q),
      leftJoin: () => q,
      orderBy: () => q,
      where: (w: unknown) => (banco.filtros.push([tabela, w]), q),
      limit: (n: number) => ((limite = n), q),
      getSQL: () => ({ queryChunks: [] }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve((banco.tabelas[tabela] ?? []).slice(0, limite)).then(ok),
    };
    return q;
  };
  return { db: { select: consulta, selectDistinct: consulta, selectDistinctOn: consulta } };
});
vi.mock("@/lib/status/queries", () => ({
  listAllStatuses: async () => [
    { key: "conversa_inicial", label: "Conversa inicial" },
    { key: "perdido", label: "Perdido" },
  ],
}));
vi.mock("@/lib/whatsapp/inbox/consultas", () => ({ clientesSemResposta: async () => esperando.mapa }));

const { conversasDoWhatsapp, historicoDoLead } = await import("@/lib/mcp/consultas");

const usuario = (id: string, nome: string, perfil: AppUser["perfil"] = "consultor"): AppUser => ({
  id,
  nome,
  perfil,
  email: `${nome.split(" ")[0]!.toLowerCase()}@credios.com.br`,
  ativo: true,
  whatsapp: null,
  moduloParceiros: false,
  authUser: { id, email: null, user_metadata: {} } as unknown as AppUser["authUser"],
});
const rodrigo = usuario(RODRIGO, "Rodrigo Audi");

const em = (hora: string) => new Date(`2026-12-28T${hora}:00.000Z`);
const msg = (hora: string, direcao: "recebida" | "enviada", conteudo: string | null, extra = {}) => ({
  chave: "99998888",
  direcao,
  conteudo,
  midia: null,
  ecoada: direcao === "enviada",
  entrega: null,
  criadoEm: em(hora),
  autorNome: null,
  ...extra,
});
const daHeloisa = (hora: string, tipo: "whatsapp_recebido" | "whatsapp_enviado", conteudo: string) => ({
  tipo,
  conteudo,
  metadata: { canal: "whatsapp_ia" },
  criadoEm: em(hora),
  autorNome: null,
});
/** Valores usados nos filtros de uma tabela. */
const parametros = (tabela: string) =>
  banco.filtros
    .filter(([t, w]) => t === tabela && w)
    .flatMap(([, w]) => new PgDialect().sqlToQuery(w as SQL).params);

beforeEach(() => {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "999999999999999");
  vi.stubEnv("WHATSAPP_NUMEROS_MONITORADOS", `${NUM_RODRIGO}:Rodrigo,${NUM_GABRIEL}:Gabriel:gabriel@credios.com.br`);
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://crm.credios.com.br");
  banco.filtros = [];
  esperando.mapa = new Map();
  banco.tabelas = {
    users: [
      { id: RODRIGO, nome: "Rodrigo Audi", email: "rodrigo@credios.com.br", ativo: true },
      { id: GABRIEL, nome: "Gabriel Meirelles", email: "gabriel@credios.com.br", ativo: true },
    ],
    leads: [{ id: LEAD, nome: "Ana", whatsapp: "+5547999998888" }],
    interacoes: [],
    whatsapp_avulsas: [],
  };
});

const conversa = (limite = 40, user = rodrigo) =>
  historicoDoLead(user, { lead_id: LEAD, parte: "conversa", limite });

describe("historico_do_lead: conversa dos dois números", () => {
  it("junta em ordem e diz por qual número", async () => {
    banco.tabelas.interacoes = [
      daHeloisa("12:30", "whatsapp_enviado", "O consultor vai te chamar"),
      daHeloisa("12:00", "whatsapp_recebido", "Quero simular"),
    ];
    banco.tabelas.whatsapp_avulsas = [
      msg("14:00", "recebida", null, { midia: { mime: "application/pdf", nome: "iptu.pdf" } }),
      msg("13:00", "enviada", "Oi Ana, aqui é o Rodrigo"),
    ];
    const r = await conversa();
    expect(r.itens.map((i) => [i.numero, i.quem, i.texto])).toEqual([
      ["Consultor", "Cliente", "[PDF: iptu.pdf]"],
      ["Consultor", "Rodrigo Audi", "Oi Ana, aqui é o Rodrigo"],
      ["Credios", "Heloísa", "O consultor vai te chamar"],
      ["Credios", "Cliente", "Quero simular"],
    ]);
    expect(r).not.toHaveProperty("continua_em");
  });

  it("lê só o número do dono do token e só o telefone do lead", async () => {
    await conversa();
    expect(parametros("whatsapp_avulsas")).toEqual([NUM_RODRIGO, "99998888"]);
    // O lead tem que ser dele.
    expect(parametros("leads")).toEqual([LEAD, RODRIGO]);
  });

  it("lead de outra pessoa: nem chega às mensagens", async () => {
    banco.tabelas.leads = [];
    await expect(conversa()).rejects.toThrow("Lead não encontrado entre os seus leads.");
    expect(parametros("whatsapp_avulsas")).toEqual([]);
  });

  it("consultor sem número ligado vê só a conversa da Heloísa", async () => {
    banco.tabelas.interacoes = [daHeloisa("12:00", "whatsapp_recebido", "Oi")];
    banco.tabelas.whatsapp_avulsas = [msg("13:00", "enviada", "de outra pessoa")];
    const r = await conversa(40, usuario("00000000-0000-4000-8000-000000000003", "Bruno Lima"));
    expect(r.itens.map((i) => i.texto)).toEqual(["Oi"]);
    expect(parametros("whatsapp_avulsas")).toEqual([]);
  });

  it("a parte 'atividade' não traz as mensagens", async () => {
    banco.tabelas.whatsapp_avulsas = [msg("13:00", "enviada", "x")];
    const r = await historicoDoLead(rodrigo, { lead_id: LEAD, parte: "atividade", limite: 40 });
    expect(r.itens).toEqual([]);
    expect(parametros("whatsapp_avulsas")).toEqual([]);
  });

  it("pagina pelas duas fontes sem pular mensagem", async () => {
    banco.tabelas.interacoes = [daHeloisa("12:30", "whatsapp_enviado", "h2"), daHeloisa("11:00", "whatsapp_recebido", "h1")];
    banco.tabelas.whatsapp_avulsas = [msg("13:00", "recebida", "c2"), msg("12:00", "enviada", "c1")];
    const r = await conversa(2);
    expect(r.itens.map((i) => i.texto)).toEqual(["c2", "h2"]);
    expect(r.continua_em).toBe(em("12:30").toISOString());
  });

  it("CPF e score digitados na conversa não saem; falha de envio é avisada", async () => {
    banco.tabelas.whatsapp_avulsas = [
      msg("13:00", "enviada", "seu score 712 passou", { entrega: "failed" }),
      msg("12:00", "recebida", "meu cpf é 529.982.247-25"),
    ];
    const r = await conversa();
    expect(JSON.stringify(r)).not.toMatch(/712|529\.982/);
    expect(r.itens.map((i) => "nao_entregue" in i)).toEqual([true, false]);
  });
});

describe("conversas_do_whatsapp", () => {
  const lead = (id: string, chave: string, nome: string, status = "conversa_inicial") => ({
    id,
    nome,
    status,
    consultorId: RODRIGO,
    chave,
  });

  it("última mensagem de cada cliente, da mais recente para a mais antiga", async () => {
    banco.tabelas.leads = [lead(LEAD, "99998888", "Ana"), lead(LEAD_2, "77776666", "Beto")];
    banco.tabelas.whatsapp_avulsas = [
      msg("15:00", "enviada", "Combinado", { chave: "77776666" }),
      msg("13:00", "recebida", "Tem novidade?"),
      // Telefone que não é de lead dele.
      msg("16:00", "recebida", "conversa que não é de cliente", { chave: "11112222" }),
    ];
    esperando.mapa = new Map([[LEAD, em("13:00")]]);
    const r = await conversasDoWhatsapp(rodrigo, {});
    expect(r.total).toBe(2);
    expect(r.conversas.map((c) => [c.nome, c.ultima_mensagem_de, c.ultima_mensagem, !!c.sem_resposta_desde])).toEqual([
      ["Beto", "Rodrigo Audi", "Combinado", false],
      ["Ana", "Cliente", "Tem novidade?", true],
    ]);
    expect(JSON.stringify(r)).not.toMatch(/não é de cliente|11112222|99998888/);
    expect(parametros("whatsapp_avulsas")).toEqual([NUM_RODRIGO, NUM_RODRIGO]);
    expect(parametros("leads")).toEqual(expect.arrayContaining([RODRIGO]));
  });

  it("só sem resposta inclui quem escreveu para o número da Credios", async () => {
    banco.tabelas.leads = [lead(LEAD, "99998888", "Ana"), lead(LEAD_2, "77776666", "Beto")];
    banco.tabelas.whatsapp_avulsas = [msg("13:00", "enviada", "Oi")];
    esperando.mapa = new Map([[LEAD_2, em("14:00")]]);
    const r = await conversasDoWhatsapp(rodrigo, { so_sem_resposta: true });
    expect(r.conversas).toHaveLength(1);
    expect(r.conversas[0]).toMatchObject({ nome: "Beto", observacao: "Escreveu para o número da Credios" });
    expect(r.conversas[0]).not.toHaveProperty("ultima_mensagem");
  });

  it("telefone em dois cadastros: uma linha, no lead em andamento", async () => {
    banco.tabelas.leads = [lead(LEAD_2, "99998888", "Ana (antigo)", "perdido"), lead(LEAD, "99998888", "Ana")];
    banco.tabelas.whatsapp_avulsas = [msg("13:00", "recebida", "Oi")];
    const r = await conversasDoWhatsapp(rodrigo, {});
    expect(r.conversas.map((c) => c.lead_id)).toEqual([LEAD]);
  });

  it("sem número ligado: explica, e não lê mensagem nenhuma", async () => {
    await expect(
      conversasDoWhatsapp(usuario("00000000-0000-4000-8000-000000000003", "Bruno Lima"), {}),
    ).rejects.toThrow(/não está ligado ao CRM/);
    expect(parametros("whatsapp_avulsas")).toEqual([]);
  });
});
