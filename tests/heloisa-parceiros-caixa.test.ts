import { NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Webhook, caixa de entrada e lembretes com a Heloísa dos parceiros de verdade,
// contra um Postgres descartável com as migrations. Só roda com um banco LOCAL:
//   HELOISA_TESTE_DB=postgres://postgres@127.0.0.1:54334/postgres npx vitest run tests/heloisa-parceiros-caixa.test.ts
// IA, WhatsApp e e-mail são simulados: nada sai daqui.
const BANCO = vi.hoisted(() => {
  const url = process.env.HELOISA_TESTE_DB ?? "";
  const local = /^postgres(ql)?:\/\/[^@/]*@127\.0\.0\.1:\d+\//.test(url) ? url : null;
  if (local) {
    process.env.DATABASE_URL = local;
    delete process.env.DATABASE_POOLER_URL;
  }
  delete process.env.RESEND_API_KEY;
  process.env.HELOISA_PARCEIROS_MODELOS = "off";
  delete process.env.WHATSAPP_APP_SECRET;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  process.env.WHATSAPP_NUMEROS_MONITORADOS = "10000000001:Gabriel:gabriel@exemplo.com.br";
  process.env.PORTAL_PARCEIRO_URL = "https://portal.test/portal-parceiro";
  return local;
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
const tarefas = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (t: () => unknown) => void tarefas.push(Promise.resolve().then(t)),
}));
const ia = vi.hoisted(() => ({ interpretarMensagem: vi.fn(), prazosCondominio: vi.fn(async () => [12, 24]) }));
vi.mock("@/lib/whatsapp/parceiros/ia", () => ia);
const meta = vi.hoisted(() => ({
  enviarTextoWhatsApp: vi.fn(),
  enviarTemplateWhatsApp: vi.fn(),
  marcarLidaEDigitando: vi.fn(async () => {}),
}));
vi.mock("@/lib/whatsapp/meta", async (original) => ({
  ...(await original<typeof import("@/lib/whatsapp/meta")>()),
  ...meta,
}));
const responder = vi.hoisted(() => ({
  registrarEntrada: vi.fn(),
  processarConversa: vi.fn(),
  msgNaoIdentificado: () => "resposta padrão",
  registrarEntregaStatus: vi.fn(async () => true),
  registrarFalhaEntrega: vi.fn(),
}));
vi.mock("@/lib/whatsapp/responder", () => responder);
vi.mock("@/lib/pre-analise/gerar", () => ({ preAnaliseAutomatica: vi.fn() }));
vi.mock("@/lib/parceiros/emissao", () => ({ emitirContratoAutomatico: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/whatsapp/parceiros/avisos", () => ({
  avisarEquipe: vi.fn(async () => {}),
  enviarLembretePorEmail: vi.fn(async () => true),
}));
const email = vi.hoisted(() => ({
  sendLembreteContratoEmail: vi.fn(async () => ({ ok: true })),
  sendConviteParceiroEmail: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/portal-parceiro/email", async (original) => ({
  ...(await original<typeof import("@/lib/portal-parceiro/email")>()),
  ...email,
}));
vi.mock("@/lib/horario-comercial", async (original) => ({
  ...(await original<typeof import("@/lib/horario-comercial")>()),
  dentroHorarioComercial: () => true,
}));

import {
  contatosBloqueados,
  interacoes,
  leads,
  parceiroContratos,
  parceiroConversas,
  parceiros,
  parceirosConfig,
  parceiroUsuarios,
  whatsappAvulsas,
} from "../db/schema";
import { POST as webhook } from "@/app/api/whatsapp/webhook/route";
import { db } from "@/lib/db";
import { lembrarContratosParados } from "@/lib/parceiros/lembretes";
import { contarEsperando, contarEsperandoPorNumero, listarConversas } from "@/lib/whatsapp/inbox/consultas";
import { enviarRespostaManual, excluirConversa, marcarArquivada, marcarResolvida } from "@/lib/whatsapp/inbox/enviar";
import { devolverConversaParceiro, lembrarConversasParadas } from "@/lib/whatsapp/parceiros";
import * as bancoParceiros from "@/lib/whatsapp/parceiros/banco";
import { LEITURA_VAZIA, type Leitura } from "@/lib/whatsapp/parceiros/leitura";

const TEL = "554799990000";
const CHAVE = "99990000";
const ADMIN = { id: "00000000-0000-4000-8000-000000000001", nome: "Admin Teste" };
let n = 0;

