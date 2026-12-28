import { asc, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// O serviço da Heloísa para parceiros contra um Postgres descartável com as
// migrations. Só roda quando alguém aponta para um banco LOCAL:
//   HELOISA_TESTE_DB=postgres://postgres@127.0.0.1:54334/postgres npx vitest run tests/heloisa-parceiros-banco.test.ts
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
  process.env.PORTAL_PARCEIRO_URL = "https://portal.test/portal-parceiro";
  return local;
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (t: () => unknown) => void Promise.resolve().then(t),
}));

const ia = vi.hoisted(() => ({ prazosCondominio: vi.fn(async () => [12, 24]), interpretarMensagem: vi.fn() }));
vi.mock("@/lib/whatsapp/parceiros/ia", () => ia);
const meta = vi.hoisted(() => ({ enviarTextoWhatsApp: vi.fn(), enviarTemplateWhatsApp: vi.fn() }));
vi.mock("@/lib/whatsapp/meta", async (original) => ({
  ...(await original<typeof import("@/lib/whatsapp/meta")>()),
  ...meta,
}));
const cliente = vi.hoisted(() => ({ registrarEntrada: vi.fn(), processarConversa: vi.fn() }));
vi.mock("@/lib/whatsapp/responder", () => cliente);
vi.mock("@/lib/parceiros/emissao", () => ({ emitirContratoAutomatico: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/parceiros/email", () => ({
  sendCadastroParceiroEquipeEmail: vi.fn(async () => {}),
  sendCadastroEmConferenciaEmail: vi.fn(async () => {}),
  sendParceirosNaCarteiraEmail: vi.fn(async () => {}),
  sendParceiroCandidatoEmail: vi.fn(async () => {}),
  sendParceiroAutoReplyEmail: vi.fn(async () => {}),
}));
const portal = vi.hoisted(() => ({
  sendConviteParceiroEmail: vi.fn(async () => ({ ok: true })),
  sendResetSenhaParceiroEmail: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/portal-parceiro/email", async (original) => ({
  ...(await original<typeof import("@/lib/portal-parceiro/email")>()),
  ...portal,
}));
const quebra = vi.hoisted(() => ({ link: false }));
vi.mock("@/lib/parceiros/link-cadastro", async (original) => {
  const real = await original<typeof import("@/lib/parceiros/link-cadastro")>();
  return {
    ...real,
    criarLinkCadastro: async (id: string) => {
      if (quebra.link) throw new Error("banco fora do ar");
      return real.criarLinkCadastro(id);
    },
  };
});
const avisos = vi.hoisted(() => ({
  avisarEquipe: vi.fn(async () => {}),
  enviarLembretePorEmail: vi.fn(async () => true),
}));
vi.mock("@/lib/whatsapp/parceiros/avisos", () => avisos);
const relogio = vi.hoisted(() => ({ dentroHorarioComercial: vi.fn(() => true) }));
vi.mock("@/lib/horario-comercial", async (original) => ({
  ...(await original<typeof import("@/lib/horario-comercial")>()),
  ...relogio,
}));

import {
  contatosBloqueados,
  leads,
  parceiroConversas,
  parceiros,
  parceirosConfig,
  whatsappAvulsas,
} from "../db/schema";
import { db } from "@/lib/db";
import { lerLinkCadastro } from "@/lib/parceiros/link-cadastro";
import {
  assumirConversaParceiro,
  devolverConversaParceiro,
  lembrarConversasParadas,
  processarConversaParceiro,
  registrarEntradaParceiro,
} from "@/lib/whatsapp/parceiros";
import { LEITURA_VAZIA, type Leitura } from "@/lib/whatsapp/parceiros/leitura";

const TEL = "554799990000";
let n = 0;

