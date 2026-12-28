import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Link de simulação do síndico na ficha: quem pode mexer, o que fica no
// histórico (nunca o endereço) e a mensagem pronta para o WhatsApp.

const getAppUser = vi.fn();
const lead = vi.fn();
const gravarEvento = vi.fn();
const logAction = vi.fn();
const linkDoLead = vi.fn();
const salvarLink = vi.fn();
const desativarLink = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (tarefa: () => unknown) => void tarefa(),
}));
vi.mock("@/lib/auth/get-app-user", () => ({ getAppUser }));
vi.mock("@/lib/audit", () => ({ logAction, extractRequestMeta: () => ({}) }));
vi.mock("@/lib/condominio/link", () => ({ linkDoLead, salvarLink, desativarLink }));
vi.mock("@/lib/simulador/config", () => ({
  getSimulacaoCondominioConfig: async () => ({ valorMinimo: 20_000, valorMaximo: 20_000_000 }),
}));
vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({ from: () => ({ leftJoin: () => ({ where: () => ({ limit: lead }) }) }) }),
    insert: () => ({ values: gravarEvento }),
  },
}));

const { GET, POST, DELETE } = await import("@/app/api/leads/[id]/link-condominio/route");
const { mensagemParaSindico } = await import("@/components/leads/lead-condominio-link-card");
const { lerTaxa } = await import("@/components/leads/lead-condominio-link-dialog");
const { eventoPermitido } = await import("@/lib/mcp/regras");
const { rotuloDaAcao } = await import("@/components/audit/acoes-rotulo");

const LEAD = "aaaaaaaa-0000-4000-8000-000000000001";
const TOKEN = "AbCdEfGhIjKlMnOpQrStUv";
const link = {
  url: `https://crm.credios.com.br/condominio/${TOKEN}`,
  condicoes: { prazos: [{ meses: 12, taxaAm: 2.7 }] },
  valorInicialCentavos: 45_000_000,
  geradaEm: "2026-12-28",
  validaAte: "2027-02-26",
  vencido: false,
  acessos: 0,
  ultimoAcessoEm: null,
};
const condominio = { id: LEAD, consultorId: "u1", produto: "CONDOMINIO", encerrado: false };
const corpo = { prazos: [{ meses: 12, taxaAm: 2.7 }], valorInicialCentavos: 45_000_000 };

const ctx = { params: Promise.resolve({ id: LEAD }) };
const pedido = (body?: unknown) =>
  new Request("http://localhost/api/leads/x/link-condominio", {
    method: "POST",
    body: JSON.stringify(body ?? corpo),
  }) as unknown as NextRequest;

beforeEach(() => {
  vi.clearAllMocks();
  getAppUser.mockResolvedValue({ id: "u1", perfil: "consultor", ativo: true });
  lead.mockResolvedValue([condominio]);
  gravarEvento.mockResolvedValue(undefined);
  salvarLink.mockResolvedValue({ link, novo: true });
  linkDoLead.mockResolvedValue(link);
  desativarLink.mockResolvedValue(true);
});

describe("quem pode mexer no link", () => {
  const todos = async () => [
    (await GET(pedido(), ctx)).status,
    (await POST(pedido(), ctx)).status,
    (await DELETE(pedido(), ctx)).status,
  ];
  const nadaMudou = () => {
    expect(salvarLink).not.toHaveBeenCalled();
    expect(desativarLink).not.toHaveBeenCalled();
    expect(linkDoLead).not.toHaveBeenCalled();
  };

  it("sem sessão: 401", async () => {
    getAppUser.mockResolvedValue(null);
    expect(await todos()).toEqual([401, 401, 401]);
    nadaMudou();
  });

  it("marketing e consultor de outro lead: 403", async () => {
    getAppUser.mockResolvedValue({ id: "u3", perfil: "marketing", ativo: true });
    expect(await todos()).toEqual([403, 403, 403]);
    getAppUser.mockResolvedValue({ id: "u2", perfil: "consultor", ativo: true });
    expect(await todos()).toEqual([403, 403, 403]);
    nadaMudou();
  });

  it("lead que não existe: 404; lead que não é de condomínio: 422", async () => {
    lead.mockResolvedValue([]);
    expect(await todos()).toEqual([404, 404, 404]);
    lead.mockResolvedValue([{ ...condominio, produto: "CGI" }]);
    expect(await todos()).toEqual([422, 422, 422]);
    nadaMudou();
  });

  it("id malformado: 404, sem ir ao banco", async () => {
    const res = await POST(pedido(), { params: Promise.resolve({ id: "l1" }) });
    expect(res.status).toBe(404);
    expect(lead).not.toHaveBeenCalled();
    nadaMudou();
  });

  it("lead encerrado: vê e desativa o link que existe, mas não gera outro", async () => {
    lead.mockResolvedValue([{ ...condominio, encerrado: true }]);
    expect(await todos()).toEqual([200, 422, 200]);
    expect(salvarLink).not.toHaveBeenCalled();
  });
});

