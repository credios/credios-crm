import { describe, expect, it } from "vitest";

import { situacaoDaReuniao } from "@/lib/notifications/aviso-lead-texto";
import { diaEHora, horarioAntecipado, impedeMudarHorario, lerHorario } from "@/lib/reunioes/horario";

const brt = (iso: string) => new Date(`${iso}:00-03:00`);

describe("mudar o horário de uma reunião marcada", () => {
  // O caso do Rodrigo em 28/12: marcada para as 8h, o cliente pediu 9h.
  const r = { status: "agendada", inicio: brt("2026-12-28T08:00"), fim: brt("2026-12-28T08:15") };

  it.each([
    ["para depois, no mesmo dia", "2026-12-28T09:00", "2026-12-28T07:50"],
    ["para antes, no mesmo dia", "2026-12-28T07:30", "2026-12-28T07:10"],
    ["para outro dia", "2026-12-30T15:00", "2026-12-28T07:10"],
    ["com ela já começada", "2026-12-28T09:00", "2026-12-28T08:05"],
  ])("pode mudar %s", (_caso, novo, agora) => {
    expect(impedeMudarHorario(r, brt(novo), brt(agora))).toBeNull();
  });

  it("depois do fim, o caminho é o registro", () => {
    expect(impedeMudarHorario(r, brt("2026-12-28T09:00"), brt("2026-12-28T08:15"))).toMatch(/Registre como foi/);
  });

  it("horário que já passou vira 'marque como realizada'", () => {
    expect(impedeMudarHorario(r, brt("2026-12-28T07:00"), brt("2026-12-28T07:30"))).toMatch(/marque como realizada/);
  });

  it("não muda reunião encerrada, sem horário ou para o mesmo horário", () => {
    const agora = brt("2026-12-28T07:00");
    expect(impedeMudarHorario({ ...r, status: "realizada" }, brt("2026-12-28T09:00"), agora)).toBeTruthy();
    expect(impedeMudarHorario({ ...r, status: "cancelada" }, brt("2026-12-28T09:00"), agora)).toBeTruthy();
    expect(impedeMudarHorario(r, null, agora)).toBeTruthy();
    expect(impedeMudarHorario(r, r.inicio, agora)).toBeTruthy();
  });

  it("lê e devolve o horário em Brasília", () => {
    expect(lerHorario("2026-12-28T09:00:00-03:00")).toEqual(brt("2026-12-28T09:00"));
    expect(lerHorario("amanhã")).toBeNull();
    expect(lerHorario(undefined)).toBeNull();
    expect(diaEHora(brt("2026-12-28T00:05"))).toEqual({ dia: "2026-12-28", hora: "00:05" });
    expect(diaEHora(brt("2026-12-28T21:30"))).toEqual({ dia: "2026-12-28", hora: "21:30" });
  });
});

describe("reunião que aconteceu antes da hora", () => {
  // O caso do Omar em 28/12: marcada para 12h, conversa feita às 10h.
  const r = { inicio: brt("2026-12-28T12:00"), fim: brt("2026-12-28T12:15") };

  it("o horário passa a ser o de agora, com a mesma duração", () => {
    const agora = brt("2026-12-28T10:00");
    expect(horarioAntecipado(r, agora)).toEqual({ inicio: brt("2026-12-28T09:45"), fim: agora });
  });

  it("depois de começar, vale o horário marcado", () => {
    expect(horarioAntecipado(r, brt("2026-12-28T12:00"))).toBeNull();
    expect(horarioAntecipado(r, brt("2026-12-28T15:00"))).toBeNull();
  });
});

describe("aviso ao consultor", () => {
  it("diz que foi a equipe quem mexeu, nunca o cliente", () => {
    expect(situacaoDaReuniao(true, "equipe")).toBe("com novo horário, mudado pela equipe");
    expect(situacaoDaReuniao(false, "consultor")).toBe("marcada pela equipe");
    expect(situacaoDaReuniao(true, null)).toBe("remarcada pelo cliente com a Heloísa");
  });
});