const ler = (l: Partial<Leitura> = {}): Leitura => ({ ...LEITURA_VAZIA, social: true, ...l });
const manda = (texto: string, p: { wamid?: string; eraAudio?: boolean } = {}) =>
  registrarEntradaParceiro({
    telefone: TEL,
    wamid: p.wamid ?? `wamid.${++n}`,
    texto,
    eraAudio: p.eraAudio ?? false,
  });

async function registrada(texto: string, p?: Parameters<typeof manda>[1]) {
  const r = await manda(texto, p);
  if (r.tipo !== "registrada") throw new Error(`não entrou: ${r.tipo}`);
  return r;
}
async function mandaEProcessa(texto: string, leitura: Partial<Leitura> = {}, p?: Parameters<typeof manda>[1]) {
  ia.interpretarMensagem.mockResolvedValueOnce(ler(leitura));
  const r = await registrada(texto, p);
  await processarConversaParceiro(r.conversaId, r.mensagemId);
  // Turno que não precisou da IA não deixa resposta guardada para o próximo.
  ia.interpretarMensagem.mockReset().mockResolvedValue(ler());
}
const conversa = async () => (await db.select().from(parceiroConversas))[0]!;
const caixa = () => db.select().from(whatsappAvulsas).orderBy(asc(whatsappAvulsas.criadoEm));
const enviadas = () => meta.enviarTextoWhatsApp.mock.calls.map((c) => c[1] as string);
/** O tempo passa para a conversa: tudo o que ela tem de data vai para trás. */
const passar = (horas: number) =>
  db.execute(sql`update parceiro_conversas set
    ultima_recebida_em = ultima_recebida_em - make_interval(hours => ${horas}::int),
    ultima_enviada_em = ultima_enviada_em - make_interval(hours => ${horas}::int),
    ultimo_lembrete_em = ultimo_lembrete_em - make_interval(hours => ${horas}::int)`);

