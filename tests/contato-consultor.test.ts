import { describe, expect, it } from "vitest";

import { ehContatoDoConsultor } from "@/lib/leads/contato-consultor";
import { msgConsultorAssumiu, msgMudarReuniaoComConsultor } from "@/lib/sdr/fluxo";
import { heloisaCedeVez } from "@/lib/whatsapp/chaves";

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
  const rodrigo = { nome: "Rodrigo", numero: "5547933852630", artigo: "o" as const };

  it("diz com quem o cliente fala e por onde", () => {
    const m = msgConsultorAssumiu("Ana", rodrigo, true);
    expect(m).toMatch(/^Oi, Ana! O seu atendimento agora é com o Rodrigo/);
    expect(m).toContain("WhatsApp do Rodrigo: (47) 93385-2630\nhttps://wa.me/5547933852630");
    expect(m).not.toContain("Heloísa");
  });

  it("só se apresenta se ainda não tinha falado; sem número ou sem consultor, a frase fecha", () => {
    expect(msgConsultorAssumiu("Ana", rodrigo, false)).toContain("Aqui é a Heloísa");
    const semNumero = msgConsultorAssumiu("Ana", { nome: "Bia", numero: null, artigo: "" }, true);
    expect(semNumero).toContain("agora é com Bia");
    expect(semNumero).not.toMatch(/wa\.me|WhatsApp/);
    expect(msgConsultorAssumiu("Ana", null, true)).toContain("equipe de consultoria");
  });

  it("pedido para mudar a reunião vai para o consultor, com o contato", () => {
    expect(msgMudarReuniaoComConsultor(rodrigo)).toContain("https://wa.me/5547933852630");
    expect(msgMudarReuniaoComConsultor(null)).toContain("o consultor");
  });

  it("a chave vale para todos, a menos que alguém desligue", () => {
    const antes = process.env.HELOISA_CEDE_VEZ;
    const com = (v: string | undefined) => {
      if (v === undefined) delete process.env.HELOISA_CEDE_VEZ;
      else process.env.HELOISA_CEDE_VEZ = v;
      return heloisaCedeVez("5547999990000");
    };
    expect([com(undefined), com(""), com("on"), com("off"), com("47 99999-0000"), com("47 98888-1111")]).toEqual([
      true, true, true, false, true, false,
    ]);
    if (antes === undefined) delete process.env.HELOISA_CEDE_VEZ;
    else process.env.HELOISA_CEDE_VEZ = antes;
  });
});
