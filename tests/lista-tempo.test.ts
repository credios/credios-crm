import { describe, expect, it } from "vitest";

import { iniciais, nomeCurto } from "@/components/leads/lead-consultor";
import { atrasoDoLead, tempoRelativo, textoDeContato } from "@/lib/leads/tempo-relativo";

const AGORA = Date.parse("2026-11-30T15:00:00Z");
const atras = (ms: number) => new Date(AGORA - ms);
const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

describe("tempoRelativo", () => {
  it("minutos, horas e dias", () => {
    expect(tempoRelativo(atras(20_000), { agora: AGORA })).toBe("agora");
    expect(tempoRelativo(atras(12 * MIN), { agora: AGORA })).toBe("há 12 min");
    expect(tempoRelativo(atras(3 * HORA + 10 * MIN), { agora: AGORA })).toBe("há 3 h");
    expect(tempoRelativo(atras(1 * DIA + HORA), { agora: AGORA })).toBe("há 1 dia");
    expect(tempoRelativo(atras(12 * DIA), { agora: AGORA })).toBe("há 12 dias");
  });

  it("meses e anos", () => {
    expect(tempoRelativo(atras(45 * DIA), { agora: AGORA })).toBe("há 1 mês");
    expect(tempoRelativo(atras(100 * DIA), { agora: AGORA })).toBe("há 3 meses");
    expect(tempoRelativo(atras(400 * DIA), { agora: AGORA })).toBe("há 1 ano");
    expect(tempoRelativo(atras(800 * DIA), { agora: AGORA })).toBe("há 2 anos");
  });

  it("forma compacta cabe na coluna Criado", () => {
    expect(tempoRelativo(atras(3 * DIA), { agora: AGORA, compacto: true })).toBe("há 3 d");
    expect(tempoRelativo(atras(100 * DIA), { agora: AGORA, compacto: true })).toBe("há 3 m");
    expect(tempoRelativo(atras(800 * DIA), { agora: AGORA, compacto: true })).toBe("há 2 a");
    expect(tempoRelativo(atras(5 * HORA), { agora: AGORA, compacto: true })).toBe("há 5 h");
  });

  it("aceita texto ISO e data; vazio ou inválido dá texto vazio", () => {
    expect(tempoRelativo("2026-11-27T15:00:00Z", { agora: AGORA })).toBe("há 3 dias");
    expect(tempoRelativo(null)).toBe("");
    expect(tempoRelativo("não é data")).toBe("");
  });

  it("data no futuro (relógio adiantado) não fica negativa", () => {
    expect(tempoRelativo(new Date(AGORA + HORA), { agora: AGORA })).toBe("agora");
  });
});

describe("atrasoDoLead — um só sinal", () => {
  it("lead com contato recente não está atrasado", () => {
    expect(atrasoDoLead({ ultimoContato: atras(2 * DIA) }, { agora: AGORA })).toBeNull();
    expect(atrasoDoLead({ ultimoContato: atras(5 * DIA) }, { agora: AGORA })).toBeNull();
  });

  it("mais de 5 dias sem contato esfria", () => {
    const a = atrasoDoLead({ ultimoContato: atras(12 * DIA) }, { agora: AGORA });
    expect(a).toMatchObject({ tipo: "sem_contato", dias: 12, texto: "12 dias sem contato" });
    expect(a!.motivo).toBe("Sem contato há 12 dias.");
  });

  it("primeiro contato atrasado vale mais que esfriando e não usa a palavra SLA", () => {
    const a = atrasoDoLead(
      { slaAtrasado: true, ultimoContato: atras(20 * DIA) },
      { agora: AGORA },
    );
    expect(a).toMatchObject({ tipo: "primeiro_contato", texto: "1º contato atrasado" });
    expect(a!.motivo).not.toMatch(/SLA/);
  });

  it("lead sem nenhum contato e sem alerta não está atrasado", () => {
    expect(atrasoDoLead({ ultimoContato: null }, { agora: AGORA })).toBeNull();
  });

  it("lead encerrado nunca está atrasado", () => {
    expect(
      atrasoDoLead({ slaAtrasado: true, ultimoContato: atras(30 * DIA) }, { encerrado: true, agora: AGORA }),
    ).toBeNull();
  });
});

describe("textoDeContato", () => {
  it("devolve o atraso quando há", () => {
    const r = textoDeContato({ ultimoContato: atras(12 * DIA) }, { agora: AGORA });
    expect(r.texto).toBe("12 dias sem contato");
    expect(r.atraso).not.toBeNull();
  });
  it("devolve o tempo desde o último contato", () => {
    const r = textoDeContato({ ultimoContato: atras(3 * DIA) }, { agora: AGORA });
    expect(r).toEqual({ texto: "há 3 dias", atraso: null });
  });
  it('sem contato diz "sem contato"', () => {
    expect(textoDeContato({ ultimoContato: null }, { agora: AGORA })).toEqual({
      texto: "sem contato",
      atraso: null,
    });
  });
});

describe("nome do consultor na célula", () => {
  it("nome curto fica inteiro; o longo vira primeiro nome e inicial", () => {
    expect(nomeCurto("Rodrigo Audi")).toBe("Rodrigo Audi");
    expect(nomeCurto("Gabriel Meirelles")).toBe("Gabriel M.");
    expect(nomeCurto("Maria da Silva Pereira")).toBe("Maria P.");
    expect(nomeCurto("Gabriel")).toBe("Gabriel");
  });
  it("iniciais", () => {
    expect(iniciais("Rodrigo Audi")).toBe("RA");
    expect(iniciais("Maria da Silva Pereira")).toBe("MP");
    expect(iniciais("Ana")).toBe("AN");
    expect(iniciais(null)).toBe("?");
  });
});
