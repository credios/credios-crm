import { beforeEach, describe, expect, it, vi } from "vitest";

// Emissão do contrato pela equipe e automática (28/12/2026): o mesmo núcleo, as
// mesmas travas. A automática não tem autor humano e não troca contrato de quem
// já assinou. Banco, contrato e e-mail são dublês: nada sai daqui.

const selects: unknown[][] = [];
const inseridos: Record<string, unknown>[] = [];
const gravados: Record<string, unknown>[] = [];

function chain(result: unknown) {
  const p = Promise.resolve(result);
  const proxy: unknown = new Proxy(function () {}, {
    get(_t, k) {
      if (k === "then") return p.then.bind(p);
      if (k === "values" || k === "set") {
        return (v: Record<string, unknown>) => {
          (k === "set" ? gravados : inseridos).push(v);
          return proxy;
        };
      }
      return () => proxy;
    },
    apply: () => proxy,
  });
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  db: {
    select: vi.fn(() => chain(selects.shift() ?? [])),
    insert: vi.fn(() => chain([])),
    update: vi.fn(() => chain([])),
  },
}));
const convidarParceiro = vi.fn<(...a: unknown[]) => Promise<{ ok: boolean; erro?: string }>>(async () => ({ ok: true }));
vi.mock("@/lib/portal-parceiro/conta", () => ({
  convidarParceiro,
  sincronizarEmailDeLogin: vi.fn(async () => ({ ok: true })),
}));
const garantirContratoPendente = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({ ok: true, id: "c1" }));
const situacaoContratual = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({ vigente: null, faltando: ["CGI"] }));
const contratoVigente = vi.fn(async () => null as unknown);
vi.mock("@/lib/portal-parceiro/contrato/servico", () => ({
  garantirContratoPendente,
  situacaoContratual,
  contratoVigente,
}));
const sendNovoContratoParceiroEmail = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({ ok: true }));
vi.mock("@/lib/portal-parceiro/email", () => ({ sendNovoContratoParceiroEmail }));

const { emitirContrato, emitirContratoAutomatico } = await import("@/lib/parceiros/emissao");

const PARCEIRO = {
  id: "p1",
  nome: "Ana Souza",
  empresa: null,
  cpfCnpj: "52998224725",
  email: "ana@example.com",
  whatsapp: "+5547999990000",
  status: "novo",
  portalAcesso: "sem_acesso",
  produtosHabilitados: ["CGI", "CONDOMINIO"],
  comissaoPadraoBps: null as number | null,
  comissaoCondominioBps: null as number | null,
  representanteNome: null,
  representanteCpf: null,
};
const AUTOR = { id: "u1", nome: "Rodrigo", podeMudarIdentidade: true };

beforeEach(() => {
  selects.length = inseridos.length = gravados.length = 0;
  vi.clearAllMocks();
});

