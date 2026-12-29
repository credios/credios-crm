import { describe, expect, it } from "vitest";

import { maskMetadataInteracao } from "@/lib/auth/mascaramento";
import {
  clientesPermitidos,
  cortar,
  eventoPermitido,
  lerToken,
  motivoDeRecusa,
  semDadosRestritos,
  textoDaMensagem,
  voltaPermitida,
} from "@/lib/mcp/regras";

const EU = "00000000-0000-4000-8000-000000000001";
const SESSAO = "00000000-0000-4000-8000-0000000000aa";
const EMISSOR = "https://x.supabase.co/auth/v1";
const esperado = { emissor: EMISSOR, clientes: ["claude-1"] };
const claims = {
  iss: EMISSOR,
  role: "authenticated",
  client_id: "claude-1",
  sub: EU,
  session_id: SESSAO,
  exp: 2_000_000_000,
};

describe("token do conector", () => {
  it("aceita o token emitido para o Claude", () => {
    expect(lerToken(claims, esperado)).toEqual({
      usuarioId: EU,
      sessaoId: SESSAO,
      clienteId: "claude-1",
      expiraEm: 2_000_000_000,
    });
  });

  it("recusa login comum do CRM, outro app, outro emissor e dados tortos", () => {
    const sem = (chave: string) => Object.fromEntries(Object.entries(claims).filter(([k]) => k !== chave));
    expect(lerToken(null, esperado)).toBeNull();
    for (const chave of Object.keys(claims)) expect(lerToken(sem(chave), esperado), chave).toBeNull();
    expect(lerToken({ ...claims, client_id: "outro" }, esperado)).toBeNull();
    expect(lerToken({ ...claims, iss: "https://mal.co/auth/v1" }, esperado)).toBeNull();
    expect(lerToken({ ...claims, role: "service_role" }, esperado)).toBeNull();
    expect(lerToken({ ...claims, sub: "1' or 1=1" }, esperado)).toBeNull();
  });

  it("sem cliente configurado, ninguém entra", () => {
    expect(clientesPermitidos(undefined)).toEqual([]);
    expect(clientesPermitidos(" , ")).toEqual([]);
    expect(clientesPermitidos("a, b")).toEqual(["a", "b"]);
    expect(lerToken(claims, { emissor: EMISSOR, clientes: [] })).toBeNull();
  });
});

describe("quem pode usar", () => {
  it("só consultor ativo e sem 2FA", () => {
    expect(motivoDeRecusa({ ativo: true, perfil: "consultor", tem2fa: false })).toBeNull();
    expect(motivoDeRecusa({ ativo: false, perfil: "consultor", tem2fa: false })).toMatch(/desativado/);
    expect(motivoDeRecusa({ ativo: true, perfil: "consultor", tem2fa: true })).toMatch(/duas etapas/);
    for (const perfil of ["admin", "gerente", "marketing"] as const) {
      expect(motivoDeRecusa({ ativo: true, perfil, tem2fa: false }), perfil).toMatch(/só para consultores/);
    }
  });

  it("a volta é só para o Claude", () => {
    expect(voltaPermitida("https://claude.ai/api/mcp/auth_callback?code=1")).toBe(true);
    expect(voltaPermitida("https://claude.com/api/mcp/auth_callback")).toBe(true);
    for (const u of ["http://claude.ai/x", "https://claude.ai.mal.co/x", "https://mal.co/claude.ai", "javascript:1", ""]) {
      expect(voltaPermitida(u), u).toBe(false);
    }
  });
});

describe("texto livre", () => {
  it("tira CPF com e sem pontuação", () => {
    // 529.982.247-25 é o CPF de exemplo clássico (dígitos válidos).
    for (const cpf of ["529.982.247-25", "52998224725", "529 982 247 25", "529982247-25", "529.982.247/25"]) {
      expect(semDadosRestritos(`meu cpf é ${cpf}, ok?`), cpf).toBe("meu cpf é [CPF omitido], ok?");
    }
    // Pontuado como CPF sai mesmo com dígito errado (digitação do cliente).
    expect(semDadosRestritos("cpf 111.222.333-44")).toBe("cpf [CPF omitido]");
  });

  it("não mexe em telefone, valor, CNPJ e data", () => {
    for (const t of [
      "me liga no 47999990001 ou +55 47 99999-0001",
      "quero R$ 500.000,00 com imóvel de R$ 1.200.000",
      "CNPJ 12.345.678/0001-90",
      "reunião em 28/12/2026 às 14:30",
      "nome no Serasa desde 2024, dívida de R$ 5.000",
    ]) {
      expect(semDadosRestritos(t)).toBe(t);
    }
  });

  it("tira o número do score", () => {
    expect(semDadosRestritos("score do cliente: 712, bom")).toBe("score do cliente: [omitido], bom");
    expect(semDadosRestritos("Serasa 1000")).toBe("Serasa [omitido]");
    expect(semDadosRestritos("ele tem 650 pontos de score")).toBe("ele tem [omitido] pontos de score");
  });

  it("vazio vira null e texto longo é cortado", () => {
    expect(semDadosRestritos("")).toBeNull();
    expect(cortar("abc", 3)).toBe("abc");
    expect(cortar("abcdef", 3)).toBe("abc… [texto cortado]");
  });
});

