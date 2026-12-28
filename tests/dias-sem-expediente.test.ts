import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/calendar/google", () => ({ freeBusy: async () => [] }));

import { diasAgendaPublica, validarSlotPublico } from "@/lib/agenda/slots";
import { diaDeReuniao, horarioEstaLivre, horariosDisponiveis } from "@/lib/calendar/disponibilidade";
import { dentroHorarioComercial, primeiroInicioComAntecedencia } from "@/lib/horario-comercial";
import { ehDiaUtil } from "@/lib/minha-mesa/grupos";
import { textoPedidoRemarcacao, variaveisPedidoRemarcacao } from "@/lib/sdr/pedir-remarcacao-texto";

const RODRIGO = "rodrigo@example.com";
const FECHADOS = ["2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01"];

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("dias sem expediente (fim de 2026)", () => {
  it("não são dia de reunião nem horário comercial; 28, 29 e 30/12 são", () => {
    for (const d of FECHADOS) {
      expect(diaDeReuniao(d)).toBe(false);
      expect(ehDiaUtil(d)).toBe(false);
      expect(dentroHorarioComercial(new Date(`${d}T10:00:00-03:00`))).toBe(false);
    }
    for (const d of ["2026-12-28", "2026-12-29", "2026-12-30", "2027-01-04"]) {
      expect(diaDeReuniao(d)).toBe(true);
      expect(ehDiaUtil(d)).toBe(true);
    }
  });

  it("antecedência de 2h úteis pula o recesso: 24/12 à tarde → 28/12 às 10h", () => {
    expect(primeiroInicioComAntecedencia(new Date("2026-12-24T14:00:00-03:00")).toISOString()).toBe(
      "2026-12-28T13:00:00.000Z",
    );
  });

  it("agenda do site: em 24/12 oferece 28 e 29; em 30/12 oferece 30 e 04/01", async () => {
    vi.setSystemTime(new Date("2026-12-24T12:29:00-03:00"));
    expect((await diasAgendaPublica(RODRIGO)).map((d) => d.ymd)).toEqual(["2026-12-28", "2026-12-29"]);
    vi.setSystemTime(new Date("2026-12-30T09:00:00-03:00"));
    expect((await diasAgendaPublica(RODRIGO)).map((d) => d.ymd)).toEqual(["2026-12-30", "2027-01-04"]);
  });

  it("agenda do site recusa o POST de um horário em dia fechado", async () => {
    vi.setSystemTime(new Date("2026-12-24T12:29:00-03:00"));
    expect((await validarSlotPublico(RODRIGO, "2026-12-24T20:00:00.000Z")).ok).toBe(false);
    expect((await validarSlotPublico(RODRIGO, "2026-12-29T17:00:00.000Z")).ok).toBe(true);
  });

  it("Heloísa não oferece nem aceita dia fechado, e aceita 28, 29 e 30", async () => {
    vi.setSystemTime(new Date("2026-12-24T14:30:00-03:00"));
    for (const s of await horariosDisponiveis(RODRIGO, { max: 20 })) {
      expect(FECHADOS).not.toContain(s.inicioISO.slice(0, 10));
    }
    for (const d of FECHADOS) {
      expect((await horarioEstaLivre(RODRIGO, `${d}T10:00:00-03:00`)).ok).toBe(false);
    }
    for (const d of ["2026-12-28", "2026-12-29", "2026-12-30"]) {
      expect((await horarioEstaLivre(RODRIGO, `${d}T14:00:00-03:00`)).ok).toBe(true);
    }
  });
});

describe("pedido de remarcação", () => {
  const base = {
    leadNome: "Marcos Exemplo da Silva",
    inicio: new Date("2026-12-24T17:00:00-03:00"),
    consultorNome: "Rodrigo Exemplo",
    opcoes: "segunda (28/12), terça (29/12) ou quarta (30/12)",
  };

  it("monta as variáveis; no próprio dia diz 'hoje'", () => {
    expect(variaveisPedidoRemarcacao({ ...base, agora: new Date("2026-12-24T14:00:00-03:00") })).toEqual([
      "Marcos",
      "hoje (24/12) às 17h",
      "Rodrigo",
      "segunda (28/12), terça (29/12) ou quarta (30/12)",
    ]);
    expect(variaveisPedidoRemarcacao({ ...base, agora: new Date("2026-12-23T14:00:00-03:00") })[1]).toBe(
      "24/12 às 17h",
    );
  });

  it("o texto do histórico não deixa variável sem preencher", () => {
    const t = textoPedidoRemarcacao(variaveisPedidoRemarcacao(base));
    expect(t).toContain("Olá, Marcos!");
    expect(t).toContain("consultor Rodrigo para segunda (28/12)");
    expect(t).not.toMatch(/undefined|\{\{/);
  });
});
