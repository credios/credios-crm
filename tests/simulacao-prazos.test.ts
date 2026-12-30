import { getTableName } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { leads } from "../db/schema";
import { SIMULACAO_FAIXA_DEFAULTS } from "@/lib/simulador/faixa-config";
import { CONDICOES_DA_OPERACAO, DUVIDAS_DELICADAS } from "@/lib/whatsapp/base-credios";
import { talvezEnviarSimulacao } from "@/lib/whatsapp/simulacao";

// Owner, 29/12/2026: a simulação vai sempre com todos os prazos, até 240 meses.
// Se um deles não servir pela idade, quem diz é o banco, na análise.

const { lead, gravado, enviado } = vi.hoisted(() => ({
  lead: {} as Record<string, unknown>,
  gravado: [] as Record<string, unknown>[],
  enviado: [] as { legenda: string }[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/simulador/config", async () => ({
  getSimulacaoConfig: async () => (await import("@/lib/simulador/faixa-config")).SIMULACAO_FAIXA_DEFAULTS,
}));
vi.mock("@/lib/whatsapp/meta", () => ({
  enviarArquivoWhatsApp: async (_: string, a: { legenda: string }) => (enviado.push(a), { ok: true, id: "wamid" }),
}));
vi.mock("@/lib/db", () => {
  // Só o lead existe; a linha do tempo está vazia.
  const consulta = (linhas: unknown[]) => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown[]) => unknown) => Promise.resolve(linhas).then(ok) };
    for (const m of ["where", "orderBy", "limit"]) q[m] = () => q;
    return q;
  };
  return {
    db: {
      select: () => ({ from: (t: typeof leads) => consulta(getTableName(t) === "leads" ? [lead] : []) }),
      insert: () => ({ values: async (v: Record<string, unknown>) => void gravado.push(v) }),
    },
  };
});

describe("prazos da simulação", () => {
  beforeEach(() => {
    gravado.length = 0;
    enviado.length = 0;
  });

  it.each([
    ["40 anos", "Empresário", "10/06/1986 00:00:00"],
    ["75 anos", "Empresário", "10/06/1951 00:00:00"],
    ["78 anos, aposentado", "Aposentado", "10/06/1948 00:00:00"],
    ["sem data", "Empresário", null],
  ])("%s: sai com todos, até 240 meses", async (_, ocupacao, dataNascimento) => {
    Object.assign(lead, {
      id: "l1",
      nome: "Cliente Exemplo",
      cpf: null,
      produto: "CGI",
      status: "novo",
      ocupacao,
      tipoPessoa: "Pessoa Física",
      valorCreditoCentavos: 100_000_000,
      valorImovelCentavos: 200_000_000,
      cadastroPf: { dataNascimento },
    });
    expect(await talvezEnviarSimulacao("5547900000000", "l1", { semConfirmacao: true, piloto: true })).toBe(true);
    expect(SIMULACAO_FAIXA_DEFAULTS.prazos.at(-1)).toBe(240);
    const evento = gravado.find((g) => g.tipo === "evento_sistema")!;
    expect(evento.metadata).toMatchObject({ prazos: SIMULACAO_FAIXA_DEFAULTS.prazos });
    const resumo = String(gravado.find((g) => g.tipo === "whatsapp_enviado")!.conteudo);
    for (const p of SIMULACAO_FAIXA_DEFAULTS.prazos) expect(resumo).toContain(`em ${p} meses`);
    expect(enviado[0]!.legenda).toContain("em 240 meses");
    expect(enviado[0]!.legenda).not.toMatch(/idade|anos/);
  });

  it("a idade só entra se o cliente perguntar, e ninguém calcula o prazo por ele", () => {
    expect(CONDICOES_DA_OPERACAO).toMatch(/Nunca puxe o assunto idade/);
    expect(CONDICOES_DA_OPERACAO).toMatch(/Só se ELE perguntar/);
    expect(DUVIDAS_DELICADAS).not.toMatch(/não ofereça prazo maior|cuidado com a idade|fique em até/);
  });
});
