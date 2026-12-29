import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O caminho inteiro do áudio com a voz do Gabriel, com a IA, o banco e o Meta
// de mentira: a cobrança do código, a ordem em que tudo sai e o que acontece
// quando algo falha no meio.

const f = vi.hoisted(() => ({
  respostas: [] as Record<string, unknown>[],
  contextos: [] as string[],
  enviadas: [] as { tipo: "texto" | "audio"; conteudo: string; clientId: string }[],
  msgs: [] as Record<string, unknown>[],
  sobeMidia: true,
  jaMandou: false,
  metaAceitaVoz: true,
  acao: "ligado",
  completo: false,
  pausas: [] as string[],
  aoGravar: null as null | (() => void),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ia/conversa", () => ({
  gerarJson: async (p: { contexto: string[] }) => {
    f.contextos.push(p.contexto.join("\n\n"));
    const r = f.respostas.shift();
    if (!r) throw new Error("sem resposta preparada");
    return JSON.stringify(r);
  },
}));
const LEAD = { id: "l1", nome: "Marcos Lima", status: "conversa_inicial", produto: "CGI", whatsapp: "+5562999990000", valorCreditoCentavos: 18_000_000, valorImovelCentavos: 45_000_000 };
const DONO = { id: "u1", nome: "Gabriel Meirelles", email: "x@x" };
vi.mock("@/lib/db", async () => {
  const s = await import("../db/schema");
  const linhas = (t: unknown) => (t === s.leads ? [LEAD] : t === s.users ? [DONO] : []);
  const consulta = (t?: unknown): unknown =>
    new Proxy(
      {},
      {
        get: (_o, k) =>
          k === "then" ? (ok: (v: unknown) => void) => ok(linhas(t)) : k === "from" ? (x: unknown) => consulta(x) : () => consulta(t),
      },
    );
  return { db: { select: () => consulta(), execute: async () => [] } };
});
vi.mock("@/lib/whatsapp/inbox/numeros", () => ({ numerosMonitorados: () => [{ id: "n1", rotulo: "Gabriel" }] }));
vi.mock("@/lib/whatsapp/inbox/ficha", () => ({ autorDoNumero: async () => "u1" }));
vi.mock("@/lib/notifications/email", () => ({ sendAlertaHeloisaEmail: async () => {} }));
vi.mock("@/lib/whatsapp/bloqueio", () => ({ bloquearContato: async () => {}, contatoBloqueado: async () => false }));
vi.mock("@/lib/whatsapp/alertas", () => ({ avisarSeDocumentosCompletos: async () => f.completo, registrarNaoDeclaraIr: async () => {} }));
vi.mock("@/lib/portal/token", () => ({ generatePortalToken: async () => ({ token: "t" }), portalUrl: () => "https://crm.credios.com.br/portal/t" }));
vi.mock("@/lib/documentos/leitura", () => ({
  leiturasDosArquivos: async () => [],
  lerDocumentosPendentes: async () => 0,
  situacaoDocumentos: async () => ({ itens: [], faltando: [], completo: f.completo, algumRecebido: f.completo }),
}));
vi.mock("@/lib/whatsapp/assistente/arquivos", () => ({ caminhoNaFicha: () => "", levarArquivosParaFicha: async () => {} }));
vi.mock("@/lib/whatsapp/assistente/estado", () => ({
  assistenteDisponivel: () => true,
  estadoDaConversa: async () => ({ acao: f.acao, em: new Date(0), leadId: "l1", orientacao: "" }),
  estadosDoAssistente: async () => [],
  pausarAssistente: async (_n: string, _c: string, motivo: string) => {
    f.pausas.push(motivo);
    f.acao = "pausado";
    return null;
  },
}));
vi.mock("@/lib/whatsapp/assistente/contexto", async (original) => ({
  ...(await original<object>()),
  mensagensDaConversa: async () => [...f.msgs],
  montarContexto: async (p: { audio?: string }) => ({ texto: `ctx áudio=${p.audio}`, cfg: {}, permitidos: { reais: [], percentuais: [], links: [] } }),
}));
vi.mock("@/lib/whatsapp/audios/servidor", () => ({
  jaMandouAudio: async () => f.jaMandou,
  vozLigada: () => true,
  subirAudio: async () => (f.sobeMidia ? "midia1" : null),
}));
vi.mock("@/lib/whatsapp/inbox/enviar", () => ({
  marcarResolvida: async () => {},
  responderPeloProprioNumero: async (p: { texto: string; clientId: string; voz?: { mediaId: string; antes?: () => Promise<boolean> } }) => {
    if (p.voz) {
      f.aoGravar?.();
      if (!((await p.voz.antes?.()) ?? true)) return { ok: false, status: 409, erro: "mudou" };
      if (!f.metaAceitaVoz) return { ok: false, status: 502, erro: "recusou" };
    }
    f.enviadas.push({ tipo: p.voz ? "audio" : "texto", conteudo: p.voz ? "como_funciona" : p.texto, clientId: p.clientId });
    f.msgs.push(msg(`s${f.enviadas.length}`, false, p.texto, { clientId: p.clientId, audio: !!p.voz }));
    return { ok: true };
  },
}));

