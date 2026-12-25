import { describe, expect, it } from "vitest";

import { ehContatoDoConsultor } from "@/lib/leads/contato-consultor";
import { msgConsultorAssumiu } from "@/lib/sdr/fluxo";

const c = (tipo: string, metadata?: unknown, conteudo?: string) => ehContatoDoConsultor({ tipo, metadata, conteudo });

describe("ehContatoDoConsultor (owner, 29/11/2026)", () => {
  it("mensagem, reunião, contato registrado, status e 'Assumi' desligam a Heloísa", () => {
    for (const tipo of ["whatsapp_enviado", "whatsapp_recebido", "email", "reuniao", "contato", "mudanca_status"]) {
      expect(c(tipo)).toBe(true);
    }
    expect(c("evento_sistema", { assumiu: true })).toBe(true);
    expect(c("anotacao", { contato: true })).toBe(true);
    expect(c("evento_sistema", {}, "Lead criado manualmente por Rodrigo")).toBe(true);
  });

  it("ligação: atendida conta; não atendida não", () => {
    expect(c("ligacao", { atendida: true })).toBe(true);
    expect(c("ligacao", { atendeu: true })).toBe(true);
    expect(c("ligacao")).toBe(true);
    expect(c("ligacao", { atendida: false })).toBe(false);
    expect(c("ligacao", { atendeu: false })).toBe(false);
  });

  it("ter dono, anotação interna, bastidor e consultas não contam", () => {
    for (const tipo of ["mudanca_atribuicao", "anotacao", "contato_banco", "analise_credito_solicitada", "vistoria_realizada", "evento_sistema"]) {
      expect(c(tipo)).toBe(false);
    }
  });
});

describe("aviso único de que o consultor assumiu", () => {
  it("cita o consultor e só se apresenta se ainda não tinha falado", () => {
    const m = msgConsultorAssumiu("Ana", "Rodrigo Silva", true);
    expect(m).toBe("Oi, Ana! Rodrigo já está em contato com você e vai cuidar de todo o seu atendimento a partir daqui. Já avisei sobre a sua mensagem 🙂");
    expect(msgConsultorAssumiu("Ana", null, false)).toMatch(/Heloísa.*Nossa equipe de consultoria já está em contato/);
  });
});
