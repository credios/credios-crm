import { beforeEach, describe, expect, it, vi } from "vitest";

import { TABELA_VIGENTE } from "@/lib/parceiros/comissao-regras";
import type { ComissaoContratada } from "@/lib/portal-parceiro/contrato/cobertura";

// Fechamento de operação de parceiro (28/12/2026): a comissão sai do contrato
// em vigor na data da indicação. Percentual ilegível para o cálculo e avisa; um
// padrão suposto viraria valor errado "a pagar".
// O banco é um dublê encadeável: cada select devolve o próximo item da fila e
// os inserts ficam guardados.

const selects: unknown[][] = [];
const inseridos: Record<string, unknown>[] = [];

function chain(result: unknown) {
  const p = Promise.resolve(result);
  const proxy: unknown = new Proxy(function () {}, {
    get(_t, k) {
      if (k === "then") return p.then.bind(p);
      if (k === "values") {
        return (v: Record<string, unknown>) => {
          inseridos.push(v);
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
const comissaoContratada = vi.fn<(...a: unknown[]) => Promise<ComissaoContratada>>();
vi.mock("@/lib/portal-parceiro/contrato/servico", () => ({ comissaoContratada }));

const { aoFecharLeadDeParceiro, sugestaoDeComissao } = await import("@/lib/parceiros/comissoes");

const LEAD = {
  id: "l1",
  nome: "Condomínio Exemplo",
  produto: "CONDOMINIO",
  parceiroId: "p1",
  valorLiberadoCentavos: 30_000_000,
  dataFechamento: "2026-12-29",
};
const INFO = {
  parceiroId: "p1",
  produto: "CONDOMINIO",
  criadoEm: new Date("2026-12-28"),
  baseCentavos: 30_000_000 as number | null,
  cgiBps: null as number | null,
  condominioBps: null as number | null,
};
const comissao = () => inseridos.find((v) => "valorCentavos" in v);
const eventos = () => inseridos.filter((v) => v.tipo === "evento_sistema");

beforeEach(() => {
  selects.length = 0;
  inseridos.length = 0;
  comissaoContratada.mockReset();
});

describe("condomínio fechado: a comissão nasce pela regra contratada", () => {
  it("contrato em vigor na data da indicação", async () => {
    selects.push([], [INFO]);
    comissaoContratada.mockResolvedValue({ situacao: "contrato", regra: { tipo: "fixa", bps: 300 } });
    await aoFecharLeadDeParceiro(LEAD, "u1");
    expect(comissaoContratada).toHaveBeenCalledWith("p1", "CONDOMINIO", INFO.criadoEm);
    expect(comissao()).toMatchObject({
      baseCentavos: 30_000_000,
      percentualBps: 300,
      valorCentavos: 900_000,
      status: "a_pagar",
      vencimento: "2027-01-08",
      observacao: "Gerada automaticamente no fechamento. Contrato: 3%.",
    });
    expect(eventos()).toHaveLength(1);
  });

  it("sem contrato: o combinado no cadastro; sem ele, a tabela vigente", async () => {
    comissaoContratada.mockResolvedValue({ situacao: "sem_contrato" });
    selects.push([], [{ ...INFO, condominioBps: 400 }]);
    await aoFecharLeadDeParceiro(LEAD, null);
    expect(comissao()).toMatchObject({ percentualBps: 400, valorCentavos: 1_200_000 });

    inseridos.length = 0;
    selects.push([], [INFO]);
    await aoFecharLeadDeParceiro(LEAD, null);
    expect(comissao()).toMatchObject({
      percentualBps: 350,
      valorCentavos: 1_050_000,
      observacao: "Gerada automaticamente no fechamento. Tabela vigente: 3,5%.",
    });
  });

  it("percentual ilegível: NÃO cria comissão e pede conferência no histórico", async () => {
    // Nem com percentual no cadastro: há contrato, e é ele que vale.
    selects.push([], [{ ...INFO, condominioBps: 400 }]);
    comissaoContratada.mockResolvedValue({ situacao: "ilegivel" });
    await aoFecharLeadDeParceiro(LEAD, "u1");
    expect(comissao()).toBeUndefined();
    expect(eventos()).toHaveLength(1);
    expect(eventos()[0]).toMatchObject({
      parceiroId: "p1",
      metadata: { kind: "comissao_a_conferir", leadId: "l1" },
    });
    expect(eventos()[0]!.conteudo).toContain("Um administrador precisa conferir o contrato");
  });

  it("falha ao ler o contrato não vira comissão com percentual padrão", async () => {
    selects.push([], [INFO]);
    comissaoContratada.mockRejectedValue(new Error("banco fora"));
    await expect(aoFecharLeadDeParceiro(LEAD, "u1")).rejects.toThrow("banco fora");
    expect(inseridos).toHaveLength(0);
  });

  it("não duplica e não mexe em CGI (caso a caso, decisão do dono)", async () => {
    selects.push([{ id: "c1" }]);
    await aoFecharLeadDeParceiro(LEAD, "u1");
    await aoFecharLeadDeParceiro({ ...LEAD, produto: "CGI" }, "u1");
    await aoFecharLeadDeParceiro({ ...LEAD, valorLiberadoCentavos: null }, "u1");
    expect(inseridos).toHaveLength(0);
    expect(comissaoContratada).not.toHaveBeenCalled();
  });
});

describe("sugestão de comissão para o admin", () => {
  const cgi = (baseCentavos: number | null, extra = {}) => ({ ...INFO, produto: "CGI", baseCentavos, ...extra });

  it("CGI pela tabela: a faixa certa em cada lado de R$ 1 milhão", async () => {
    comissaoContratada.mockResolvedValue({ situacao: "contrato", regra: TABELA_VIGENTE.CGI });
    for (const [base, bps, valorCentavos] of [
      [99_999_999, 150, 1_500_000],
      [100_000_000, 150, 1_500_000],
      [100_000_001, 200, 2_000_000],
    ] as const) {
      selects.push([cgi(base)]);
      expect(await sugestaoDeComissao("l1")).toEqual({
        regra: TABELA_VIGENTE.CGI,
        bps,
        valorCentavos,
        descricao: "Contrato: 1,5% até R$ 1 milhão e 2% acima disso",
      });
    }
    expect(inseridos).toHaveLength(0); // só sugere
  });

  it("contrato antigo sugere os 3% dele, qualquer que seja o valor", async () => {
    comissaoContratada.mockResolvedValue({ situacao: "contrato", regra: { tipo: "fixa", bps: 300 } });
    selects.push([cgi(200_000_000)]);
    expect(await sugestaoDeComissao("l1")).toMatchObject({ bps: 300, valorCentavos: 6_000_000, descricao: "Contrato: 3%" });
  });

  it("sem valor liberado: percentual fixo ainda aparece; por faixa, não dá para saber", async () => {
    comissaoContratada.mockResolvedValue({ situacao: "sem_contrato" });
    selects.push([cgi(null)]);
    expect(await sugestaoDeComissao("l1")).toMatchObject({ bps: null, valorCentavos: null, descricao: expect.stringContaining("Tabela vigente") });
    selects.push([cgi(null, { cgiBps: 250, condominioBps: 999 })]);
    expect(await sugestaoDeComissao("l1")).toMatchObject({ bps: 250, valorCentavos: null, descricao: "Cadastro do parceiro: 2,5%" });
  });

  it("sem sugestão: lead sem parceiro, produto sem comissão ou contrato ilegível", async () => {
    comissaoContratada.mockResolvedValue({ situacao: "ilegivel" });
    selects.push([], [{ ...INFO, produto: "FINANCIAMENTO" }], [cgi(50_000_000, { cgiBps: 300 })]);
    expect(await sugestaoDeComissao("x")).toBeNull();
    expect(await sugestaoDeComissao("x")).toBeNull();
    expect(await sugestaoDeComissao("x")).toBeNull();
  });
});
