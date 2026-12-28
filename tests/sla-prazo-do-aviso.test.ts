import { beforeEach, describe, expect, it, vi } from "vitest";

// Perfil A: o alerta de atraso conta 15 minutos úteis do aviso ao consultor
// (owner, 28/12/2026), não da atribuição.

const respostas: unknown[][] = [];
const execute = vi.fn(async () => respostas.shift() ?? []);
vi.mock("@/lib/db", () => ({ db: { execute } }));
vi.mock("@/lib/promessas/registrar", () => ({ conferirPromessa: vi.fn() }));

const { checkSlaPrimeiroContato } = await import("@/lib/sla/check");

const brt = (hora: string) => new Date(`2026-12-28T${hora}:00-03:00`);
const candidato = (perfil: string, atribuido: string, prazo: string) => ({
  id: "l1",
  nome: "Marina Souza",
  consultor_id: "u1",
  atribuido_em: brt(atribuido).toISOString(),
  perfil_lead: perfil,
  prazo_desde: brt(prazo).toISOString(),
});
const CRIADO = [{ id: "a1", lead_id: "l1" }];

beforeEach(() => {
  respostas.length = 0;
  execute.mockClear();
});

describe("alerta de primeiro contato", () => {
  it("Perfil A: não dispara antes de 15 minutos do aviso, mesmo com 20 da atribuição", async () => {
    respostas.push([candidato("A1", "14:00", "14:08")]);
    expect((await checkSlaPrimeiroContato(brt("14:20"))).newAlerts).toHaveLength(0);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("Perfil A: dispara com 15 minutos do aviso", async () => {
    respostas.push([candidato("A1", "14:00", "14:08")], CRIADO);
    expect((await checkSlaPrimeiroContato(brt("14:23"))).newAlerts).toMatchObject([{ leadId: "l1", perfil: "A1" }]);
  });

  it("aviso à noite: os 15 minutos começam às 8h do dia útil seguinte", async () => {
    const noite = { ...candidato("A2", "08:00", "08:00"), prazo_desde: "2026-12-27T22:10:00-03:00" };
    respostas.push([noite]);
    expect((await checkSlaPrimeiroContato(brt("08:14"))).newAlerts).toHaveLength(0);
    respostas.push([noite], CRIADO);
    expect((await checkSlaPrimeiroContato(brt("08:15"))).newAlerts).toHaveLength(1);
  });

  it("os demais seguem com 30 minutos da atribuição (a consulta já filtra)", async () => {
    respostas.push([candidato("padrao", "14:00", "14:00")], CRIADO);
    expect((await checkSlaPrimeiroContato(brt("14:30"))).newAlerts).toMatchObject([{ perfil: null }]);
  });
});