describe.skipIf(!BANCO)("Heloísa para parceiros no banco", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    ia.interpretarMensagem.mockReset().mockResolvedValue(ler());
    const saiu = async () => ({ ok: true, status: 200, id: `saida.${++n}` });
    meta.enviarTextoWhatsApp.mockReset().mockImplementation(saiu);
    meta.enviarTemplateWhatsApp.mockReset().mockImplementation(saiu);
    cliente.registrarEntrada.mockReset().mockResolvedValue({ tipo: "ignorada" });
    relogio.dentroHorarioComercial.mockReturnValue(true);
    await db.execute(
      sql`truncate parceiro_conversas, whatsapp_avulsas, whatsapp_conversas, contatos_bloqueados, parceiros, leads, parceiro_tentativas cascade`,
    );
    await db
      .insert(parceirosConfig)
      .values({ id: 1, heloisaParceiros: "on" })
      .onConflictDoUpdate({ target: parceirosConfig.id, set: { heloisaParceiros: "on" } });
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  it("grava a recebida e a resposta, com o agente certo", async () => {
    await mandaEProcessa("quero ser parceiro");
    expect((await caixa()).map((l) => [l.direcao, l.automatica, l.agente])).toEqual([
      ["recebida", false, null],
      ["enviada", true, "parceiros"],
    ]);
    expect(await conversa()).toMatchObject({
      fone: "4799990000",
      chave: "99990000",
      etapa: "produto",
      situacao: "ativa",
      processandoAte: null,
    });
  });

  it("quem só quer crédito não entra, e nada é gravado", async () => {
    expect(await manda("quero um empréstimo com garantia de imóvel")).toEqual({ tipo: "nao_e_parceiro" });
    expect(await caixa()).toHaveLength(0);
    expect(await db.select().from(parceiroConversas)).toHaveLength(0);
  });

  it("a mesma mensagem entregue duas vezes conta uma", async () => {
    await registrada("quero ser parceiro", { wamid: "wamid.igual" });
    expect(await manda("quero ser parceiro", { wamid: "wamid.igual" })).toEqual({ tipo: "ignorada" });
    expect(await caixa()).toHaveLength(1);
  });

  it("duas mensagens juntas têm uma resposta, com as duas dentro", async () => {
    const [a, b] = await Promise.all([registrada("quero ser parceiro"), registrada("quero ser parceiro nos dois produtos")]);
    expect(a.conversaId).toBe(b.conversaId);
    await Promise.all([
      processarConversaParceiro(a.conversaId, a.mensagemId),
      processarConversaParceiro(b.conversaId, b.mensagemId),
    ]);
    expect(ia.interpretarMensagem).toHaveBeenCalledTimes(1);
    expect(ia.interpretarMensagem.mock.calls[0]![0].mensagem.split("\n")).toHaveLength(2);
    expect(enviadas()).toHaveLength(1);
  });

  it("mensagem que chega durante o processamento é respondida em seguida", async () => {
    const a = await registrada("quero ser parceiro");
    ia.interpretarMensagem.mockImplementationOnce(async () => {
      const b = await registrada("garantia de imóvel");
      // Encontra a conversa ocupada e sai: quem está com ela continua.
      await processarConversaParceiro(b.conversaId, b.mensagemId);
      return ler();
    });
    ia.interpretarMensagem.mockResolvedValueOnce(ler({ produtos: ["CGI"] }));
    await processarConversaParceiro(a.conversaId, a.mensagemId);
    expect(ia.interpretarMensagem.mock.calls.map((c) => c[0].mensagem)).toEqual([
      "quero ser parceiro",
      "garantia de imóvel",
    ]);
    expect((await conversa()).etapa).toBe("canal");
  });

  it("a equipe assume enquanto a Heloísa pensa: nada é enviado", async () => {
    const a = await registrada("quero ser parceiro");
    ia.interpretarMensagem.mockImplementationOnce(async () => {
      await assumirConversaParceiro("99990000");
      return ler();
    });
    await processarConversaParceiro(a.conversaId, a.mensagemId);
    expect(enviadas()).toEqual([]);
    expect(await conversa()).toMatchObject({ situacao: "humano", humanoMotivo: "A equipe assumiu a conversa" });
    expect(await manda("oi")).toEqual({ tipo: "ignorada" });
    // Devolvida, responde só ao que vier depois.
    await devolverConversaParceiro(a.conversaId);
    const b = await registrada("voltei");
    await processarConversaParceiro(b.conversaId, b.mensagemId);
    expect(ia.interpretarMensagem.mock.lastCall![0].mensagem).toBe("voltei");
    expect(enviadas()).toHaveLength(1);
  });

  it("trava em uso segura; trava vencida não prende a conversa", async () => {
    const a = await registrada("quero ser parceiro");
    await db.update(parceiroConversas).set({ processandoAte: new Date(Date.now() + 60_000) });
    await processarConversaParceiro(a.conversaId, a.mensagemId);
    expect(enviadas()).toEqual([]);
    await db.update(parceiroConversas).set({ processandoAte: new Date(Date.now() - 1_000) });
    await processarConversaParceiro(a.conversaId, a.mensagemId);
    expect(enviadas()).toHaveLength(1);
  });

  it("trava que venceu no meio e passou para outra rodada: a primeira não responde", async () => {
    const a = await registrada("quero ser parceiro");
    ia.interpretarMensagem.mockImplementationOnce(async () => {
      await db.update(parceiroConversas).set({ processandoAte: new Date(Date.now() + 60_000) });
      return ler();
    });
    await processarConversaParceiro(a.conversaId, a.mensagemId);
    expect(enviadas()).toEqual([]);
    expect((await conversa()).processandoAte).not.toBeNull();
  });

  it("cadastro completo: parceiro criado e conversa ligada a ele", async () => {
    await mandaEProcessa(
      "quero ser parceiro, garantia de imóvel. Marina Silva, 529.982.247-25, marina@exemplo.com.br, Blumenau SC, contadora",
      {
        produtos: ["CGI"],
        segmento: "contador",
        campos: {
          nome: "Marina Silva",
          documento: "529.982.247-25",
          email: "marina@exemplo.com.br",
          cidade: "Blumenau",
          estado: "SC",
        },
      },
    );
    expect((await conversa()).etapa).toBe("confirmacao");
    await mandaEProcessa("sim", { confirmacao: "sim", social: false });
    const [p] = await db.select().from(parceiros);
    expect(p).toMatchObject({ nome: "Marina Silva", email: "marina@exemplo.com.br" });
    expect(await conversa()).toMatchObject({ etapa: "aguardando_senha", parceiroId: p!.id, situacao: "ativa" });
    expect(enviadas().at(-1)).toContain("Cadastro feito!");
  });

  it("o link abre com o que já foi dito na conversa, e só com isso", async () => {
    await mandaEProcessa("quero ser parceiro, garantia de imóvel. CNPJ 11.222.333/0001-81, Silva Ltda, m@exemplo.com.br", {
      produtos: ["CGI"],
      canal: "link",
      atividade: "sim",
      segmento: "corretor",
      campos: { documento: "11.222.333/0001-81", empresa: "Silva Ltda", email: "m@exemplo.com.br" },
    });
    const token = enviadas().at(-1)!.match(/\/cadastro\/([\w-]{43})/)![1]!;
    expect((await lerLinkCadastro(token))!.dados).toEqual({
      produtos: ["CGI"],
      documento: "11222333000181",
      empresa: "Silva Ltda",
      email: "m@exemplo.com.br",
      atividadeIntermediacao: "sim",
      segmento: "corretor",
    });
  });

  it("pare: uma confirmação, bloqueio e silêncio; pedido claro reabre", async () => {
    await mandaEProcessa("quero ser parceiro");
    await mandaEProcessa("pare");
    expect(await db.select().from(contatosBloqueados)).toHaveLength(1);
    expect(enviadas()).toHaveLength(2);
    expect(await manda("oi, por que pararam?")).toEqual({ tipo: "ignorada" });
    expect(await manda("alguém?")).toEqual({ tipo: "ignorada" });
    expect(avisos.avisarEquipe).toHaveBeenCalledTimes(1);
    await mandaEProcessa("quero continuar o cadastro");
    expect(await db.select().from(contatosBloqueados)).toHaveLength(0);
    expect(enviadas()).toHaveLength(3);
  });

  it("cliente em andamento: pergunta uma vez e devolve ao atendimento de cliente", async () => {
    await db.insert(leads).values({ nome: "Cliente Teste", whatsapp: "+5547999990000", status: "conversa_inicial" });
    expect(await manda("minha parceira também assina?")).toEqual({ tipo: "nao_e_parceiro" });
    await mandaEProcessa("quero ser parceiro");
    expect(enviadas()).toEqual(["É sobre um crédito para você ou sobre ser parceiro da Credios?"]);
    expect(await manda("sobre o meu crédito")).toEqual({ tipo: "nao_e_parceiro" });
    expect(await manda("e a minha proposta?")).toEqual({ tipo: "nao_e_parceiro" });
    expect(enviadas()).toHaveLength(1);
  });

  it("escolheu o crédito: tudo o que esperou a pergunta vai para o cliente, na ordem e com o wamid", async () => {
    await db.insert(leads).values({ nome: "Cliente Teste", whatsapp: "+5547999990000", status: "novo" });
    const a = await registrada("vi que vocês têm programa de parceiros", { wamid: "w.1" });
    const b = await registrada("como funciona?", { wamid: "w.2" });
    await processarConversaParceiro(a.conversaId, a.mensagemId);
    await processarConversaParceiro(b.conversaId, b.mensagemId);
    expect(enviadas()).toHaveLength(1);
    expect(await manda("os dois, mas primeiro o meu crédito", { wamid: "w.3" })).toEqual({ tipo: "nao_e_parceiro" });
    expect(cliente.registrarEntrada.mock.calls.map((c) => [c[1].texto, c[1].wamid])).toEqual([
      ["vi que vocês têm programa de parceiros", "w.1"],
      ["como funciona?", "w.2"],
    ]);
    expect(await conversa()).toMatchObject({ situacao: "concluida" });
    // Só o webhook conduz a partir daqui: nada fica pendente nesta conversa.
    await passar(1);
    await lembrarConversasParadas();
    expect(enviadas()).toHaveLength(1);
    // Disse "os dois": a equipe sabe da parceria.
    expect(avisos.avisarEquipe).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tipo: "cliente" }));
  });

  it("a IA percebe que é crédito próprio: a mensagem vai inteira para o cliente", async () => {
    await mandaEProcessa("quero ser parceiro");
    await db.insert(leads).values({ nome: "Cliente Teste", whatsapp: "+5547999990000", status: "novo" });
    await db.execute(sql`update leads set created_at = now() - interval '1 day'`);
    await db.execute(sql`update parceiro_conversas set dados = jsonb_set(dados, '{_conversa,assunto}', '"parceiro"')`);
    cliente.registrarEntrada.mockResolvedValue({ tipo: "registrada", leadId: "l1", interacaoId: "i1" });
    await mandaEProcessa("na verdade eu mesma estou precisando", { pedidos: ["credito_proprio"] }, { wamid: "w.9" });
    expect(cliente.registrarEntrada).toHaveBeenCalledWith(
      TEL,
      expect.objectContaining({ texto: "na verdade eu mesma estou precisando", wamid: "w.9" }),
    );
    expect(cliente.processarConversa).toHaveBeenCalledTimes(1);
    expect(await conversa()).toMatchObject({ situacao: "concluida" });
  });

  it("arquivo de quem tem pedido em andamento nunca fica na conversa de parceiro", async () => {
    await db.insert(leads).values({ nome: "Cliente Teste", whatsapp: "+5547999990000", status: "novo" });
    await mandaEProcessa("quero ser parceiro");
    await mandaEProcessa("ser parceiro");
    const r = await registrarEntradaParceiro({
      telefone: TEL,
      wamid: "w.foto",
      texto: "",
      eraAudio: false,
      midia: { id: "meta-1", tipo: "image", mime: "image/jpeg" } as never,
    });
    expect(r).toEqual({ tipo: "nao_e_parceiro" });
    expect((await caixa()).some((m) => m.wamid === "w.foto")).toBe(false);
  });

  it("pedido de exclusão: a equipe recebe com motivo próprio, mesmo depois do pare", async () => {
    await mandaEProcessa("quero ser parceiro");
    await mandaEProcessa("pode apagar o meu cadastro");
    expect(await conversa()).toMatchObject({ situacao: "humano", humanoMotivo: "Pediu a exclusão dos dados (LGPD)" });
    expect(await db.select().from(contatosBloqueados)).toHaveLength(0);
    await mandaEProcessa("pare de me mandar msg");
    expect(await db.select().from(contatosBloqueados)).toHaveLength(1);
    avisos.avisarEquipe.mockClear();
    await manda("alguém?");
    await manda("quero excluir meus dados");
    expect(avisos.avisarEquipe.mock.calls.map((c) => (c as unknown[])[1])).toMatchObject([
      { motivo: "Escreveu depois de pedir para parar" },
      { motivo: "Pediu a exclusão dos dados (LGPD)" },
    ]);
  });

  it("parceiro que também é cliente em andamento segue como cliente", async () => {
    await db.insert(leads).values({ nome: "Cliente Teste", whatsapp: "+5547999990000", status: "conversa_inicial" });
    await db.insert(parceiros).values({ nome: "Cliente Teste", whatsapp: "+5547999990000" });
    expect(await manda("oi, tudo bem?")).toEqual({ tipo: "nao_e_parceiro" });
    // Pedido encerrado: volta a ser atendido como parceiro.
    await db.update(leads).set({ status: "perdido" });
    expect((await manda("oi, tudo bem?")).tipo).toBe("registrada");
  });

  it("mesmo final com outro DDD não é o mesmo parceiro", async () => {
    await db.insert(parceiros).values({ nome: "Parceiro Teste", whatsapp: "+5511999990000" });
    expect(await manda("oi")).toEqual({ tipo: "nao_e_parceiro" });
  });

  it("lembretes: um em texto na janela, sem repetir; o segundo por e-mail; e acabou", async () => {
    await mandaEProcessa("quero ser parceiro. m@exemplo.com.br", { campos: { email: "m@exemplo.com.br" } });
    const antes = enviadas().length;
    expect(await lembrarConversasParadas()).toBe(0);
    await passar(21);
    relogio.dentroHorarioComercial.mockReturnValue(false);
    expect(await lembrarConversasParadas()).toBe(0);
    relogio.dentroHorarioComercial.mockReturnValue(true);
    // Dois crons ao mesmo tempo: só um manda.
    expect((await Promise.all([lembrarConversasParadas(), lembrarConversasParadas()])).sort()).toEqual([0, 1]);
    expect(enviadas()).toHaveLength(antes + 1);
    await passar(80);
    expect(await lembrarConversasParadas()).toBe(1);
    expect(avisos.enviarLembretePorEmail).toHaveBeenCalledWith("m@exemplo.com.br");
    await passar(80);
    expect(await lembrarConversasParadas()).toBe(0);
    expect(meta.enviarTemplateWhatsApp).not.toHaveBeenCalled();
  });

  it("mensagem que ficou sem resposta é respondida pelo cron", async () => {
    await registrada("quero ser parceiro");
    await passar(1);
    await lembrarConversasParadas();
    expect(enviadas()).toHaveLength(1);
    await lembrarConversasParadas();
    expect(enviadas()).toHaveLength(1);
  });

  it("turno que quebra no meio: a pessoa recebe resposta, e a equipe assume", async () => {
    await mandaEProcessa("quero ser parceiro", { produtos: ["CGI"] });
    quebra.link = true;
    await mandaEProcessa("pelo link", { canal: "link" });
    quebra.link = false;
    expect(enviadas().at(-1)).toContain("pessoa da equipe");
    expect(await conversa()).toMatchObject({
      situacao: "humano",
      humanoMotivo: "Falha no atendimento automático",
      processandoAte: null,
    });
    expect(avisos.avisarEquipe).toHaveBeenCalledTimes(1);
  });

  it("áudio sem transcrição e áudio transcrito, como a caixa grava", async () => {
    await mandaEProcessa("quero ser parceiro");
    await mandaEProcessa("", {}, { eraAudio: true });
    expect(enviadas().at(-1)).toContain("Não consegui ouvir o áudio");
    ia.interpretarMensagem.mockResolvedValueOnce(ler({ produtos: ["CGI"] }));
    const r = await registrada("garantia de imóvel", { eraAudio: true });
    await processarConversaParceiro(r.conversaId, r.mensagemId);
    expect(ia.interpretarMensagem.mock.lastCall![0].mensagem).toBe("garantia de imóvel");
  });

  it("o erro que vai para o log não leva dado de ninguém", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    await registrada("quero ser parceiro 529.982.247-25").then(async (r) => {
      ia.interpretarMensagem.mockReset().mockRejectedValueOnce(new Error("params: 529.982.247-25 m@exemplo.com.br"));
      await processarConversaParceiro(r.conversaId, r.mensagemId);
    });
    expect(erro).toHaveBeenCalled();
    expect(JSON.stringify(erro.mock.calls)).not.toMatch(/529|exemplo/);
  });
});
