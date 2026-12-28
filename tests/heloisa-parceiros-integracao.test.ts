import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A costura da Heloísa dos parceiros com o webhook, a rota de devolver, o cron e
// o endereço ?c=. O módulo aqui é simulado; com o banco de verdade, ver
// heloisa-parceiros-caixa.test.ts.

vi.mock("server-only", () => ({}));
const tarefas = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (t: () => unknown) => void tarefas.push(Promise.resolve().then(t)),
}));

const passos = vi.hoisted(() => [] as string[]);
const modulo = vi.hoisted(() => ({
  registrarEntradaParceiro: vi.fn(),
  processarConversaParceiro: vi.fn(),
  devolverConversaParceiro: vi.fn(),
  lembrarConversasParadas: vi.fn(),
  ETAPA_CONVERSA_LABEL: {},
  SITUACAO_CONVERSA_LABEL: {},
}));
vi.mock("@/lib/whatsapp/parceiros", () => modulo);
const responder = vi.hoisted(() => ({
  msgNaoIdentificado: vi.fn(() => "texto padrão"),
  processarConversa: vi.fn(),
  registrarEntrada: vi.fn(),
  registrarEntregaStatus: vi.fn(async () => true),
  registrarFalhaEntrega: vi.fn(),
}));
vi.mock("@/lib/whatsapp/responder", () => responder);
const avulsas = vi.hoisted(() => ({
  registrarAcompanhada: vi.fn(async () => {}),
  registrarAvulsaRecebida: vi.fn(),
  registrarEntregaAvulsa: vi.fn(async () => true),
  responderNaoIdentificadoSePreciso: vi.fn(),
}));
vi.mock("@/lib/whatsapp/inbox/avulsas", () => avulsas);
const meta = vi.hoisted(() => ({ marcarLidaEDigitando: vi.fn(async () => {}) }));
vi.mock("@/lib/whatsapp/meta", () => meta);
vi.mock("@/lib/whatsapp/bloqueio", () => ({ bloquearContato: vi.fn(), contatoBloqueado: vi.fn(async () => false) }));
vi.mock("@/lib/whatsapp/transcrever", () => ({ transcreverAudioWhatsapp: vi.fn(async () => "áudio transcrito") }));
vi.mock("@/lib/notifications/aviso-lead-consultor", () => ({ ehNumeroDaEquipe: vi.fn(async () => false) }));
const preAnalise = vi.hoisted(() => ({ preAnaliseAutomatica: vi.fn(async () => {}) }));
vi.mock("@/lib/pre-analise/gerar", () => preAnalise);
vi.mock("@/lib/parceiros/cadastro", () => ({
  erroSemDados: (e: { code?: string; name?: string }) => e.code ?? e.name ?? "erro",
}));
const acesso = vi.hoisted(() => ({ adminDaCaixa: vi.fn(), SEM_CACHE: {} }));
vi.mock("@/lib/whatsapp/inbox/acesso", () => acesso);
const consultas = vi.hoisted(() => ({
  listarConversas: vi.fn(),
  contarEsperandoPorNumero: vi.fn(async () => ({ porNumero: {} })),
}));
vi.mock("@/lib/whatsapp/inbox/consultas", () => consultas);
const audit = vi.hoisted(() => ({ logAction: vi.fn(async () => {}), extractRequestMeta: vi.fn(() => ({})) }));
vi.mock("@/lib/audit", () => audit);
vi.mock("@/lib/auth/get-app-user", () => ({
  requireAppUser: vi.fn(async () => ({ id: "u1", nome: "Admin", email: "a@exemplo.com.br", perfil: "admin", ativo: true })),
  getAppUser: vi.fn(async () => ({ id: "u1", nome: "Admin", email: "a@exemplo.com.br", perfil: "admin", ativo: true })),
}));
vi.mock("@/components/whatsapp-inbox/caixa-whatsapp", () => ({ CaixaWhatsapp: () => null }));

import CaixaPage from "@/app/(app)/admin/whatsapp/page";
import { POST as devolver } from "@/app/api/admin/whatsapp/conversas/[chave]/devolver/route";
import { GET as cron } from "@/app/api/cron/heloisa-parceiros/route";
import { POST as webhook } from "@/app/api/whatsapp/webhook/route";

const CLIENTE = "5547988880001";
const PARCEIRO = "5547988880002";

const msg = (from: string, id: string, body = "oi") => ({ from, id, type: "text", text: { body } });
const chegou = (messages: unknown[], numero = "20000000002") =>
  new NextRequest("https://crm.test/api/whatsapp/webhook", {
    method: "POST",
    body: JSON.stringify({
      entry: [
        { changes: [{ value: { messages, metadata: { phone_number_id: numero } } }] },
      ],
    }),
  });

/** Manda o webhook e deixa os 8 segundos do agrupamento passarem. */
async function manda(messages: unknown[], numero?: string) {
  const r = await webhook(chegou(messages, numero));
  expect(r.status).toBe(200);
  await vi.advanceTimersByTimeAsync(9_000);
}
const acabou = () => Promise.all(tarefas);