const ler = (l: Partial<Leitura> = {}): Leitura => ({ ...LEITURA_VAZIA, social: true, ...l });
const chave = (valor: string) => db.update(parceirosConfig).set({ heloisaParceiros: valor });

async function chega(...mensagens: { de?: string; texto: string; wamid?: string }[]) {
  await webhook(
    new NextRequest("https://crm.test/api/whatsapp/webhook", {
      method: "POST",
      body: JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  messages: mensagens.map((m) => ({
                    from: m.de ?? TEL,
                    id: m.wamid ?? `wamid.${++n}`,
                    type: "text",
                    text: { body: m.texto },
                  })),
                },
              },
            ],
          },
        ],
      }),
    }),
  );
  await Promise.all(tarefas.splice(0));
}
const conversa = async () => (await db.select().from(parceiroConversas))[0]!;
const resumo = async (o: Parameters<typeof listarConversas>[0] = { chave: CHAVE }) =>
  (await listarConversas(o)).conversas[0];
const esperando = async () => {
  const [lista, total] = [(await resumo())!.esperando, await contarEsperando()];
  // A lista, o filtro e o número do menu dizem a mesma coisa.
  expect(total).toBe(lista ? 1 : 0);
  expect((await listarConversas({ filtro: "esperando" })).conversas).toHaveLength(total);
  return lista;
};
const responde = (texto = "Oi, aqui é da equipe") =>
  enviarRespostaManual({ chave: CHAVE, texto, clientId: crypto.randomUUID(), usuario: ADMIN });
/** Tudo o que tem data vai para trás: o tempo passou. */
const passar = async (horas: number) => {
  await db.execute(sql`update whatsapp_avulsas set criado_em = criado_em - make_interval(hours => ${horas}::int)`);
  await db.execute(sql`update parceiro_conversas set
    ultima_recebida_em = ultima_recebida_em - make_interval(hours => ${horas}::int),
    ultima_enviada_em = ultima_enviada_em - make_interval(hours => ${horas}::int),
    ultimo_lembrete_em = ultimo_lembrete_em - make_interval(hours => ${horas}::int),
    humano_desde = humano_desde - make_interval(hours => ${horas}::int)`);
};