describe("emissão automática (cadastro no portal e Heloísa)", () => {
  it("sem senha: contrato sem autor, origem gravada e convite com o contrato", async () => {
    selects.push([PARCEIRO], []);
    const r = await emitirContratoAutomatico("p1", "heloisa");
    expect(r).toEqual({ ok: true, contratoId: "c1", avisado: "convite" });
    expect(garantirContratoPendente).toHaveBeenCalledWith("p1", { criar: true, emitidoPor: null, origem: "heloisa" });
    expect(convidarParceiro).toHaveBeenCalledWith("p1", null, { contratoProdutos: ["CGI", "CONDOMINIO"] });
    expect(sendNovoContratoParceiroEmail).not.toHaveBeenCalled();
    expect(gravados[0]).toMatchObject({ status: "convidado_portal" });
    expect(gravados[0]).not.toHaveProperty("comissaoPadraoBps");
    expect(inseridos[0]).toMatchObject({
      autorId: null,
      conteudo:
        "Contrato emitido automaticamente pela conversa com a Heloísa: crédito com garantia de imóvel e crédito para condomínio.",
      metadata: { kind: "contrato_emitido", contratoId: "c1", origem: "heloisa" },
    });
  });

  it("quem já tem senha recebe o aviso de novo contrato, não outro convite", async () => {
    selects.push([{ ...PARCEIRO, status: "ativo", portalAcesso: "ativo" }], [{ senhaHash: "x" }]);
    contratoVigente.mockResolvedValueOnce({ id: "antigo" });
    situacaoContratual.mockResolvedValueOnce({ vigente: { id: "antigo" }, faltando: ["CONDOMINIO"] });
    expect(await emitirContratoAutomatico("p1", "autocadastro")).toMatchObject({ ok: true, avisado: "novo_contrato" });
    expect(convidarParceiro).not.toHaveBeenCalled();
    expect(sendNovoContratoParceiroEmail).toHaveBeenCalledWith(expect.objectContaining({ novaVersao: true }));
    expect(gravados[0]).not.toHaveProperty("status");
  });

  it("mesmas travas: suspenso, encerrado, dado faltando, sem produto, inexistente", async () => {
    for (const [mudanca, erro] of [
      [{ portalAcesso: "suspenso" }, /suspenso/],
      [{ status: "encerrado" }, /encerrada/],
      [{ email: null }, /Falta preencher: e-mail/],
      [{ cpfCnpj: "11222333000181" }, /razão social da empresa, nome de quem assina/],
      [{ produtosHabilitados: ["FINANCIAMENTO"] }, /Nenhum produto/],
    ] as const) {
      selects.length = 0;
      selects.push([{ ...PARCEIRO, ...mudanca }]);
      expect(await emitirContratoAutomatico("p1", "autocadastro")).toMatchObject({ ok: false, erro: expect.stringMatching(erro) });
    }
    selects.push([]);
    expect(await emitirContratoAutomatico("nao-existe", "autocadastro")).toMatchObject({ ok: false });
    expect(garantirContratoPendente).not.toHaveBeenCalled();
    expect(gravados).toHaveLength(0);
    expect(inseridos).toHaveLength(0);
  });

  it("não troca o contrato de quem já assinou para todos os produtos", async () => {
    selects.push([PARCEIRO]);
    situacaoContratual.mockResolvedValueOnce({ vigente: { id: "antigo" }, faltando: [] });
    expect(await emitirContratoAutomatico("p1", "heloisa")).toMatchObject({ ok: false, erro: expect.stringContaining("já tem contrato assinado") });
    expect(garantirContratoPendente).not.toHaveBeenCalled();
  });

  it("convite que falha aparece como erro, com o contrato já gerado", async () => {
    selects.push([PARCEIRO], []);
    convidarParceiro.mockResolvedValueOnce({ ok: false, erro: "o e-mail não saiu" });
    expect(await emitirContratoAutomatico("p1", "heloisa")).toEqual({
      ok: false,
      erro: "Contrato gerado, mas o convite falhou: o e-mail não saiu",
    });
  });
});

describe("emissão pela equipe", () => {
  it("autor e origem 'equipe'; percentual combinado aparece no histórico", async () => {
    selects.push([PARCEIRO], []);
    const r = await emitirContrato("p1", { produtos: ["CGI"], comissaoCgiBps: 250 }, AUTOR);
    expect(r).toMatchObject({ ok: true, avisado: "convite" });
    expect(garantirContratoPendente).toHaveBeenCalledWith("p1", { criar: true, emitidoPor: "u1", origem: "equipe" });
    expect(gravados[0]).toMatchObject({ produtosHabilitados: ["CGI"], comissaoPadraoBps: 250 });
    expect(inseridos[0]).toMatchObject({
      autorId: "u1",
      conteudo: "Contrato emitido por Rodrigo: crédito com garantia de imóvel.",
    });
  });

  it("null volta para a tabela vigente; ausente mantém o cadastro", async () => {
    const comCombinado = { ...PARCEIRO, comissaoPadraoBps: 300, comissaoCondominioBps: 400 };
    selects.push([comCombinado], []);
    await emitirContrato("p1", { produtos: ["CGI", "CONDOMINIO"], comissaoCgiBps: null }, AUTOR);
    expect(gravados[0]).toMatchObject({ comissaoPadraoBps: null });
    expect(gravados[0]).not.toHaveProperty("comissaoCondominioBps");
    // Quem não é admin lê o histórico: o percentual fica só no metadata.
    expect(inseridos[0]!.conteudo).not.toContain("%");
    expect(inseridos[0]!.metadata).toMatchObject({ regras: { CONDOMINIO: { tipo: "fixa", bps: 400 } } });
  });
});
