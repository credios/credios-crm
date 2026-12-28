import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// Cadastro de parceiro contra um Postgres descartável com as migrations. Só roda
// quando alguém aponta para um banco LOCAL:
//   CADASTRO_TESTE_DB=postgres://postgres@127.0.0.1:54332/postgres npx vitest run tests/cadastro-parceiro-banco.test.ts
//
// Em teste o app usa UMA conexão: as transações passam uma de cada vez. Por isso
// a trava é conferida à parte, em pg_locks, e não só pelo resultado dos envios
// simultâneos (que daria certo mesmo sem ela).
const BANCO = vi.hoisted(() => {
  const url = process.env.CADASTRO_TESTE_DB ?? "";
  const local = /^postgres(ql)?:\/\/[^@/]*@127\.0\.0\.1:\d+\//.test(url) ? url : null;
  if (local) {
    process.env.DATABASE_URL = local;
    delete process.env.DATABASE_POOLER_URL;
  }
  // Nenhum e-mail de verdade, em nenhuma hipótese.
  delete process.env.RESEND_API_KEY;
  process.env.PORTAL_PARCEIRO_URL = "https://portal.test/portal-parceiro";
  return local;
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const depois = vi.hoisted(() => ({ tarefas: [] as Promise<unknown>[] }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (t: () => unknown) => {
    depois.tarefas.push(Promise.resolve().then(t));
  },
}));

const emissao = vi.hoisted(() => ({ emitirContratoAutomatico: vi.fn() }));
vi.mock("@/lib/parceiros/emissao", () => emissao);

const equipe = vi.hoisted(() => ({
  sendCadastroParceiroEquipeEmail: vi.fn(async () => {}),
  sendCadastroEmConferenciaEmail: vi.fn(async () => {}),
  sendParceirosNaCarteiraEmail: vi.fn(async () => {}),
  sendParceiroCandidatoEmail: vi.fn(async () => {}),
  sendParceiroAutoReplyEmail: vi.fn(async () => {}),
}));
vi.mock("@/lib/parceiros/email", () => equipe);

const portal = vi.hoisted(() => ({
  sendConviteParceiroEmail: vi.fn(async () => ({ ok: true })),
  sendResetSenhaParceiroEmail: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/portal-parceiro/email", async (original) => ({
  ...(await original<typeof import("@/lib/portal-parceiro/email")>()),
  ...portal,
}));

const sessao = vi.hoisted(() => ({ getAppUser: vi.fn() }));
vi.mock("@/lib/auth/get-app-user", () => sessao);
vi.mock("@/lib/audit", () => ({ logAction: vi.fn(), extractRequestMeta: vi.fn(() => ({})) }));

import { NextRequest } from "next/server";

import {
  parceiroConversas,
  parceiroInteracoes,
  parceiros,
  parceirosConfig,
  parceiroTentativas,
  parceiroUsuarios,
} from "../db/schema";
import { POST as manualPOST } from "@/app/api/parceiros/route";
import { POST as cadastroPOST } from "@/app/api/portal-parceiro/cadastro/route";
import { POST as webhookPOST } from "@/app/api/webhooks/parceiro/route";
import { db } from "@/lib/db";
import {
  cadastrarParceiro,
  concluirAutocadastro,
  registrarTentativa,
  travarCadastro,
} from "@/lib/parceiros/cadastro";
import { criarLinkCadastro, lerLinkCadastro } from "@/lib/parceiros/link-cadastro";
import { conferirCadastro, type DadosCadastro } from "@/lib/validators/cadastro-parceiro";

const MARIA = {
  produtos: ["CGI"],
  documento: "529.982.247-25",
  nome: "Maria da Silva",
  email: "maria@exemplo.com.br",
  whatsapp: "(47) 99999-0000",
};
const dados = (extra: object = {}) => conferirCadastro({ ...MARIA, ...extra }).dados as DadosCadastro;
const todos = () => db.select().from(parceiros);
const eventos = async (kind: string) =>
  (await db.select().from(parceiroInteracoes)).filter((e) => (e.metadata as { kind?: string })?.kind === kind);
const terminar = async () => {
  while (depois.tarefas.length) await depois.tarefas.shift();
};
const novoParceiro = async (v: Partial<typeof parceiros.$inferInsert> = {}) => {
  const [p] = await db
    .insert(parceiros)
    .values({ nome: "Maria", whatsapp: "+5547999990000", origem: "site", ...v })
    .returning();
  return p!;
};
const abrirCadastro = (cadastroPublico: boolean) =>
  db
    .insert(parceirosConfig)
    .values({ id: 1, cadastroPublico })
    .onConflictDoUpdate({ target: parceirosConfig.id, set: { cadastroPublico } });

let ip = 0;
async function enviar(corpo: object, headers: Record<string, string> = {}) {
  const res = await cadastroPOST(
    new NextRequest("https://portal.test/api/portal-parceiro/cadastro", {
      method: "POST",
      headers: {
        host: "portal.test",
        origin: "https://portal.test",
        "content-type": "application/json",
        "x-real-ip": `10.0.0.${++ip}`,
        ...headers,
      },
      body: JSON.stringify(corpo),
    }),
  );
  const texto = await res.text();
  await terminar();
  return { status: res.status, texto, headers: [...res.headers.keys()].sort() };
}
/** Ordem dos comandos dentro das transações, para conferir que a trava vem antes da busca. */
async function ordemDosComandos(acao: () => Promise<unknown>): Promise<string> {
  const original = db.transaction.bind(db);
  const ordem: string[] = [];
  const espiao = vi.spyOn(db, "transaction").mockImplementation(((corpo: (tx: object) => Promise<unknown>) =>
    original((tx) =>
      corpo(
        new Proxy(tx, {
          get(alvo, p) {
            const v = Reflect.get(alvo, p) as unknown;
            if (typeof v !== "function") return v;
            return (...args: unknown[]) => {
              ordem.push(String(p));
              return (v as (...a: unknown[]) => unknown).apply(alvo, args);
            };
          },
        }),
      ),
    )) as unknown as typeof db.transaction);
  try {
    await acao();
  } finally {
    espiao.mockRestore();
  }
  return ordem.join(" ");
}
const novaConversa = async (extra: Partial<typeof parceiroConversas.$inferInsert> = {}) => {
  const [c] = await db
    .insert(parceiroConversas)
    .values({ fone: "4799990000", telefone: "554799990000", chave: "99990000", lembretes: 2, ...extra })
    .returning();
  return c!;
};
const aConversa = async () => (await db.select().from(parceiroConversas))[0]!;

describe.skipIf(!BANCO)("cadastro de parceiro no banco", () => {
  beforeEach(async () => {
    await terminar();
    await db.execute(sql`set client_min_messages = warning`);
    await db.execute(
      sql`truncate parceiros, parceiro_conversas, parceiro_tentativas, webhook_idempotency restart identity cascade`,
    );
    await abrirCadastro(true);
    vi.clearAllMocks();
    emissao.emitirContratoAutomatico.mockResolvedValue({ ok: true, contratoId: "c", avisado: "convite" });
  });
  afterAll(async () => {
    await terminar();
    await db.$client.end();
  });

  // ── cadastrarParceiro ──

  it("cria uma vez só, com a trava antes da busca, em dois envios simultâneos", async () => {
    const [a, b] = await Promise.all([
      cadastrarParceiro(dados(), { origem: "portal" }),
      cadastrarParceiro(dados(), { origem: "portal" }),
    ]);
    expect([a.tipo, b.tipo].sort()).toEqual(["completado", "criado"]);
    expect(a.parceiroId).toBe(b.parceiroId);
    const lista = await todos();
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      status: "novo",
      origem: "portal",
      cpfCnpj: "52998224725",
      whatsapp: "+5547999990000",
      produtosHabilitados: ["CGI"],
      consultorId: null,
      portalAcesso: "sem_acesso",
    });
  });

  it("segura documento, e-mail e telefone até o fim da transação, sempre na mesma ordem", async () => {
    const travas = (c: Parameters<typeof travarCadastro>[1]) =>
      db.transaction(async (tx) => {
        await travarCadastro(tx, c);
        const r = await tx.execute(
          sql`select classid::text || ':' || objid::text as id from pg_locks where locktype = 'advisory' and granted`,
        );
        return (r as unknown as { id: string }[]).map((x) => x.id).sort();
      });
    const a = await travas({ documento: "529.982.247-25", email: "Maria@Exemplo.com.br", whatsapp: "47999990000" });
    const b = await travas({ whatsapp: "+55 47 9999-0000", email: "maria@exemplo.com.br", documento: "52998224725" });
    expect(a).toHaveLength(3);
    expect(b).toEqual(a);
    expect(await travas({ email: "maria@exemplo.com.br" })).toHaveLength(1);
  });

  it("completa o candidato do site sem trocar nada do que já estava lá", async () => {
    const p = await novoParceiro({
      email: "maria@exemplo.com.br",
      segmento: "corretor",
      cidade: "Blumenau",
      mensagem: "Quero ser parceiro",
    });
    const r = await cadastrarParceiro(dados({ segmento: "imobiliaria", cidade: "Itajaí", estado: "SC" }), {
      origem: "heloisa",
    });
    expect(r).toEqual({ tipo: "completado", parceiroId: p.id });
    expect((await todos())[0]).toMatchObject({
      nome: "Maria da Silva",
      email: "maria@exemplo.com.br",
      cpfCnpj: "52998224725",
      segmento: "corretor",
      cidade: "Blumenau",
      estado: null,
      origem: "site",
      mensagem: "Quero ser parceiro",
    });
    expect((await eventos("autocadastro_completado"))[0]?.conteudo).toContain("Preencheu: CPF");
    expect(equipe.sendCadastroParceiroEquipeEmail).toHaveBeenCalledTimes(1);
  });

  it("acha pelo documento com pontuação, pelo e-mail e pelo telefone sem o nono dígito", async () => {
    // Achar é uma coisa; completar sozinho, só quando o e-mail é o mesmo.
    for (const [v, tipo] of [
      [{ email: "MARIA@exemplo.com.br", whatsapp: null }, "completado"],
      [{ cpfCnpj: "529.982.247-25", whatsapp: null }, "conflito"],
      [{ whatsapp: "+554799990000" }, "conflito"],
      [{ whatsapp: "47999990000" }, "conflito"],
    ] as const) {
      await db.delete(parceiros);
      const p = await novoParceiro(v);
      expect(await cadastrarParceiro(dados(), { origem: "portal" })).toEqual({ tipo, parceiroId: p.id });
      if (tipo === "conflito") expect((await todos())[0]).toEqual(p);
    }
    // Mesmo final em outro DDD é outra pessoa.
    await db.delete(parceiros);
    await novoParceiro({ whatsapp: "+5548999990000" });
    expect((await cadastrarParceiro(dados(), { origem: "portal" })).tipo).toBe("criado");
  });

  it("quem já tem acesso volta como existente e nada muda", async () => {
    const p = await novoParceiro({
      email: "maria@exemplo.com.br",
      cpfCnpj: "52998224725",
      status: "ativo",
      portalAcesso: "ativo",
      produtosHabilitados: ["CONDOMINIO"],
    });
    const r = await cadastrarParceiro(dados({ cidade: "Itajaí" }), { origem: "portal" });
    expect(r).toEqual({ tipo: "existente", parceiroId: p.id, situacao: "ativo" });
    expect((await todos())[0]).toEqual(p);
    expect(await db.select().from(parceiroInteracoes)).toHaveLength(0);
    for (const [v, situacao] of [
      [{ portalAcesso: "convidado", status: "convidado_portal" }, "convidado"],
      [{ portalAcesso: "suspenso" }, "suspenso"],
      [{ portalAcesso: "ativo", status: "encerrado" }, "encerrado"],
    ] as const) {
      await db.update(parceiros).set(v);
      expect(await cadastrarParceiro(dados(), { origem: "portal" })).toMatchObject({ tipo: "existente", situacao });
    }
  });

  it("dado diferente vira conflito: histórico e um aviso só, nada sobrescrito", async () => {
    const p = await novoParceiro({ email: "maria@exemplo.com.br", cpfCnpj: "11144477735" });
    for (let i = 0; i < 2; i++) {
      expect(await cadastrarParceiro(dados(), { origem: "portal" })).toEqual({ tipo: "conflito", parceiroId: p.id });
    }
    expect((await todos())[0]).toEqual(p);
    const [e, ...resto] = await eventos("autocadastro_conflito");
    expect(resto).toHaveLength(0);
    expect(e!.conteudo).toContain("documento diferente");
    // O documento digitado pode ser de outra pessoa: só o final fica no histórico.
    expect(e!.conteudo).toContain("CPF com final 4725");
    expect(JSON.stringify(e)).not.toMatch(/52998224725|529\.982/);
    expect(equipe.sendCadastroParceiroEquipeEmail).toHaveBeenCalledTimes(1);
  });

  it("vários candidatos: completa o mais recente e cita os outros", async () => {
    await novoParceiro({ nome: "Maria", createdAt: new Date("2026-10-01") });
    const recente = await novoParceiro({
      nome: "Maria Silva",
      email: "maria@exemplo.com.br",
      createdAt: new Date("2026-12-01"),
    });
    expect(await cadastrarParceiro(dados(), { origem: "heloisa" })).toEqual({
      tipo: "completado",
      parceiroId: recente.id,
    });
    expect((await todos()).filter((p) => p.cpfCnpj)).toHaveLength(1);
    expect((await eventos("autocadastro_completado"))[0]!.conteudo).toContain("outros cadastros com o mesmo contato: Maria.");
  });

  // ── concluirAutocadastro e limite ──

  it("conclui uma vez por vez e avisa a equipe quando o contrato não sai", async () => {
    const p = await novoParceiro();
    emissao.emitirContratoAutomatico.mockResolvedValue({ ok: false, erro: "Falta preencher: CPF." });
    for (let i = 0; i < 2; i++) {
      expect(await concluirAutocadastro(p.id, "autocadastro")).toEqual({ ok: false, erro: "Falta preencher: CPF." });
    }
    expect(await eventos("autocadastro_sem_contrato")).toHaveLength(1);
    expect(equipe.sendCadastroParceiroEquipeEmail).toHaveBeenCalledTimes(1);

    emissao.emitirContratoAutomatico.mockClear();
    emissao.emitirContratoAutomatico.mockResolvedValue({ ok: true, contratoId: "c", avisado: "convite" });
    await Promise.all([concluirAutocadastro(p.id, "heloisa"), concluirAutocadastro(p.id, "heloisa")]);
    expect(emissao.emitirContratoAutomatico).toHaveBeenCalledTimes(1);
    expect(emissao.emitirContratoAutomatico).toHaveBeenCalledWith(p.id, "heloisa");
  });

  it("limite: conta por chave, guarda só o hash e apaga o que passou de 2 dias", async () => {
    await db.insert(parceiroTentativas).values({ chaveHash: "velha", criadoEm: new Date(Date.now() - 3 * 86_400_000) });
    const t = [{ chave: "email:maria@exemplo.com.br", limites: [{ max: 2, minutos: 60 }] }];
    expect([await registrarTentativa(t), await registrarTentativa(t), await registrarTentativa(t)]).toEqual([
      true,
      true,
      false,
    ]);
    const linhas = await db.select().from(parceiroTentativas);
    expect(linhas).toHaveLength(2);
    expect(linhas.every((l) => /^[0-9a-f]{64}$/.test(l.chaveHash))).toBe(true);
    // Passada a hora, volta a valer.
    await db.update(parceiroTentativas).set({ criadoEm: new Date(Date.now() - 61 * 60_000) });
    expect(await registrarTentativa(t)).toBe(true);
  });

  // ── Página e rota ──

  it("resposta idêntica para novo, completado, existente e conflito", async () => {
    const envio = { ...MARIA, aceite: true };
    const novo = await enviar(envio);
    expect(emissao.emitirContratoAutomatico).toHaveBeenLastCalledWith((await todos())[0]!.id, "autocadastro");

    await db.delete(parceiros);
    await db.delete(parceiroTentativas);
    await novoParceiro({ email: "maria@exemplo.com.br" });
    const completado = await enviar(envio);
    // Do aceite ficam o texto aceito, a hora e a origem.
    expect((await eventos("autocadastro_completado"))[0]!.metadata).toMatchObject({
      aceite: { versao: "cadastro-2026-12-28", canal: "portal", em: expect.any(String) },
    });

    await db.update(parceiros).set({ portalAcesso: "convidado" });
    const existente = await enviar(envio);
    expect(portal.sendConviteParceiroEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: "maria@exemplo.com.br" }),
    );

    await db.delete(parceiroTentativas);
    await db.update(parceiros).set({ email: "dono@exemplo.com.br" });
    await db.update(parceiroUsuarios).set({ email: "dono@exemplo.com.br" });
    portal.sendConviteParceiroEmail.mockClear();
    const conflito = await enviar(envio);
    // Nenhum acesso sai para o endereço digitado, só o aviso de conferência.
    expect(portal.sendConviteParceiroEmail).not.toHaveBeenCalled();
    expect(portal.sendResetSenhaParceiroEmail).not.toHaveBeenCalled();
    expect(equipe.sendCadastroEmConferenciaEmail).toHaveBeenCalledWith({
      nome: "Maria da Silva",
      email: "maria@exemplo.com.br",
    });

    expect(novo).toEqual({ status: 200, texto: '{"ok":true}', headers: ["content-type"] });
    expect([completado, existente, conflito]).toEqual([novo, novo, novo]);
  });

  it("quem já tem senha recebe a redefinição no e-mail do cadastro", async () => {
    const p = await novoParceiro({ cpfCnpj: "52998224725", email: "maria@exemplo.com.br", portalAcesso: "ativo" });
    await db
      .insert(parceiroUsuarios)
      .values({ parceiroId: p.id, nome: "Maria", email: "login@exemplo.com.br", senhaHash: "x" });
    expect((await enviar({ ...MARIA, aceite: true })).status).toBe(200);
    expect(portal.sendResetSenhaParceiroEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: "login@exemplo.com.br" }),
    );
    expect(portal.sendConviteParceiroEmail).not.toHaveBeenCalled();
  });

  it("suspenso: a equipe é avisada e nenhum acesso sai", async () => {
    await novoParceiro({ cpfCnpj: "52998224725", portalAcesso: "suspenso" });
    expect((await enviar({ ...MARIA, aceite: true })).texto).toBe('{"ok":true}');
    expect(portal.sendConviteParceiroEmail).not.toHaveBeenCalled();
    expect(await eventos("autocadastro_sem_acesso")).toHaveLength(1);
    expect(equipe.sendCadastroEmConferenciaEmail).toHaveBeenCalledTimes(1);
  });

  it("campo-isca: responde igual e não grava nada", async () => {
    const r = await enviar({ ...MARIA, aceite: true, assunto: "oferta" });
    expect(r).toEqual({ status: 200, texto: '{"ok":true}', headers: ["content-type"] });
    expect(await todos()).toHaveLength(0);
    expect(await db.select().from(parceiroTentativas)).toHaveLength(0);
  });

  it("limite por IP e por e-mail", async () => {
    const mesmoIp = { "x-real-ip": "10.9.9.9" };
    const vezes: number[] = [];
    for (let i = 0; i < 4; i++) vezes.push((await enviar({ ...MARIA, aceite: true })).status);
    expect(vezes).toEqual([200, 200, 200, 429]);
    vezes.length = 0;
    for (let i = 0; i < 11; i++) {
      vezes.push((await enviar({ ...MARIA, email: `p${i}@exemplo.com.br`, aceite: true }, mesmoIp)).status);
    }
    expect(vezes.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(vezes[10]).toBe(429);
  }, 30_000);

  it("origem de outro site, sem aceite e dado inválido", async () => {
    expect((await enviar({ ...MARIA, aceite: true }, { origin: "https://outro.test" })).status).toBe(403);
    const r = await enviar({ ...MARIA, email: "x" });
    expect(r.status).toBe(400);
    expect(Object.keys(JSON.parse(r.texto).campos).sort()).toEqual(["aceite", "email"]);
    expect(await todos()).toHaveLength(0);
  });

  it("página fechada: só entra quem tem link válido", async () => {
    await abrirCadastro(false);
    const fechado = await enviar({ ...MARIA, aceite: true });
    expect(fechado.status).toBe(403);
    expect(fechado.texto).toContain("em atualização");
    expect(await todos()).toHaveLength(0);

    const c = await novaConversa();
    const token = (await criarLinkCadastro(c.id)).split("/").pop()!;
    expect((await enviar({ ...MARIA, aceite: true, link: token })).status).toBe(200);
    expect(await todos()).toHaveLength(1);
  });

  // ── Link da conversa ──

  it("link: só o hash no banco, e gerar outro derruba o primeiro", async () => {
    const c = await novaConversa({ dados: { nome: "Maria", produtos: ["CGI", "X"], resumo: "interno", cidade: 3 } });
    const url = await criarLinkCadastro(c.id);
    const token = url.split("/").pop()!;
    expect(url).toMatch(/^https:\/\/portal\.test\/portal-parceiro\/cadastro\/[A-Za-z0-9_-]{43}$/);
    expect((await aConversa()).tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await lerLinkCadastro(token)).toEqual({
      conversaId: c.id,
      telefone: "554799990000",
      dados: { nome: "Maria", produtos: ["CGI"] },
    });
    const segundo = (await criarLinkCadastro(c.id)).split("/").pop()!;
    expect(await lerLinkCadastro(token)).toBeNull();
    expect(await lerLinkCadastro(segundo)).not.toBeNull();
    await db.update(parceiroConversas).set({ tokenExpiraEm: new Date(Date.now() - 1000) });
    expect(await lerLinkCadastro(segundo)).toBeNull();
  });

  it("link: usa o telefone da conversa, liga o parceiro e não vale de novo", async () => {
    await abrirCadastro(false);
    const c = await novaConversa();
    const token = (await criarLinkCadastro(c.id)).split("/").pop()!;
    const corpo = { ...MARIA, whatsapp: "(11) 98888-7777", aceite: true, link: token };
    expect((await enviar(corpo)).texto).toBe('{"ok":true}');
    const [p] = await todos();
    expect(p).toMatchObject({ whatsapp: "+5547999990000", origem: "heloisa" });
    expect(await aConversa()).toMatchObject({
      parceiroId: p!.id,
      etapa: "aguardando_senha",
      situacao: "ativa",
      lembretes: 0,
      tokenHash: null,
    });
    expect(emissao.emitirContratoAutomatico).toHaveBeenCalledWith(p!.id, "heloisa");
    const reuso = await enviar({ ...corpo, email: "outra@exemplo.com.br" });
    expect(reuso.status).toBe(403);
    expect(reuso.texto).toContain("não vale mais");
    expect(await todos()).toHaveLength(1);
  });

  it("link: conflito e parceiro com outro telefone vão para uma pessoa", async () => {
    await novoParceiro({
      cpfCnpj: "52998224725",
      email: "maria@exemplo.com.br",
      whatsapp: "+5511988887777",
      portalAcesso: "ativo",
    });
    const c = await novaConversa();
    const token = (await criarLinkCadastro(c.id)).split("/").pop()!;
    expect((await enviar({ ...MARIA, aceite: true, link: token })).texto).toBe('{"ok":true}');
    expect(await aConversa()).toMatchObject({ parceiroId: null, situacao: "humano", tokenHash: null });
  });

  // ── Webhook do site: mesmo contrato de resposta ──

  const doSite = async (corpo: object) => {
    const res = await webhookPOST(
      new NextRequest("https://crm.test/api/webhooks/parceiro", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-webhook-secret": process.env.WEBHOOK_SECRET!,
          "x-real-ip": `10.1.0.${++ip}`,
        },
        body: JSON.stringify(corpo),
      }),
    );
    const json = await res.json();
    await terminar();
    return { status: res.status, json };
  };

  it("site: cria, reconhece o repetido e convida só com o cadastro aberto", async () => {
    vi.stubEnv("WEBHOOK_SECRET", "segredo-de-teste");
    const corpo = { nome: "Maria", whatsapp: "(55) 99999-0000", email: "maria@exemplo.com.br" };
    const criado = await doSite(corpo);
    const [p] = await todos();
    expect(criado).toEqual({ status: 201, json: { ok: true, parceiro_id: p!.id } });
    expect(p).toMatchObject({ whatsapp: "+5555999990000", origem: "site", status: "novo" });
    expect(equipe.sendParceiroAutoReplyEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ cadastroUrl: "https://portal.test/portal-parceiro/cadastro" }),
    );

    const repetido = await doSite({ ...corpo, email: undefined, mensagem: "de novo" });
    expect(repetido).toEqual({ status: 200, json: { ok: true, parceiro_id: p!.id, existente: true } });
    expect(await todos()).toHaveLength(1);

    await abrirCadastro(false);
    await doSite({ nome: "Outra Pessoa", whatsapp: "(48) 98888-1111", email: "outra@exemplo.com.br" });
    expect(equipe.sendParceiroAutoReplyEmail).toHaveBeenLastCalledWith(expect.objectContaining({ cadastroUrl: null }));
    expect(await doSite({ nome: "Sem Telefone", whatsapp: "123456789" })).toEqual({
      status: 400,
      json: { error: "whatsapp inválido" },
    });
  });

  it("portal antigo: casa o candidato pelo documento, sem segunda linha", async () => {
    vi.stubEnv("WEBHOOK_SECRET", "segredo-de-teste");
    const p = await novoParceiro({ cpfCnpj: "529.982.247-25" });
    const evento = { event: "partner.synced", portal_status: "INVITED", documento: "52998224725", nome: "Maria" };
    expect((await doSite({ ...evento, portal_partner_id: "antigo-1" })).status).toBe(200);
    expect(await todos()).toHaveLength(1);
    expect((await todos())[0]).toMatchObject({ id: p.id, portalPartnerId: "antigo-1", status: "convidado_portal" });
    expect(await doSite({ ...evento, documento: "111.444.777-35", portal_partner_id: "antigo-2" })).toEqual({
      status: 200,
      json: { ok: true, created: true },
    });
    expect(await todos()).toHaveLength(2);
  });

  // ── Cadastro manual: mesma busca, mesmas respostas ──

  const manual = async (corpo: object) => {
    const res = await manualPOST(
      new NextRequest("https://crm.test/api/parceiros", { method: "POST", body: JSON.stringify(corpo) }),
    );
    return { status: res.status, json: await res.json() };
  };

  it("manual: 201 para novo e 409 para quem já existe, inclusive pelo documento", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    await db.execute(sql`insert into auth.users (id, email) values (${id}, 'ana@credios.test') on conflict do nothing`);
    await db.execute(sql`insert into users (id, nome, email, perfil) values (${id}, 'Ana', 'ana@credios.test', 'admin')
      on conflict (id) do update set nome = 'Ana', perfil = 'admin'`);
    sessao.getAppUser.mockResolvedValue({ id, nome: "Ana", perfil: "admin", moduloParceiros: true });

    const novo = await manual({ nome: "Maria", cpfCnpj: "529.982.247-25", consultorId: id });
    const [p] = await todos();
    expect(novo).toEqual({ status: 201, json: { data: { id: p!.id } } });
    expect(p).toMatchObject({ cpfCnpj: "52998224725", consultorId: id, createdBy: id });
    expect(await manual({ nome: "Outra", cpfCnpj: "52998224725" })).toEqual({
      status: 409,
      json: {
        error: "Este parceiro já está cadastrado (Maria), na carteira de Ana.",
        existenteId: p!.id,
      },
    });
    expect(await todos()).toHaveLength(1);
  });

  it("os três caminhos travam antes de procurar", async () => {
    vi.stubEnv("WEBHOOK_SECRET", "segredo-de-teste");
    expect(await ordemDosComandos(() => cadastrarParceiro(dados(), { origem: "portal" }))).toMatch(
      /^execute execute execute select insert/,
    );
    expect(
      await ordemDosComandos(() =>
        doSite({ nome: "Bia", whatsapp: "(48) 98888-1111", email: "bia@exemplo.com.br" }),
      ),
    ).toMatch(/^execute execute select insert/);
    expect(await ordemDosComandos(() => manual({ nome: "Caio", cpfCnpj: "111.444.777-35" }))).toMatch(
      /^execute select insert/,
    );
  });

  it("site e portal ao mesmo tempo: um cadastro só", async () => {
    vi.stubEnv("WEBHOOK_SECRET", "segredo-de-teste");
    await Promise.all([
      doSite({ nome: "Maria", whatsapp: MARIA.whatsapp, email: MARIA.email }),
      cadastrarParceiro(dados(), { origem: "portal" }),
    ]);
    const lista = await db.select().from(parceiros).where(eq(parceiros.whatsapp, "+5547999990000"));
    expect(lista).toHaveLength(1);
  });
});