describe.skipIf(!BANCO)("Heloísa dos parceiros no webhook e na caixa de entrada", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Só a espera do agrupamento some; os outros relógios seguem.
    const espera = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void, ms?: number) =>
      espera(f, ms === 8_000 ? 0 : ms)) as typeof setTimeout);
    ia.interpretarMensagem.mockReset().mockResolvedValue(ler());
    meta.enviarTextoWhatsApp
      .mockReset()
      .mockImplementation(async () => ({ ok: true, status: 200, id: `saida.${++n}` }));
    responder.registrarEntrada.mockReset().mockResolvedValue({ tipo: "sem_lead" });
    responder.processarConversa.mockReset().mockResolvedValue(null);
    await db.execute(sql`truncate parceiro_conversas, whatsapp_avulsas, whatsapp_conversas, contatos_bloqueados,
      parceiro_contratos, parceiros, leads, parceiro_tentativas cascade`);
    // O gatilho do banco cria a linha em public.users.
    await db.execute(sql`insert into auth.users (id, email)
      values (${ADMIN.id}::uuid, 'admin.caixa@exemplo.com.br') on conflict do nothing`);
    await db
      .insert(parceirosConfig)
      .values({ id: 1, heloisaParceiros: "on" })
      .onConflictDoUpdate({ target: parceirosConfig.id, set: { heloisaParceiros: "on" } });
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  describe("webhook", () => {
    it("chave desligada: número sem cadastro recebe a resposta padrão e fica esperando", async () => {
      await chave("off");
      await chega({ texto: "quero ser parceiro" });
      expect(meta.enviarTextoWhatsApp.mock.calls.map((c) => c.slice(0, 2))).toEqual([[TEL, "resposta padrão"]]);
      expect(await db.select().from(parceiroConversas)).toHaveLength(0);
      expect(await resumo()).toMatchObject({ parceiro: null, esperando: true });
      expect(await esperando()).toBe(true);
    });

    it("chave só para um telefone: ele fala com a Heloísa dos parceiros, os outros não", async () => {
      await chave("5547999990000");
      await chega({ texto: "quero ser parceiro" }, { de: "554788887777", texto: "quero ser parceiro" });
      expect((await db.select().from(parceiroConversas)).map((c) => c.chave)).toEqual([CHAVE]);
      const paraOutro = meta.enviarTextoWhatsApp.mock.calls.filter((c) => c[0] === "554788887777");
      expect(paraOutro.map((c) => c[1])).toEqual(["resposta padrão"]);
    });

    it("entrega repetida do Meta: uma resposta só", async () => {
      await chega({ texto: "quero ser parceiro", wamid: "wamid.igual" });
      await chega({ texto: "quero ser parceiro", wamid: "wamid.igual" });
      expect(meta.enviarTextoWhatsApp).toHaveBeenCalledTimes(1);
      expect(responder.registrarEntrada).not.toHaveBeenCalled();
    });

    it("cliente e parceiro no mesmo webhook: cada um no seu atendimento", async () => {
      responder.registrarEntrada.mockResolvedValue({ tipo: "registrada", leadId: "l1", interacaoId: "i1" });
      await chega({ texto: "quero ser parceiro" }, { de: "554788887777", texto: "e a minha simulação?" });
      expect(responder.processarConversa.mock.calls).toEqual([["554788887777", { leadId: "l1", interacaoId: "i1" }]]);
      expect(meta.enviarTextoWhatsApp.mock.calls.map((c) => c[0])).toEqual([TEL]);
    });
  });

  describe("esperando resposta", () => {
    it("com a Heloísa: respondida não espera; sem resposta dela, espera", async () => {
      await chega({ texto: "quero ser parceiro" });
      expect(await esperando()).toBe(false);
      await db.insert(whatsappAvulsas).values({ chave: CHAVE, telefone: TEL, direcao: "recebida", conteudo: "oi?" });
      expect(await esperando()).toBe(true);
    });

    it("com a equipe: espera até alguém responder, resolver ou arquivar", async () => {
      await chega({ texto: "quero ser parceiro" });
      const { id } = await conversa();
      const passaParaEquipe = () =>
        db
          .update(parceiroConversas)
          .set({ situacao: "humano", humanoDesde: sql`now() + interval '6 seconds'` as never })
          .where(eq(parceiroConversas.id, id));
      await passaParaEquipe();
      expect(await esperando()).toBe(true);

      await db.execute(sql`update parceiro_conversas set humano_desde = now()`);
      await marcarResolvida("principal", CHAVE, ADMIN.id, true);
      expect(await esperando()).toBe(false);
      await marcarResolvida("principal", CHAVE, ADMIN.id, false);
      expect(await esperando()).toBe(true);
      await marcarArquivada("principal", CHAVE, true);
      expect(await esperando()).toBe(false);
      await marcarArquivada("principal", CHAVE, false);

      expect((await responde()).ok).toBe(true);
      expect(await esperando()).toBe(false);
      // Escreveu de novo: a Heloísa está calada, quem responde é a equipe.
      await chega({ texto: "obrigada, e o contrato?" });
      expect(await esperando()).toBe(true);
    });

    it("com a equipe: responder pelo próprio número ou registrar contato na ficha também vale", async () => {
      const [p] = await db.insert(parceiros).values({ nome: "Marina Teste", whatsapp: "+5547999990000" }).returning();
      await chega({ texto: "quero falar com uma pessoa" });
      await db
        .update(parceiroConversas)
        .set({ situacao: "humano", humanoDesde: sql`now()` as never, parceiroId: p!.id });
      expect(await esperando()).toBe(true);
      const doGabriel = { numero: "10000000001", chave: CHAVE, telefone: TEL, direcao: "enviada", conteudo: "Oi" } as const;
      await db.insert(whatsappAvulsas).values({ ...doGabriel, entrega: "failed" });
      expect(await esperando()).toBe(true);
      await db.insert(whatsappAvulsas).values({ ...doGabriel, ecoada: true });
      expect(await esperando()).toBe(false);

      await db.delete(whatsappAvulsas).where(eq(whatsappAvulsas.numero, "10000000001"));
      expect(await esperando()).toBe(true);
      await db.update(parceiros).set({ ultimoContato: sql`now()` as never });
      expect(await esperando()).toBe(false);
    });

    it("encerrada e parada: o que já foi tratado não espera", async () => {
      await chega({ texto: "quero ser parceiro" });
      await db.update(parceiroConversas).set({ situacao: "concluida" });
      expect(await esperando()).toBe(false);
      await db.update(parceiroConversas).set({ situacao: "ativa" });
      await chega({ texto: "pare" });
      expect(await db.select().from(contatosBloqueados)).toHaveLength(1);
      expect((await conversa()).situacao).toBe("parou");
      expect(await esperando()).toBe(false);
    });

    it("respondeu que o assunto é o crédito dela: volta a contar como cliente", async () => {
      await chega({ texto: "quero ser parceiro" });
      await db.execute(sql`update parceiro_conversas
        set dados = jsonb_set(dados, '{_conversa,assunto}', '"credito"')`);
      expect(await resumo()).toMatchObject({ parceiro: null, esperando: true });
    });

    it("nos números acompanhados nada muda", async () => {
      await chega({ texto: "quero ser parceiro" });
      await db
        .insert(whatsappAvulsas)
        .values({ numero: "10000000001", chave: CHAVE, telefone: TEL, direcao: "recebida", conteudo: "oi, Gabriel" });
      expect(await resumo({ numero: "10000000001", chave: CHAVE })).toMatchObject({ parceiro: null, esperando: true });
      expect(await contarEsperandoPorNumero()).toEqual({ total: 1, porNumero: { principal: 0, "10000000001": 1 } });
    });
  });

  describe("a conversa na caixa", () => {
    it("nome informado, depois o do cadastro; nunca o CPF", async () => {
      await chega({ texto: "quero ser parceiro" });
      expect((await resumo())!.parceiro).toMatchObject({ parceiroId: null, nome: null, situacao: "ativa" });
      await db.execute(sql`update parceiro_conversas
        set dados = dados || '{"nome":"Marina Informada","documento":"52998224725"}'::jsonb`);
      expect(await resumo()).toMatchObject({ nome: "Marina Informada" });
      expect(await resumo({ busca: "informada" })).toMatchObject({ chave: CHAVE });
      expect((await listarConversas({ filtro: "sem_cadastro" })).conversas).toHaveLength(1);

      const [p] = await db.insert(parceiros).values({ nome: "Marina Cadastrada" }).returning();
      await db.update(parceiroConversas).set({ parceiroId: p!.id });
      const r = (await resumo())!;
      expect(r).toMatchObject({ nome: "Marina Cadastrada", parceiro: { parceiroId: p!.id, etapa: "produto" } });
      expect(JSON.stringify(r)).not.toContain("52998224725");
      expect((await listarConversas({ filtro: "sem_cadastro" })).conversas).toHaveLength(0);
    });

    it("chave sem conversa: lista vazia, sem erro; arquivada abre pela chave", async () => {
      expect(await resumo({ chave: "12345678" })).toBeUndefined();
      await chega({ texto: "quero ser parceiro" });
      await marcarArquivada("principal", CHAVE, true);
      expect(await resumo()).toMatchObject({ chave: CHAVE, arquivada: true });
    });
  });

  describe("assumir e devolver", () => {
    it("a equipe responde: a Heloísa se cala; devolvida, volta na próxima mensagem", async () => {
      await chega({ texto: "quero ser parceiro" });
      expect((await responde()).ok).toBe(true);
      expect(await conversa()).toMatchObject({ situacao: "humano" });
      const antes = meta.enviarTextoWhatsApp.mock.calls.length;
      await chega({ texto: "tenho uma dúvida" });
      expect(meta.enviarTextoWhatsApp).toHaveBeenCalledTimes(antes);

      await devolverConversaParceiro((await conversa()).id);
      expect((await resumo())!.parceiro).toMatchObject({ situacao: "ativa" });
      expect(await esperando()).toBe(false);
      await chega({ texto: "voltei" });
      expect(meta.enviarTextoWhatsApp).toHaveBeenCalledTimes(antes + 1);
    });

    it("número que também tem cadastro de cliente: responder também cala a Heloísa dos parceiros", async () => {
      await chega({ texto: "quero ser parceiro" });
      await db.insert(leads).values({ nome: "Cliente Antigo", whatsapp: "+5547999990000", status: "perdido" });
      expect((await responde()).ok).toBe(true);
      expect((await conversa()).situacao).toBe("humano");
      expect(await db.select().from(interacoes).where(eq(interacoes.tipo, "whatsapp_enviado"))).toHaveLength(1);
    });

    it("sem conversa de parceiro, responder não cria nada", async () => {
      await chave("off");
      await chega({ texto: "oi" });
      expect((await responde()).ok).toBe(true);
      expect(await db.select().from(parceiroConversas)).toHaveLength(0);
    });

    it("falha ao calar a Heloísa: a resposta sai e o log avisa, sem dado de ninguém", async () => {
      await chega({ texto: "quero ser parceiro" });
      const erro = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(bancoParceiros, "marcarComEquipe").mockRejectedValue(new Error(`params: ${TEL}`));
      expect((await responde()).ok).toBe(true);
      expect(JSON.stringify(erro.mock.calls)).toContain("Heloísa");
      expect(JSON.stringify(erro.mock.calls)).not.toContain(TEL);
    });
  });

  it("excluir a conversa apaga também o que a Heloísa coletou, e só dessa pessoa", async () => {
    await chega({ texto: "quero ser parceiro" }, { de: "554788880000", texto: "quero ser parceiro" });
    expect(await db.select().from(parceiroConversas)).toHaveLength(2);
    await excluirConversa("principal", CHAVE);
    expect((await db.select().from(parceiroConversas)).map((c) => c.chave)).toEqual(["88880000"]);
    expect(await resumo()).toBeUndefined();
  });

  describe("lembrete do contrato: um canal por dia", () => {
    async function comContratoParado(dias = 4) {
      await chega({ texto: "quero ser parceiro" });
      const [p] = await db
        .insert(parceiros)
        .values({ nome: "Marina Teste", email: "m@exemplo.com.br", status: "convidado_portal" })
        .returning();
      await db.insert(parceiroUsuarios).values({
        parceiroId: p!.id,
        email: "m@exemplo.com.br",
        nome: "Marina Teste",
        senhaHash: "x",
      });
      await db.insert(parceiroContratos).values({
        parceiroId: p!.id,
        versaoModelo: 7,
        corpoHtml: "<p>teste</p>",
        codigoVerificacao: `T${++n}`,
        status: "enviado",
        produtos: ["CGI"],
        createdAt: new Date(Date.now() - dias * 24 * 60 * 60 * 1000 - 60_000),
      });
      await db.update(parceiroConversas).set({ parceiroId: p!.id, etapa: "aguardando_assinatura" });
    }

    it("escreveu ou foi lembrado no WhatsApp há menos de 24 horas: o e-mail espera", async () => {
      await comContratoParado();
      expect(await lembrarContratosParados()).toBe(0);
      await passar(21);
      expect(await lembrarConversasParadas()).toBe(1);
      await passar(4); // 25 horas da última mensagem dela, 4 do lembrete
      expect(await lembrarContratosParados()).toBe(0);
      await passar(21);
      expect(await lembrarContratosParados()).toBe(1);
      expect(email.sendLembreteContratoEmail).toHaveBeenCalledTimes(1);
      // O e-mail conta como lembrete: o modelo do WhatsApp só 72 horas depois.
      vi.stubEnv("HELOISA_PARCEIROS_MODELOS", "parceiro_contrato_assinar");
      meta.enviarTemplateWhatsApp.mockResolvedValue({ ok: true, status: 200, id: `saida.${++n}` });
      await passar(48);
      expect(await lembrarConversasParadas()).toBe(0);
      await passar(25);
      expect(await lembrarConversasParadas()).toBe(1);
      expect(meta.enviarTemplateWhatsApp).toHaveBeenCalledTimes(1);
      vi.unstubAllEnvs();
    });

    it("pediu para parar: nem o e-mail sai", async () => {
      await comContratoParado();
      await passar(48);
      await db.update(parceiroConversas).set({ situacao: "parou" });
      expect(await lembrarContratosParados()).toBe(0);
      // Mesmo sem a conversa: o pedido vale para o telefone.
      await db.delete(parceiroConversas);
      await db.update(parceiros).set({ whatsapp: `+${TEL}` });
      await db.insert(contatosBloqueados).values({ chave: CHAVE, telefone: TEL });
      expect(await lembrarContratosParados()).toBe(0);
    });

    it("ainda sem senha: o lembrete é um convite novo, que sai de verdade", async () => {
      await comContratoParado();
      await db.delete(parceiroConversas);
      await db.update(parceiroUsuarios).set({
        senhaHash: null,
        conviteTokenHash: "antigo",
        conviteExpiraEm: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      });
      expect(await lembrarContratosParados()).toBe(1);
      expect(email.sendConviteParceiroEmail).toHaveBeenCalledTimes(1);
      expect(email.sendLembreteContratoEmail).not.toHaveBeenCalled();
      expect((await db.select().from(parceiroUsuarios))[0]!.conviteTokenHash).not.toBe("antigo");
    });

    it("sem conversa com a Heloísa, o e-mail do 3º dia sai como sempre", async () => {
      await comContratoParado();
      await db.delete(parceiroConversas);
      expect(await lembrarContratosParados()).toBe(1);
      expect(await lembrarContratosParados()).toBe(0);
    });
  });
});