const daParceria = (id = "m1") => ({ tipo: "registrada", conversaId: "c1", mensagemId: id });

beforeEach(() => {
  vi.useFakeTimers();
  vi.unstubAllEnvs();
  vi.stubEnv("WHATSAPP_APP_SECRET", "");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "20000000002");
  vi.stubEnv("WHATSAPP_NUMEROS_MONITORADOS", "10000000001:Rodrigo");
  tarefas.length = 0;
  passos.length = 0;
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  modulo.registrarEntradaParceiro.mockReset().mockImplementation(async (m: { telefone: string; wamid?: string }) => {
    passos.push("parceiro?");
    return m.telefone === PARCEIRO ? daParceria(m.wamid) : { tipo: "nao_e_parceiro" };
  });
  modulo.processarConversaParceiro.mockReset().mockImplementation(async () => void passos.push("responde parceiro"));
  responder.registrarEntrada.mockReset().mockImplementation(async () => {
    passos.push("registra cliente");
    return { tipo: "registrada", leadId: "l1", interacaoId: "i1" };
  });
  responder.processarConversa.mockReset().mockImplementation(async () => {
    passos.push("responde cliente");
    return null;
  });
  avulsas.registrarAvulsaRecebida.mockReset().mockResolvedValue({ nova: true, chave: "88880001" });
});

describe("webhook: cliente e número sem cadastro seguem como antes", () => {
  it("cliente: registra, marca como lida e responde uma vez", async () => {
    await manda([msg(CLIENTE, "w1"), msg(CLIENTE, "w2")]);
    await acabou();
    expect(passos).toEqual(["parceiro?", "registra cliente", "parceiro?", "registra cliente", "responde cliente"]);
    expect(responder.registrarEntrada).toHaveBeenCalledWith(CLIENTE, {
      texto: "oi",
      wamid: "w1",
      eraAudio: false,
      midia: undefined,
    });
    expect(meta.marcarLidaEDigitando).toHaveBeenCalledTimes(2);
    expect(modulo.processarConversaParceiro).not.toHaveBeenCalled();
  });

  it("sem cadastro: grava e manda a resposta padrão, sem esperar", async () => {
    responder.registrarEntrada.mockResolvedValue({ tipo: "sem_lead" });
    await webhook(chegou([msg(CLIENTE, "w1")]));
    await acabou();
    expect(avulsas.registrarAvulsaRecebida).toHaveBeenCalledTimes(1);
    expect(avulsas.responderNaoIdentificadoSePreciso).toHaveBeenCalledWith(CLIENTE, "88880001", "texto padrão");
    expect(meta.marcarLidaEDigitando).not.toHaveBeenCalled();
  });

  it("número acompanhado: só grava, a Heloísa dos parceiros nem é consultada", async () => {
    await manda([msg(PARCEIRO, "w1", "quero ser parceiro")], "10000000001");
    await acabou();
    expect(avulsas.registrarAcompanhada).toHaveBeenCalledTimes(1);
    expect(modulo.registrarEntradaParceiro).not.toHaveBeenCalled();
  });
});

describe("webhook: parceiro", () => {
  it("espera, junta as mensagens e responde a partir da última; o fluxo de cliente não roda", async () => {
    await webhook(chegou([msg(PARCEIRO, "w1"), msg(PARCEIRO, "w2")]));
    await vi.advanceTimersByTimeAsync(7_000);
    expect(modulo.processarConversaParceiro).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    await acabou();
    expect(modulo.processarConversaParceiro.mock.calls).toEqual([["c1", "w2"]]);
    expect(meta.marcarLidaEDigitando).toHaveBeenCalledTimes(2);
    expect(responder.registrarEntrada).not.toHaveBeenCalled();
    expect(avulsas.registrarAvulsaRecebida).not.toHaveBeenCalled();
  });

  it("mensagem ignorada (reentrega, equipe, pediu para parar): nada acontece", async () => {
    modulo.registrarEntradaParceiro.mockResolvedValue({ tipo: "ignorada" });
    await manda([msg(PARCEIRO, "w1")]);
    await acabou();
    expect(meta.marcarLidaEDigitando).not.toHaveBeenCalled();
    expect(responder.registrarEntrada).not.toHaveBeenCalled();
    expect(modulo.processarConversaParceiro).not.toHaveBeenCalled();
  });

  it("parceiro demorado não segura o cliente, nem o contrário", async () => {
    let soltar = () => {};
    modulo.processarConversaParceiro.mockImplementation(() => new Promise<void>((ok) => (soltar = ok)));
    responder.processarConversa.mockResolvedValue({ preAnalise: "l1" });
    await manda([msg(PARCEIRO, "w1"), msg(CLIENTE, "w2")]);
    expect(responder.processarConversa).toHaveBeenCalledTimes(1);
    expect(preAnalise.preAnaliseAutomatica).toHaveBeenCalledWith("l1");
    soltar();
    await acabou();

    let soltarCliente = () => {};
    responder.processarConversa.mockImplementation(() => new Promise((ok) => (soltarCliente = () => ok(null))));
    modulo.processarConversaParceiro.mockReset().mockResolvedValue(undefined);
    await manda([msg(CLIENTE, "w3"), msg(PARCEIRO, "w4")]);
    expect(modulo.processarConversaParceiro).toHaveBeenCalledTimes(1);
    soltarCliente();
    await acabou();
  });

  it("falha ao registrar: a mensagem segue o caminho de sempre", async () => {
    modulo.registrarEntradaParceiro.mockRejectedValue(new Error("params: 529.982.247-25"));
    await manda([msg(CLIENTE, "w1")]);
    await acabou();
    expect(responder.processarConversa).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("529");
  });

  it("falha ao responder o parceiro não derruba o cliente", async () => {
    modulo.processarConversaParceiro.mockRejectedValue(new Error("params: 529.982.247-25"));
    await manda([msg(PARCEIRO, "w1"), msg(CLIENTE, "w2")]);
    await acabou();
    expect(responder.processarConversa).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("529");
  });

  it("o log do recebimento não leva o conteúdo nem o telefone inteiro", async () => {
    await manda([msg(PARCEIRO, "w1", "meu CPF é 529.982.247-25, m@exemplo.com.br")]);
    await acabou();
    const log = JSON.stringify(vi.mocked(console.log).mock.calls);
    expect(log).toContain("final 0002");
    expect(log).not.toMatch(/529|exemplo|5547/);
  });
});