import { conversarComHeloisa } from "@/lib/whatsapp/heloisa";
import { responderComoConsultor } from "@/lib/whatsapp/assistente/responder";
import { idDaResposta } from "@/lib/whatsapp/assistente/regras";

const AGORA = new Date("2026-12-28T17:00:00Z"); // 14h em Brasília
const msg = (id: string, entrada: boolean, conteudo: string, o: Record<string, unknown> = {}) => ({
  id, entrada, conteudo, ecoada: false, arquivo: null, clientId: null, naoSaiu: false, audio: false, saindo: false, em: new Date(Date.now()), ...o,
});
const turno = (o: Record<string, unknown>) => ({
  resposta: "", documentos: "nao", simular_credito_reais: null, nao_declara_ir: false, fora_da_lista: [], em_aberto: "", audio: false, silenciar: false, parar: "nao", nota: "", ...o,
});
const conversa = (...ultimas: string[]) => {
  f.msgs = [
    msg("a", true, "É para quitar dívidas"),
    msg("b", false, "Entendi. Que parcela ficaria boa para você?"),
    msg("c", true, "uns 3 mil"),
    msg("d", false, "Certo."),
    ...ultimas.map((t, i) => msg(`u${i}`, true, t)),
  ];
};
const responder = async () => {
  const p = responderComoConsultor({ numero: "n1", chave: "99990000" });
  await vi.advanceTimersByTimeAsync(120_000);
  return p;
};
const saiu = () => f.enviadas.map((e) => `${e.tipo}: ${e.conteudo}`);

beforeEach(() => {
  vi.useFakeTimers({ now: AGORA });
  Object.assign(f, { respostas: [], contextos: [], enviadas: [], msgs: [], sobeMidia: true, jaMandou: false, metaAceitaVoz: true, acao: "ligado", completo: false, pausas: [], aoGravar: null });
});
afterEach(() => vi.useRealTimers());

