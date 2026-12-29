// Aviso à Meta quando o valor do imóvel parece digitado errado: segura o Lead,
// manda as outras etapas sem valor e solta quando alguém confirma.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Linha = Record<string, unknown>;
const estado = vi.hoisted(() => ({
  lead: {} as Record<string, unknown>,
  score: null as number | null,
  confirmou: false,
  cadastroEm: null as Date | null,
  enviados: [] as { event: string; value: number | null; eventTime: Date; origem: string }[],
  registrados: new Set<string>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", async () => {
  const { capiEventos } = await import("../db/schema");
  return {
    db: {
      select: () => ({
        from: (tabela: unknown) => ({
          where: () => ({
            limit: async (): Promise<Linha[]> =>
              tabela === capiEventos
                ? estado.cadastroEm
                  ? [{ em: estado.cadastroEm }]
                  : []
                : [estado.lead],
          }),
        }),
      }),
    },
  };
});
vi.mock("@/lib/leads/confirmacao-valores", () => ({
  clienteConfirmouValores: async () => estado.confirmou,
}));
vi.mock("@/lib/score/directd", () => ({
  ultimaConsultaScore: async () => (estado.score == null ? null : { score: estado.score }),
}));
// Um evento por lead, como a tabela garante.
vi.mock("@/lib/capi/registro", () => ({
  enviarEventoUmaVez: async (_l: string, evento: string, _e: string, _v: number | null, enviar: () => Promise<unknown>) => {
    if (estado.registrados.has(evento)) return;
    estado.registrados.add(evento);
    await enviar();
  },
}));
vi.mock("@/lib/capi/meta", () => ({
  metaCapiAdapter: {
    platform: "meta",
    isEnabled: () => true,
    send: async (i: (typeof estado.enviados)[number]) => {
      estado.enviados.push({ event: i.event, value: i.value, eventTime: i.eventTime, origem: i.origem });
      return { ok: true, platform: "meta", eventId: "x" };
    },
  },
}));

import { capiEvento, capiOnLeadCreated, type CapiLeadFields } from "@/lib/capi/dispatch";
import { liberarLeadSegurado } from "@/lib/capi/liberar";
import { marcaClasseImovel } from "@/lib/sdr/qualificacao";

const mi = 100_000_000;
const lead = (extra: Partial<CapiLeadFields> = {}): CapiLeadFields => ({
  id: "lead-1",
  produto: "CGI",
  status: "novo",
  objetivoCredito: "Capital de Giro",
  tipoImovel: "Apartamento",
  valorImovelCentavos: 40 * mi,
  valorCreditoCentavos: 25_000_000,
  valoresRevisadoEm: null,
  ...extra,
});
const nomes = () => estado.enviados.map((e) => e.event);

beforeEach(() => {
  estado.score = 668;
  estado.confirmou = false;
  estado.cadastroEm = new Date(Date.now() - 3_600_000);
  estado.enviados = [];
  estado.registrados = new Set();
  estado.lead = lead();
});

describe("imóvel a conferir", () => {
  it("cadastro: sai só SimDone; reunião marcada sai sem valor", async () => {
    await capiOnLeadCreated(lead(), "evt");
    await capiEvento(lead(), "Schedule", { origem: "site" });
    expect(estado.enviados.map((e) => [e.event, e.value])).toEqual([
      ["SimDone", null],
      ["Schedule", null],
    ]);
  });

  it("valor normal continua como antes", async () => {
    await capiOnLeadCreated(lead({ valorImovelCentavos: 2 * mi }), "evt");
    expect(estado.enviados.map((e) => [e.event, e.value])).toEqual([
      ["SimDone", null],
      ["Lead", 1000],
    ]);
  });

  it("sem confirmação, nada é solto", async () => {
    await liberarLeadSegurado("lead-1");
    expect(nomes()).toEqual([]);
  });

  it("cliente confirmou: solta com o valor e a hora do cadastro, uma vez só", async () => {
    estado.confirmou = true;
    await liberarLeadSegurado("lead-1");
    await liberarLeadSegurado("lead-1");
    expect(estado.enviados).toEqual([
      { event: "Lead", value: 1500, eventTime: estado.cadastroEm, origem: "site" },
    ]);
  });

  it("equipe conferiu: solta", async () => {
    estado.lead = lead({ valoresRevisadoEm: new Date() });
    await liberarLeadSegurado("lead-1");
    expect(nomes()).toEqual(["Lead"]);
  });

  it("corrigido para R$ 420 mil não vira Lead; para R$ 950 mil vira, com o valor certo", async () => {
    estado.lead = lead({ valorImovelCentavos: 42_000_000 });
    await liberarLeadSegurado("lead-1");
    expect(nomes()).toEqual([]);
    estado.lead = lead({ valorImovelCentavos: 95_000_000 });
    await liberarLeadSegurado("lead-1");
    expect(estado.enviados.map((e) => [e.event, e.value])).toEqual([["Lead", 500]]);
  });

  it("terreno: sai só depois de confirmado em condomínio", async () => {
    const terreno = { tipoImovel: "Terreno", valorImovelCentavos: 95_000_000 };
    await capiOnLeadCreated(lead(terreno), "evt");
    expect(nomes()).toEqual(["SimDone"]);
    estado.lead = lead({ ...terreno, tipoImovelDetalhes: marcaClasseImovel("terreno_fora_condominio") });
    await liberarLeadSegurado("lead-1");
    expect(nomes()).toEqual(["SimDone"]);
    estado.lead = lead({ ...terreno, tipoImovelDetalhes: marcaClasseImovel("terreno_em_condominio") });
    await liberarLeadSegurado("lead-1");
    expect(nomes()).toEqual(["SimDone", "Lead"]);
  });

  it("não solta: desqualificado, parceiro, sem cadastro no site ou com mais de 7 dias", async () => {
    estado.confirmou = true;
    estado.lead = lead({ status: "desqualificado" });
    await liberarLeadSegurado("lead-1");
    estado.lead = lead({ parceiroId: "p1" });
    await liberarLeadSegurado("lead-1");
    estado.lead = lead();
    estado.cadastroEm = null;
    await liberarLeadSegurado("lead-1");
    estado.cadastroEm = new Date(Date.now() - 8 * 24 * 3_600_000);
    await liberarLeadSegurado("lead-1");
    expect(nomes()).toEqual([]);
  });
});