describe("eventos do histórico", () => {
  const ev = (kind: string | null, conteudo = "x") => ({
    tipo: "evento_sistema",
    conteudo,
    metadata: kind ? { kind } : null,
  });

  it("score, bureau, pré-análise e evento desconhecido ficam de fora", () => {
    for (const k of ["score_consultado", "score_gate", "score_solicitado", "cadastro_pf_consultado", "conversao_gate", "lead_validado", "pre_analise", "pre_analise_falhou", "inventado"]) {
      expect(eventoPermitido(ev(k)), k).toBe(false);
    }
    expect(eventoPermitido(ev(null, "Score de crédito consultado"))).toBe(false);
    expect(eventoPermitido(ev(null, "Comissão registrada"))).toBe(false);
    expect(eventoPermitido(ev(null, "Banco/proposta atualizado: Banco X (aprovado)"))).toBe(false);
    expect(
      eventoPermitido({
        tipo: "mudanca_atribuicao",
        conteudo: "Atribuído a Ana pela Heloísa (qualificado — análise manual por score).",
        metadata: null,
      }),
    ).toBe(false);
  });

  it("o resto aparece", () => {
    expect(eventoPermitido(ev(null, "Lead criado via webhook"))).toBe(true);
    expect(eventoPermitido(ev("simulacao_gerada"))).toBe(true);
    expect(eventoPermitido({ tipo: "ligacao", conteudo: "falei", metadata: null })).toBe(true);
    expect(eventoPermitido({ tipo: "mudanca_status", conteudo: "Status alterado de novo para perdido", metadata: { para: "perdido" } })).toBe(true);
  });
});

describe("comissão nos detalhes do histórico", () => {
  const fechamento = {
    de: "em_negociacao",
    para: "fechado",
    banco: "Banco X",
    valor_liberado_centavos: 100,
    comissao_centavos: 7,
    data_fechamento: "2026-12-01",
  };

  it("consultor e gerente não recebem banco, valor liberado nem comissão", () => {
    for (const p of ["consultor", "gerente"] as const) {
      expect(maskMetadataInteracao(fechamento, p), p).toEqual({
        de: "em_negociacao",
        para: "fechado",
        data_fechamento: "2026-12-01",
      });
    }
  });

  it("marketing perde só a comissão; admin vê tudo", () => {
    expect(maskMetadataInteracao(fechamento, "marketing")).not.toHaveProperty("comissao_centavos");
    expect(maskMetadataInteracao(fechamento, "marketing")).toHaveProperty("banco", "Banco X");
    expect(maskMetadataInteracao(fechamento, "admin")).toEqual(fechamento);
  });

  it("não muda o original nem o banco de um envio a banco", () => {
    maskMetadataInteracao(fechamento, "consultor");
    expect(fechamento.comissao_centavos).toBe(7);
    expect(maskMetadataInteracao({ banco: "Banco Y" }, "consultor")).toEqual({ banco: "Banco Y" });
    expect(maskMetadataInteracao(null, "consultor")).toBeNull();
  });
});

describe("mensagem com arquivo", () => {
  it("foto e PDF viram etiqueta, com nome e legenda", () => {
    expect(textoDaMensagem(null, { mime: "image/jpeg" })).toBe("[Foto]");
    expect(textoDaMensagem("frente do imóvel", { mime: "image/jpeg", nome: null })).toBe("[Foto] frente do imóvel");
    expect(textoDaMensagem(null, { mime: "application/pdf", nome: "matricula.pdf" })).toBe("[PDF: matricula.pdf]");
    expect(textoDaMensagem("x", { mime: "text/plain" })).toBe("[Arquivo] x");
  });

  it("mensagem sem arquivo sai como está", () => {
    expect(textoDaMensagem("oi", null)).toBe("oi");
    expect(textoDaMensagem("🎤 pode ser amanhã", null)).toBe("🎤 pode ser amanhã");
    expect(textoDaMensagem(null, null)).toBeNull();
  });

  it("CPF no nome do arquivo também é trocado", () => {
    const texto = textoDaMensagem(null, { mime: "application/pdf", nome: "CPF 529.982.247-25.pdf" });
    expect(semDadosRestritos(texto)).toBe("[PDF: CPF [CPF omitido].pdf]");
  });
});
