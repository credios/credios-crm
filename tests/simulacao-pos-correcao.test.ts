// A Heloísa manda a simulação depois que o cliente corrige o valor digitado
// errado, e nunca com o valor errado.
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  lead: {} as Record<string, unknown>,
  consultas: 0,
  enviados: [] as string[],
  gravados: [] as string[],
  anteriores: [] as { metadata: Record<string, unknown> }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", async () => {
  const { leads } = await import("../db/schema");
  return {
    db: {
      select: () => ({
        from: (tabela: unknown) => ({
          // Sem `limit` nem `orderBy`: as nossas mensagens (nenhuma).
          where: () => Object.assign(Promise.resolve([]), {
            limit: async () => {
              if (tabela === leads) return [estado.lead];
              // Nas interações: 1ª = "simulação já enviada?" (não); 2ª = "a Heloísa já falou?" (sim).
              estado.consultas += 1;
              return estado.consultas === 1 ? [] : [{ id: "i1" }];
            },
            orderBy: async () => estado.anteriores,
          }),
        }),
      }),
      insert: () => ({
        values: async (v: { conteudo: string }) => {
          estado.gravados.push(v.conteudo);
        },
      }),
    },
  };
});
vi.mock("@/lib/simulador/config", async () => {
  const { SIMULACAO_FAIXA_DEFAULTS } = await import("@/lib/simulador/faixa-config");
  return { getSimulacaoConfig: async () => SIMULACAO_FAIXA_DEFAULTS };
});
vi.mock("@/lib/whatsapp/meta", () => ({
  enviarArquivoWhatsApp: async (_p: string, { legenda }: { legenda: string }) => {
    estado.enviados.push(legenda);
    return { ok: true, id: "wamid" };
  },
}));

import { detectarValoresSuspeitos, revisaoPorCorrecao } from "@/lib/leads/valores-suspeitos";
import { estadoNoRoteiro, talvezEnviarSimulacao, temSimulacaoParaMandar } from "@/lib/whatsapp/simulacao";

type Lead = Parameters<typeof estadoNoRoteiro>[0];
const base = {
  id: "l1",
  nome: "Cliente Teste",
  produto: "CGI",
  status: "novo",
  cpf: null,
  tipoPessoa: "Pessoa Física",
  rendaMensalCentavos: 1_200_000,
  valorImovelCentavos: 4_000_000_000,
  saldoDevedorCentavos: null,
  valorCreditoCentavos: 25_000_000,
  valoresSuspeitos: detectarValoresSuspeitos({ valorImovel: 40_000_000, valorCredito: 250_000 }),
  valoresRevisadoEm: null,
} as unknown as Lead;

/** O que a Heloísa grava quando o cliente diz o valor certo. */
const corrigido = (imovelReais: number): Lead => {
  const set = { valorImovelCentavos: imovelReais * 100 };
  return { ...base, ...set, ...revisaoPorCorrecao(base, set, null) } as Lead;
};
const enviar = (lead: Lead) => {
  estado.lead = lead as unknown as Record<string, unknown>;
  return talvezEnviarSimulacao("+5511999999999", "l1", { comPergunta: true });
};

beforeEach(() => {
  estado.consultas = 0;
  estado.enviados = [];
  estado.gravados = [];
  estado.anteriores = [];
});

describe("simulação depois da correção", () => {
  it("no roteiro fica prevista, à espera da confirmação dos valores", () => {
    expect(estadoNoRoteiro(base, "nao_prevista")).toBe("prevista");
    expect(estadoNoRoteiro(base, "enviada")).toBe("enviada");
    // Fora do alcance da Heloísa, continua sem simulação.
    expect(estadoNoRoteiro({ ...base, status: "desqualificado" }, "nao_prevista")).toBe("nao_prevista");
    expect(estadoNoRoteiro({ ...base, produto: "CONDOMINIO" }, "nao_prevista")).toBe("nao_prevista");
  });

  it("com o valor errado ainda lá, não manda nada", async () => {
    expect(await enviar(base)).toBe(false);
    expect(estado.enviados).toEqual([]);
  });

  it("corrigido para R$ 420 mil: manda com o valor certo", async () => {
    expect(await enviar(corrigido(420_000))).toBe(true);
    expect(estado.enviados).toHaveLength(1);
    expect(estado.enviados[0]).toMatch(/A primeira parcela fica entre R\$\s[\d.]+ e R\$\s[\d.]+ em 240 meses/);
    expect(estado.enviados[0]).toMatch(/\?$/);
    expect(estado.gravados.join("\n").replace(/\s/g, " ")).toContain("R$ 250.000");
    expect(estado.gravados.join("\n")).not.toContain("40.000.000");
  });

  it("corrigido, mas o pedido passa de 60% do imóvel: não manda", async () => {
    expect(await enviar(corrigido(400_000))).toBe(false);
    expect(estado.enviados).toEqual([]);
  });

  it("só há PDF para sair quando é o primeiro ou o valor mudou (o áudio espera por ele)", async () => {
    estado.lead = corrigido(420_000) as unknown as Record<string, unknown>;
    expect(await temSimulacaoParaMandar("l1")).toBe(true);
    estado.anteriores = [{ metadata: { credit_amount: 250_000, property_value: 420_000 } }];
    expect(await temSimulacaoParaMandar("l1")).toBe(false);
    estado.anteriores = [{ metadata: { credit_amount: 200_000, property_value: 420_000 } }];
    expect(await temSimulacaoParaMandar("l1")).toBe(true);
  });
});