describe("no número do Gabriel", () => {
  const BOA = turno({ resposta: "Certo, no nome dos dois ela assina junto. Já viu isso com algum banco?" });
  const DELE = "A casa é minha e da minha esposa";

  it("sai o texto, o áudio e, por último, a pergunta, mesmo sem a IA marcar", async () => {
    conversa(DELE);
    f.respostas = [BOA];
    await responder();
    expect(f.contextos[0]).toContain("áudio=vai");
    expect(saiu()).toEqual(["texto: Certo, no nome dos dois ela assina junto.", "audio: como_funciona", "texto: Já viu isso com algum banco?"]);
    expect(f.enviadas.map((e) => e.clientId)).toEqual([idDaResposta("u0"), idDaResposta("u0", "audio"), idDaResposta("u0", "depois")]);
  });

  it("ele perguntou outra coisa: o áudio só sai se quem escreve quiser", async () => {
    conversa("Aceita casa no nome dos dois?");
    f.respostas = [BOA];
    await responder();
    expect(saiu()).toEqual([`texto: ${String(BOA.resposta)}`]);
    Object.assign(f, { enviadas: [], respostas: [{ ...BOA, audio: true }] });
    conversa("Aceita casa no nome dos dois?");
    await responder();
    expect(saiu()[1]).toBe("audio: como_funciona");
  });

  it("uma vez por cliente: depois, só texto", async () => {
    conversa(DELE);
    f.jaMandou = true;
    f.respostas = [{ ...BOA, audio: true }];
    await responder();
    expect(f.contextos[0]).toContain("áudio=nao");
    expect(saiu()).toEqual([`texto: ${String(BOA.resposta)}`]);
  });

  it("o WhatsApp não aceitou o arquivo: a resposta já nasce toda em texto", async () => {
    conversa(DELE);
    f.sobeMidia = false;
    f.respostas = [BOA];
    await responder();
    expect(f.contextos[0]).toContain("áudio=nao");
    expect(saiu()).toEqual([`texto: ${String(BOA.resposta)}`]);
    expect(f.pausas).toEqual([]);
  });

  it("resposta só com áudio que não saiu: para e a conversa volta para ele", async () => {
    conversa("Como funciona?");
    f.metaAceitaVoz = false;
    f.respostas = [turno({})];
    await responder();
    expect(saiu()).toEqual([]);
    expect(f.pausas).toEqual(["envio_falhou"]);
  });

  it("ele escreveu enquanto o áudio gravava: o áudio não sai, nem a pergunta", async () => {
    conversa(DELE);
    f.aoGravar = () => { f.acao = "pausado"; };
    f.respostas = [BOA];
    await responder();
    expect(saiu()).toEqual(["texto: Certo, no nome dos dois ela assina junto."]);
    expect(f.pausas).toEqual([]);
  });

  it("o cliente escreveu durante o áudio: a pergunta fica para a próxima resposta", async () => {
    conversa(DELE);
    f.aoGravar = () => { f.msgs.push(msg("nova", true, "E qual o prazo?")); };
    f.respostas = [BOA];
    await responder();
    expect(saiu()).toEqual(["texto: Certo, no nome dos dois ela assina junto.", "audio: como_funciona"]);
  });

  it("documentação completa: ela conta o que vem agora, sem áudio, e segue na conversa", async () => {
    conversa("Segue o último");
    f.completo = true;
    f.respostas = [turno({ resposta: "Chegou tudo, obrigado! Com isso o pedido já pode ir aos bancos." })];
    const r = await responder();
    expect(saiu()).toEqual(["texto: Chegou tudo, obrigado! Com isso o pedido já pode ir aos bancos."]);
    expect(f.pausas).toEqual([]);
    expect(r).toEqual({ preAnalise: "l1" });
  });

  it("o link sai em outra mensagem, depois da resposta", async () => {
    conversa("Pode mandar o link. E o que acontece depois que eu mandar tudo?");
    const resposta =
      "Eu confiro o que chegou e levo o seu pedido às instituições que combinam com o caso. Com a documentação completa, a aprovação sai em uns 7 dias corridos, em média, e você compara o que vier.";
    f.respostas = [turno({ resposta, documentos: "link" })];
    await responder();
    expect(f.enviadas.map((e) => e.tipo)).toEqual(["texto", "texto", "audio"]);
    expect(f.enviadas[0]!.conteudo).toBe(resposta);
    expect(f.enviadas[1]!.conteudo).toContain("https://crm.credios.com.br/portal/t");
    expect(f.enviadas[1]!.clientId).toBe(idDaResposta("u0", "link"));
  });

  it("com o primeiro link vai o áudio que conta como funciona; depois, não", async () => {
    conversa("o que eu preciso mandar?");
    f.respostas = [turno({ resposta: "São os seus e os da casa.", documentos: "link" })];
    await responder();
    expect(f.enviadas.map((e) => e.tipo)).toEqual(["texto", "audio"]);
    expect(f.enviadas[0]!.conteudo).toContain("/portal/");

    // Ele pede o link outra vez: só o link.
    f.jaMandou = true;
    f.msgs.push(msg("v", true, "me manda o link de novo"));
    f.respostas = [turno({ resposta: "Claro.", documentos: "link" })];
    await responder();
    expect(f.enviadas.map((e) => e.tipo)).toEqual(["texto", "audio", "texto"]);
  });
});

describe("com a Heloísa do atendimento por IA", () => {
  const mensagens = [
    { role: "user", content: "Certo" },
    { role: "assistant", content: "Para que você vai usar o crédito?" },
    { role: "user", content: "quitar cartão" },
  ] as never;
  const conversarCom = (o: object) => conversarComHeloisa(LEAD as never, mensagens, o as never);

  it("fala com o prompt próprio e sabe do áudio quando ele cabe", async () => {
    f.respostas = [{ resposta: "Entendi. O imóvel está no seu nome?", audio: true }];
    const t = await conversarCom({ piloto: true, audio: "pode" });
    expect(t.audio).toBe(true);
    expect(f.contextos[0]).toContain("Áudio disponível");
  });

  it("resposta vazia sem nada no lugar: escreve de novo", async () => {
    f.respostas = [{ resposta: "" }, { resposta: "O imóvel está no seu nome?" }];
    expect((await conversarCom({ piloto: true })).resposta).toBe("O imóvel está no seu nome?");
  });

  it("contato já combinado: repetir a hora não é promessa nova", async () => {
    const resposta = "O Gabriel fala com você hoje às 10h30, por aqui mesmo.";
    f.respostas = [{ resposta }];
    expect((await conversarCom({ piloto: true, contatoCombinado: "hoje às 10h30" })).resposta).toBe(resposta);
    expect(f.contextos).toHaveLength(1);
  });

  it("fora do atendimento por IA não há áudio nenhum", async () => {
    f.respostas = [{ resposta: "Entendi. O imóvel está no seu nome?", audio: true }];
    expect((await conversarCom({})).audio).toBe(false);
    expect(f.contextos[0]).not.toContain("Áudio");
  });
});
