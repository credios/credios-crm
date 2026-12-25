import { describe, expect, it } from "vitest";

import {
  avisoDevido,
  cabeRetomarConversa,
  cumprePromessa,
  ehTentativa,
  MOTIVOS_PROMESSA,
  type EstadoPromessa,
} from "@/lib/promessas/regras";

const br = (s: string) => new Date(`${s}:00-03:00`);

describe("cumprePromessa", () => {
  it("contato de verdade cumpre", () => {
    for (const tipo of ["whatsapp_enviado", "email", "reuniao", "contato", "ligacao"]) {
      expect(cumprePromessa({ tipo })).toBe(true);
    }
    expect(cumprePromessa({ tipo: "ligacao", metadata: { atendeu: true } })).toBe(true);
    expect(cumprePromessa({ tipo: "anotacao", conteudo: "Último contato registrado" })).toBe(true);
    expect(cumprePromessa({ tipo: "anotacao", metadata: { contato: true } })).toBe(true);
  });

  it("documento, status, anotação, mensagem recebida e 'assumi' não cumprem", () => {
    for (const tipo of ["documento_recebido", "mudanca_status", "anotacao", "whatsapp_recebido", "evento_sistema"]) {
      expect(cumprePromessa({ tipo, metadata: { assumiu: true } })).toBe(false);
    }
  });

  it("reunião a que o cliente não veio não cumpre", () => {
    expect(cumprePromessa({ tipo: "reuniao", metadata: { desfecho: "no_show" } })).toBe(false);
    expect(cumprePromessa({ tipo: "reuniao", metadata: { desfecho: "realizada" } })).toBe(true);
  });

  it("ligação sem resposta é tentativa", () => {
    const i = { tipo: "ligacao", metadata: { atendeu: false } };
    expect(cumprePromessa(i)).toBe(false);
    expect(ehTentativa(i)).toBe(true);
    expect(ehTentativa({ tipo: "ligacao", metadata: { atendida: "true" } })).toBe(false);
  });
});

describe("avisoDevido", () => {
  const p = (o: Partial<EstadoPromessa> = {}): EstadoPromessa => ({
    criadaEm: br("2026-12-28T09:20"),
    prometidaPara: br("2026-12-28T12:00"),
    lembreteEm: null,
    alertaEm: null,
    escaladaEm: null,
    ...o,
  });

  it("lembrete 30 minutos antes, uma vez", () => {
    expect(avisoDevido(p(), br("2026-12-28T11:20"), false)).toBeNull();
    expect(avisoDevido(p(), br("2026-12-28T11:31"), false)).toBe("lembrete");
    expect(avisoDevido(p({ lembreteEm: br("2026-12-28T11:31") }), br("2026-12-28T11:40"), false)).toBeNull();
  });

  it("promessa curta não tem lembrete", () => {
    const curta = p({ criadaEm: br("2026-12-28T11:30") });
    expect(avisoDevido(curta, br("2026-12-28T11:45"), false)).toBeNull();
  });

  it("promessa para segunda às 10h: o lembrete sai às 9h30, não de madrugada", () => {
    const seg = p({ criadaEm: br("2026-12-23T17:50"), prometidaPara: br("2026-12-28T10:00") });
    expect(avisoDevido(seg, br("2026-12-27T23:00"), false)).toBeNull();
    expect(avisoDevido(seg, br("2026-12-28T07:30"), false)).toBeNull();
    expect(avisoDevido(seg, br("2026-12-28T09:32"), false)).toBe("lembrete");
  });

  it("venceu: cobra uma vez; depois de 1h, Rodrigo só quando o dono é o Gabriel", () => {
    expect(avisoDevido(p(), br("2026-12-28T12:01"), false)).toBe("vencida");
    const cobrada = p({ alertaEm: br("2026-12-28T12:01") });
    expect(avisoDevido(cobrada, br("2026-12-28T12:30"), true)).toBeNull();
    expect(avisoDevido(cobrada, br("2026-12-28T13:05"), true)).toBe("escalada");
    expect(avisoDevido(cobrada, br("2026-12-28T13:05"), false)).toBeNull();
    expect(avisoDevido({ ...cobrada, escaladaEm: br("2026-12-28T13:05") }, br("2026-12-28T17:00"), true)).toBeNull();
  });
});

describe("mensagem que retoma a conversa com a Heloísa", () => {
  it("só para quem espera o primeiro contato, não para quem espera algo específico", () => {
    expect(MOTIVOS_PROMESSA.filter(cabeRetomarConversa)).toEqual([
      "pediu_pessoa",
      "recusou_reuniao",
      "falta_dado",
      "analise_consultor",
    ]);
  });
});
