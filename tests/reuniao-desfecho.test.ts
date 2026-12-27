import { describe, expect, it } from "vitest";

import {
  etapaDepoisDoRegistro,
  faltaNoResumo,
  momentoDaTrava,
  nivelDaPendencia,
  outraReuniaoPerto,
  progressoAteATrava,
  quandoFalado,
  travaLigada,
} from "@/lib/reunioes/desfecho";
import { telaDaPendencia } from "@/lib/reunioes/tela";
import { nomeDoAudio } from "@/lib/whatsapp/transcrever";

const brt = (iso: string) => new Date(`${iso}:00-03:00`);

describe("nível da reunião sem registro (minutos de expediente desde o fim)", () => {
  // Segunda-feira útil.
  const fim = brt("2026-12-28T10:00");
  it.each([
    ["10:00", "aviso"],
    ["10:29", "aviso"],
    ["10:30", "atencao"],
    ["10:59", "atencao"],
    ["11:00", "urgente"],
    ["13:59", "urgente"],
    ["14:00", "travado"],
  ])("às %s → %s", (hora, nivel) => {
    expect(nivelDaPendencia(fim, brt(`2026-12-28T${hora}`))).toBe(nivel);
  });

  it("fim de tarde: a contagem para à noite e segue no outro dia", () => {
    const tarde = brt("2026-12-28T17:30");
    expect(nivelDaPendencia(tarde, brt("2026-12-28T23:00"))).toBe("atencao");
    expect(nivelDaPendencia(tarde, brt("2026-12-29T08:30"))).toBe("urgente");
    expect(momentoDaTrava(tarde)).toEqual(brt("2026-12-29T11:30"));
  });

  it("recesso e fim de semana não contam (30/12 à tarde só trava em 4/1)", () => {
    const antes = brt("2026-12-30T16:00");
    // 31/12 e 1º/1 sem expediente; 2 e 3/1 fim de semana.
    expect(nivelDaPendencia(antes, brt("2027-01-03T20:00"))).toBe("urgente");
    expect(momentoDaTrava(antes)).toEqual(brt("2027-01-04T10:00"));
  });

  it("a barra acompanha o prazo", () => {
    expect(progressoAteATrava(fim, fim)).toBe(0);
    expect(progressoAteATrava(fim, brt("2026-12-28T12:00"))).toBe(0.5);
    expect(progressoAteATrava(fim, brt("2026-12-29T12:00"))).toBe(1);
  });
});

describe("outra reunião por perto libera a tela", () => {
  const r = { inicio: brt("2026-12-28T10:00"), fim: brt("2026-12-28T10:30") };
  it.each([
    ["09:29", false],
    ["09:30", true],
    ["10:15", true],
    ["10:30", false],
  ])("às %s → %s", (hora, perto) => {
    expect(outraReuniaoPerto([r], brt(`2026-12-28T${hora}`))).toBe(perto);
  });
});

describe("resumo mínimo", () => {
  it.each(["", "  ", "ok", "conversamos bem e ele ficou de pensar"])("%j não basta", (t) => {
    expect(faltaNoResumo(t)).toBeTruthy();
  });
  it("palavra repetida não engana", () => {
    expect(faltaNoResumo("ok ".repeat(40))).toContain("sem repetir");
    expect(faltaNoResumo("x".repeat(80))).toContain("frases inteiras");
  });
  it("duas frases bastam, com o singular certo na contagem", () => {
    const bom = "Quer 300 mil para quitar dívidas. Vai falar com o marido e mandar os documentos até sexta.";
    expect(faltaNoResumo(bom)).toBeNull();
    expect(faltaNoResumo("a".repeat(59))).toBe("Falta 1 letra.");
  });
});

describe("o que a tela faz", () => {
  const base = {
    nivel: "urgente" as const,
    trava: true,
    outraReuniaoPerto: false,
    naFichaDoCliente: false,
    chegando: true,
    digitando: false,
    memoria: { adiamentos: 0, adiadaAte: 0, saidaAte: 0 },
    agora: 1_000,
  };
  it("aviso e atenção nunca cobrem a tela", () => {
    expect(telaDaPendencia({ ...base, nivel: "aviso" })).toBe("nada");
    expect(telaDaPendencia({ ...base, nivel: "atencao" })).toBe("nada");
  });
  it("urgente abre a janela só ao chegar na tela e respeita o adiamento", () => {
    expect(telaDaPendencia(base)).toBe("janela");
    expect(telaDaPendencia({ ...base, chegando: false })).toBe("nada");
    expect(telaDaPendencia({ ...base, memoria: { ...base.memoria, adiadaAte: 2_000 } })).toBe("nada");
  });
  it("travado pausa em qualquer momento, menos digitando ou na saída de 10 minutos", () => {
    const t = { ...base, nivel: "travado" as const, chegando: false };
    expect(telaDaPendencia(t)).toBe("pausa");
    expect(telaDaPendencia({ ...t, digitando: true })).toBe("nada");
    expect(telaDaPendencia({ ...t, memoria: { ...base.memoria, saidaAte: 2_000 } })).toBe("nada");
  });
  it("nunca cobre: ficha do cliente, outra reunião por perto, trava desligada", () => {
    const t = { ...base, nivel: "travado" as const };
    expect(telaDaPendencia({ ...t, naFichaDoCliente: true })).toBe("nada");
    expect(telaDaPendencia({ ...t, outraReuniaoPerto: true })).toBe("nada");
    expect(telaDaPendencia({ ...t, trava: false })).toBe("nada");
  });
});

describe("etapa depois do registro", () => {
  it.each([
    ["realizada", false, "aguardando_documentacao"],
    ["realizada", true, "aguardando_documentacao"],
    ["no_show", false, "aguardando_resposta"],
    ["consultor_ausente", false, "aguardando_resposta"],
    ["remarcada", true, "reuniao_agendada"],
  ] as const)("%s (nova reunião: %s) → %s", (r, nova, etapa) => expect(etapaDepoisDoRegistro(r, nova, "reuniao_agendada")).toBe(etapa));
  it("quem faltou e já marcou outro horário não volta para o reconvite", () => {
    expect(etapaDepoisDoRegistro("no_show", true, "reuniao_agendada")).toBe("reuniao_agendada");
    expect(etapaDepoisDoRegistro("consultor_ausente", true, "reuniao_agendada")).toBe("reuniao_agendada");
  });
  it("quem já conversou com o consultor e faltou continua em conversa inicial", () => {
    expect(etapaDepoisDoRegistro("no_show", false, "conversa_inicial")).toBe("conversa_inicial");
  });
});

describe("textos e chave", () => {
  const agora = brt("2026-12-28T12:00");
  it.each([
    ["2026-12-28T10:00", "hoje às 10h"],
    ["2026-12-27T15:30", "ontem às 15h30"],
    ["2026-12-29T09:15", "amanhã às 9h15"],
    ["2026-12-31T08:00", "quinta-feira, 31/12, às 8h"],
  ])("%s → %s", (d, texto) => expect(quandoFalado(brt(d), agora)).toBe(texto));
  it("só `off` desliga a trava", () => {
    expect(travaLigada("")).toBe(true);
    expect(travaLigada(" OFF ")).toBe(false);
  });
  it("a extensão do áudio segue o navegador", () => {
    expect(nomeDoAudio("audio/webm;codecs=opus")).toBe("audio.webm");
    expect(nomeDoAudio("audio/mp4")).toBe("audio.m4a");
    expect(nomeDoAudio("audio/ogg; codecs=opus")).toBe("audio.ogg");
  });
});