describe("gerar e mudar as taxas", () => {
  it("valor inicial fora da faixa da página: 400, com a faixa no aviso", async () => {
    for (const valorInicialCentavos of [100, 2_000_000_100]) {
      const res = await POST(pedido({ ...corpo, valorInicialCentavos }), ctx);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/entre R\$\s20\.000 e R\$\s20\.000\.000/);
    }
    expect(salvarLink).not.toHaveBeenCalled();
    expect((await POST(pedido({ ...corpo, valorInicialCentavos: null }), ctx)).status).toBe(200);
  });

  it("devolve o link e grava taxas, valor e validade, nunca o endereço", async () => {
    const res = await POST(pedido(), ctx);
    expect(await res.json()).toEqual({ link, novo: true });
    expect(salvarLink).toHaveBeenCalledWith({
      leadId: LEAD,
      condicoes: { prazos: corpo.prazos },
      valorInicialCentavos: 45_000_000,
      userId: "u1",
    });

    const dados = {
      gerada_em: "2026-12-28",
      valida_ate: "2027-02-26",
      valor_inicial: 450_000,
      prazos: [{ meses: 12, taxa_am: 2.7 }],
    };
    const evento = gravarEvento.mock.calls[0]![0];
    expect(evento).toMatchObject({ leadId: LEAD, autorId: "u1", tipo: "evento_sistema" });
    expect(evento.metadata).toEqual({ kind: "link_condominio_gerado", ...dados });
    expect(evento.conteudo).toContain("válido até 26/02/2027");
    expect(logAction.mock.calls[0]!.slice(1, 6)).toEqual([
      "u1", "link_condominio_gerado", "lead", LEAD, dados,
    ]);

    const gravado = JSON.stringify([evento, logAction.mock.calls]);
    expect(gravado).not.toContain(TOKEN);
    expect(gravado).not.toContain("/condominio/");
    expect(gravado).not.toMatch(/iof/i);
  });

  it("link que já existia: registra como mudança de taxas", async () => {
    salvarLink.mockResolvedValue({ link, novo: false });
    await POST(pedido(), ctx);
    expect(gravarEvento.mock.calls[0]![0].metadata.kind).toBe("link_condominio_atualizado");
    expect(logAction.mock.calls[0]![2]).toBe("link_condominio_atualizado");
  });

  it("falha ao gravar o histórico não esconde o link da equipe", async () => {
    const silencio = vi.spyOn(console, "error").mockImplementation(() => {});
    gravarEvento.mockRejectedValue(new Error("banco fora"));
    const res = await POST(pedido(), ctx);
    expect(res.status).toBe(200);
    expect((await res.json()).link.url).toBe(link.url);
    expect(logAction).toHaveBeenCalledOnce();
    silencio.mockRestore();
  });

  it("taxa fora do limite, prazo repetido ou nenhum prazo: 400 com o motivo", async () => {
    const recusa = async (prazos: unknown) => {
      const res = await POST(pedido({ prazos, valorInicialCentavos: null }), ctx);
      return [res.status, (await res.json()).error];
    };
    expect(await recusa([{ meses: 12, taxaAm: 12 }])).toEqual([400, "Taxa acima de 10% ao mês"]);
    expect(await recusa([])).toEqual([400, "Informe ao menos um prazo"]);
    expect(await recusa([{ meses: 12, taxaAm: 2 }, { meses: 12, taxaAm: 3 }])).toEqual([
      400, "Há prazos repetidos",
    ]);
    expect(salvarLink).not.toHaveBeenCalled();
  });
});

describe("desativar", () => {
  it("registra uma vez; repetir não é erro nem gera outro evento", async () => {
    expect(await (await DELETE(pedido(), ctx)).json()).toEqual({ link: null });
    expect(gravarEvento.mock.calls[0]![0].metadata).toEqual({ kind: "link_condominio_desativado" });

    desativarLink.mockResolvedValue(false);
    expect((await DELETE(pedido(), ctx)).status).toBe(200);
    expect(gravarEvento).toHaveBeenCalledOnce();
    expect(logAction).toHaveBeenCalledOnce();
  });
});

describe("registros", () => {
  it.each(["link_condominio_gerado", "link_condominio_atualizado", "link_condominio_desativado"])(
    "%s aparece no conector e tem rótulo próprio na auditoria",
    (kind) => {
      expect(eventoPermitido({ tipo: "evento_sistema", conteudo: "x", metadata: { kind } })).toBe(true);
      // Sem rótulo, a auditoria mostraria a chave ("Link condominio gerado").
      expect(rotuloDaAcao(kind)).toMatch(/condomínio$/);
    },
  );
});

describe("taxa digitada", () => {
  it("aceita vírgula e ponto; recusa vazio, zero e acima de 10%", () => {
    expect(lerTaxa("2,8")).toBe(2.8);
    expect(lerTaxa("2.75")).toBe(2.75);
    expect(lerTaxa("10")).toBe(10);
    for (const ruim of ["", ",", "0", "0,00", "10,01", "28"]) expect(lerTaxa(ruim)).toBeNull();
  });
});

describe("mensagem para o síndico", () => {
  const p = { condominio: "Edifício Mirante", sindico: "HELENA SOUZA", url: link.url, validaAte: "2027-02-26" };

  it("chama pelo primeiro nome, traz o link sozinho na linha e a validade", () => {
    const texto = mensagemParaSindico(p);
    expect(texto).toMatch(/^Olá, Helena! Tudo bem\?/);
    expect(texto.split("\n")).toContain(link.url);
    expect(texto).toContain("para o Edifício Mirante");
    expect(texto).toContain("até 26/02/2027");
  });

  it("sem o nome do síndico, cumprimenta do mesmo jeito", () => {
    expect(mensagemParaSindico({ ...p, sindico: null })).toMatch(/^Olá! Tudo bem\?/);
  });

  it("não fala em fundo, banco nem aprovação", () => {
    expect(mensagemParaSindico(p)).not.toMatch(/fundo|fidc|musashi|banco|financiador|aprova|isent/i);
  });
});
