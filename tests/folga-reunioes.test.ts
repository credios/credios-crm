import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 30 minutos livres entre uma reunião e outra (owner, 28/12/2026).

const busy: { start: string; end: string }[] = [];
const freeBusy = vi.fn(async (_email: string, de: string, ate: string) =>
  // Como o Google: só devolve o que toca o período consultado.
  busy.filter((b) => new Date(b.start) < new Date(ate) && new Date(b.end) > new Date(de)),
);
vi.mock("@/lib/calendar/google", () => ({ freeBusy }));

const { diasAgendaPublica, validarSlotPublico } = await import("@/lib/agenda/slots");
const { horarioEstaLivre, horariosDisponiveis, livreComFolga } = await import("@/lib/calendar/disponibilidade");

const CONSULTOR = "consultor@example.com";
const em = (hora: string) => new Date(`2026-12-29T${hora}:00-03:00`);
const ocupado = (de: string, ate: string) => ({ start: em(de).toISOString(), end: em(ate).toISOString() });
const periodo = (de: string, ate: string) => ({ inicio: em(de), fim: em(ate) });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-28T17:00:00-03:00") });
  busy.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("30 minutos livres entre reuniões", () => {
  it("agenda do site: some o que fica a menos de 30 minutos, antes e depois", async () => {
    busy.push(ocupado("10:15", "10:30"));
    const [dia] = await diasAgendaPublica(CONSULTOR);
    const manha = dia!.slots.map((s) => s.hora).filter((h) => h >= "09h00" && h <= "11h30");
    expect(dia!.ymd).toBe("2026-12-29");
    expect(manha).toEqual(["09h00", "09h15", "09h30", "11h00", "11h15", "11h30"]);
  });

  it("agenda do site: recusa o horário colado e aceita o de 30 minutos depois", async () => {
    busy.push(ocupado("10:15", "10:30"));
    for (const h of ["10:15", "10:30", "10:45", "09:45"]) {
      expect((await validarSlotPublico(CONSULTOR, em(h).toISOString())).ok).toBe(false);
    }
    expect((await validarSlotPublico(CONSULTOR, em("11:00").toISOString())).ok).toBe(true);
  });

  it("Heloísa: confere a folga mesmo com a outra reunião fora do bloco pedido", async () => {
    busy.push(ocupado("10:15", "10:30"));
    expect(await horarioEstaLivre(CONSULTOR, em("10:30").toISOString())).toMatchObject({ ok: false, motivo: "ocupado" });
    expect((await horarioEstaLivre(CONSULTOR, em("09:30").toISOString())).ok).toBe(false);
    expect((await horarioEstaLivre(CONSULTOR, em("11:00").toISOString())).ok).toBe(true);
  });

  it("Heloísa: não oferece horário colado", async () => {
    busy.push(ocupado("08:00", "17:00"));
    const doDia = (await horariosDisponiveis(CONSULTOR, { max: 50 })).filter((s) => s.inicioISO.startsWith("2026-12-29"));
    expect(doDia.map((s) => s.inicioISO)).toEqual([em("17:30").toISOString()]);
  });

  it("remarcar: a própria reunião não bloqueia os vizinhos, mas a dos outros sim", async () => {
    const propria = periodo("10:00", "10:15");
    // O Google devolve juntas duas reuniões coladas (a dele, 10h, e outra, 10h15).
    expect(livreComFolga(periodo("10:30", "11:00"), [ocupado("10:00", "10:15")], propria)).toBe(true);
    expect(livreComFolga(periodo("10:00", "10:30"), [ocupado("10:00", "10:15")], propria)).toBe(false);
    expect(livreComFolga(periodo("10:30", "11:00"), [ocupado("10:00", "10:30")], propria)).toBe(false);
    expect(livreComFolga(periodo("11:00", "11:30"), [ocupado("10:00", "10:30")], propria)).toBe(true);
    expect(livreComFolga(periodo("09:30", "10:00"), [ocupado("10:00", "10:30")], propria)).toBe(false);
    expect(livreComFolga(periodo("09:00", "09:30"), [ocupado("10:00", "10:30")], propria)).toBe(true);
  });
});