describe("devolver para a Heloísa", () => {
  const pede = (chave: string) =>
    devolver(new NextRequest("https://crm.test/x", { method: "POST" }), { params: Promise.resolve({ chave }) });
  const conversa = (situacao: string) => ({
    conversas: [{ parceiro: { conversaId: "c1", parceiroId: null, situacao } }],
  });
  beforeEach(() => acesso.adminDaCaixa.mockResolvedValue({ user: { id: "u1" } }));

  it("só admin", async () => {
    acesso.adminDaCaixa.mockResolvedValue({ resposta: new Response(null, { status: 403 }) });
    expect((await pede("88880002")).status).toBe(403);
    expect(consultas.listarConversas).not.toHaveBeenCalled();
  });

  it("com a equipe: devolve e registra na auditoria", async () => {
    consultas.listarConversas.mockResolvedValue(conversa("humano"));
    expect((await pede("88880002")).status).toBe(200);
    expect(modulo.devolverConversaParceiro).toHaveBeenCalledWith("c1");
    await acabou();
    expect(audit.logAction).toHaveBeenCalledWith(
      null,
      "u1",
      "whatsapp_conversa_devolvida",
      "whatsapp_conversa",
      null,
      { chave: "88880002", conversaId: "c1", parceiroId: null },
      {},
    );
  });

  it.each(["ativa", "parou", "concluida"])("%s: não muda nada", async (situacao) => {
    consultas.listarConversas.mockResolvedValue(conversa(situacao));
    expect((await pede("88880002")).status).toBe(409);
    expect(modulo.devolverConversaParceiro).not.toHaveBeenCalled();
  });

  it("conversa que não existe, não é de parceiro ou chave inválida: 404", async () => {
    consultas.listarConversas.mockResolvedValueOnce({ conversas: [] });
    expect((await pede("88880002")).status).toBe(404);
    consultas.listarConversas.mockResolvedValueOnce({ conversas: [{ parceiro: null }] });
    expect((await pede("88880002")).status).toBe(404);
    expect((await pede("abc")).status).toBe(404);
    expect(modulo.devolverConversaParceiro).not.toHaveBeenCalled();
  });
});

describe("cron de hora em hora", () => {
  const chama = (segredo?: string) =>
    cron(
      new NextRequest("https://crm.test/api/cron/heloisa-parceiros", {
        headers: segredo ? { authorization: `Bearer ${segredo}` } : {},
      }),
    );

  it("em produção, só com o segredo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CRON_SECRET", "segredo");
    modulo.lembrarConversasParadas.mockResolvedValue(3);
    expect((await chama()).status).toBe(401);
    expect((await chama("outro")).status).toBe(401);
    expect(modulo.lembrarConversasParadas).not.toHaveBeenCalled();
    expect(await (await chama("segredo")).json()).toEqual({ ok: true, enviados: 3 });
  });
});

describe("/admin/whatsapp?c=", () => {
  beforeEach(() => consultas.listarConversas.mockResolvedValue({ conversas: [] }));
  const abre = async (c?: string | string[]) => {
    const tela = (await CaixaPage({ searchParams: Promise.resolve({ c }) })) as React.ReactElement;
    const achar = (n: unknown): Record<string, unknown> | null => {
      if (Array.isArray(n)) return n.map(achar).find(Boolean) ?? null;
      const props = (n as React.ReactElement<Record<string, unknown>> | null)?.props;
      if (!props) return null;
      return "chaveInicial" in props ? props : achar(props.children);
    };
    return achar(tela)!.chaveInicial;
  };

  it("abre a conversa da chave; qualquer outra coisa abre a lista", async () => {
    expect(await abre("88880002")).toBe("88880002");
    for (const c of [undefined, "", "8888000", "888800021", "8888000a", ["88880002", "1"]]) {
      expect(await abre(c)).toBeNull();
    }
  });
});
