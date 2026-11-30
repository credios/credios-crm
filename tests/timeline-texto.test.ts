import { describe, expect, it } from "vitest";

import { textoDaInteracao, type RotulosTimeline } from "@/lib/leads/timeline-texto";

const rotulos: RotulosTimeline = {
  status: {
    novo: "Novo",
    aguardando_resposta: "Aguardando resposta",
    reuniao_agendada: "Reunião agendada",
    perdido: "Perdido",
  },
  usuarios: {
    "697810d6-834f-4c6a-a85d-b88f236947f7": "Rodrigo",
    "11111111-2222-4333-8444-555555555555": "Gabriel",
  },
};

const sistema = (tipo: string, conteudo: string) => ({ tipo, conteudo });

describe("textoDaInteracao", () => {
  it("mudança de status usa os nomes, não as chaves", () => {
    expect(
      textoDaInteracao(
        sistema("mudanca_status", "Status alterado de novo para aguardando_resposta"),
        rotulos,
      ),
    ).toBe("Status: Novo → Aguardando resposta");
  });

  it("mantém o complemento entre parênteses", () => {
    expect(
      textoDaInteracao(
        sistema(
          "mudanca_status",
          "Status alterado de aguardando_resposta para perdido (automático — decisão de fim de cadência ignorada há 7d)",
        ),
        rotulos,
      ),
    ).toBe(
      "Status: Aguardando resposta → Perdido (automático — decisão de fim de cadência ignorada há 7d)",
    );
  });

  it("status desconhecido vira texto legível", () => {
    expect(
      textoDaInteracao(sistema("mudanca_status", "Status alterado de novo para em_analise_juridica"), rotulos),
    ).toBe("Status: Novo → Em analise juridica");
  });

  it("atribuição troca o identificador pelo nome", () => {
    expect(
      textoDaInteracao(
        sistema(
          "mudanca_atribuicao",
          "Lead atribuído (de pool para 697810d6-834f-4c6a-a85d-b88f236947f7)",
        ),
        rotulos,
      ),
    ).toBe("Atribuído a Rodrigo (estava sem dono)");
  });

  it("reatribuição mostra quem tinha antes", () => {
    expect(
      textoDaInteracao(
        sistema(
          "mudanca_atribuicao",
          "Lead atribuído (de 11111111-2222-4333-8444-555555555555 para 697810d6-834f-4c6a-a85d-b88f236947f7)",
        ),
        rotulos,
      ),
    ).toBe("Atribuído a Rodrigo (antes: Gabriel)");
  });

  it("usuário desconhecido não vaza identificador", () => {
    const t = textoDaInteracao(
      sistema(
        "mudanca_atribuicao",
        "Lead atribuído (de pool para aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee)",
      ),
      rotulos,
    );
    expect(t).toBe("Atribuído a outro consultor (estava sem dono)");
  });

  it("voltar para sem dono", () => {
    expect(
      textoDaInteracao(sistema("mudanca_atribuicao", "Lead movido para pool não-atribuído"), rotulos),
    ).toBe("Voltou para sem dono");
  });

  it("criação pelo site sem regra", () => {
    expect(
      textoDaInteracao(sistema("evento_sistema", "Lead criado via webhook (pool_default)"), rotulos),
    ).toBe("Chegou pelo site. Ficou sem dono: nenhuma regra de distribuição se aplicou.");
  });

  it("criação pelo site com regra e duplicidade", () => {
    expect(
      textoDaInteracao(
        sistema(
          "evento_sistema",
          "Lead criado via webhook (3c1f0a52-0000-4000-8000-000000000000) — possível duplicidade por CPF/CNPJ",
        ),
        rotulos,
      ),
    ).toBe("Chegou pelo site. Foi distribuído por uma regra. Possível duplicidade por CPF ou CNPJ.");
  });

  it("criação manual", () => {
    expect(
      textoDaInteracao(
        sistema("evento_sistema", "Lead criado manualmente por Gabriel (engine: pool_default)"),
        rotulos,
      ),
    ).toBe("Criado por Gabriel.");
  });

  it("Heloísa deixou de conduzir", () => {
    expect(
      textoDaInteracao(
        sistema("evento_sistema", "Bot cedeu a vez: o consultor fez contato — a Heloísa não conduz mais"),
        rotulos,
      ),
    ).toBe("A Heloísa parou de conduzir: o consultor fez contato — a Heloísa não conduz mais");
  });

  it("texto digitado por gente não é mexido", () => {
    const livre = "Cliente disse que novo ou perdido não importa, aguardando_resposta do banco";
    expect(textoDaInteracao({ tipo: "ligacao", conteudo: livre }, rotulos)).toBe(livre);
  });

  it("conteúdo vazio devolve nulo", () => {
    expect(textoDaInteracao({ tipo: "evento_sistema", conteudo: null }, rotulos)).toBeNull();
    expect(textoDaInteracao({ tipo: "evento_sistema", conteudo: "" }, rotulos)).toBeNull();
  });

  it("evento desconhecido: troca só chaves com sublinhado e UUIDs", () => {
    expect(
      textoDaInteracao(
        sistema("evento_sistema", "Reunião marcada; lead foi para reuniao_agendada por 697810d6-834f-4c6a-a85d-b88f236947f7"),
        rotulos,
      ),
    ).toBe("Reunião marcada; lead foi para Reunião agendada por Rodrigo");
  });
});
