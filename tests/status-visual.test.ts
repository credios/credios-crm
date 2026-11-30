import { describe, expect, it } from "vitest";

import {
  STATUS_PADRAO,
  statusRotulo,
  statusVisual,
  type StatusRef,
} from "@/lib/status/visual";

describe("statusVisual", () => {
  it("o primeiro status ativo é a entrada", () => {
    expect(statusVisual("novo")).toEqual({ fase: "entrada", fracao: 0 });
  });

  it("os intermediários viram andamento, com fatia crescente", () => {
    const fatias = [
      "aguardando_resposta",
      "conversa_inicial",
      "reuniao_agendada",
      "aguardando_documentacao",
      "documentacao_enviada",
      "aguardando_cadastro",
      "em_negociacao",
    ].map((k) => statusVisual(k).fracao);
    // 8 etapas em andamento: fatias de 1 a 5, nunca decrescentes.
    expect(fatias.every((f) => f >= 1 && f <= 5)).toBe(true);
    expect([...fatias].sort((a, b) => a - b)).toEqual(fatias);
    expect(fatias[fatias.length - 1]).toBe(5);
  });

  it("fechado é ganho; perdido e desqualificado são encerrados", () => {
    expect(statusVisual("fechado").fase).toBe("ganho");
    expect(statusVisual("perdido").fase).toBe("encerrado");
    expect(statusVisual("desqualificado").fase).toBe("encerrado");
  });

  it("chave fora da configuração é desconhecida", () => {
    expect(statusVisual("inventado").fase).toBe("desconhecido");
  });

  it("status criado pelo admin cai no lugar certo do funil, sem código novo", () => {
    const comNovo: StatusRef[] = [
      ...STATUS_PADRAO,
      { key: "analise_juridica", ordem: 55, ativo: true, eTerminal: false },
    ];
    const v = statusVisual("analise_juridica", comNovo);
    expect(v.fase).toBe("andamento");
    const antes = statusVisual("documentacao_enviada", comNovo).fracao;
    const depois = statusVisual("em_negociacao", comNovo).fracao;
    expect(v.fracao).toBeGreaterThanOrEqual(antes);
    expect(v.fracao).toBeLessThanOrEqual(depois);
  });

  it("status terminal criado pelo admin é encerrado", () => {
    const comNovo: StatusRef[] = [
      ...STATUS_PADRAO,
      { key: "sem_interesse", ordem: 110, ativo: true, eTerminal: true },
    ];
    expect(statusVisual("sem_interesse", comNovo).fase).toBe("encerrado");
  });

  it("um status desativado ainda tem lugar no funil", () => {
    const desativado: StatusRef[] = STATUS_PADRAO.map((s) =>
      s.key === "documentacao_enviada" ? { ...s, ativo: false } : s,
    );
    expect(statusVisual("documentacao_enviada", desativado).fase).toBe("andamento");
  });

  it("se o primeiro status for desativado, o próximo ativo vira a entrada", () => {
    const semNovo: StatusRef[] = STATUS_PADRAO.map((s) =>
      s.key === "novo" ? { ...s, ativo: false } : s,
    );
    expect(statusVisual("aguardando_resposta", semNovo).fase).toBe("entrada");
  });
});

describe("statusRotulo", () => {
  it("usa o nome da configuração do admin", () => {
    const renomeado: StatusRef[] = STATUS_PADRAO.map((s) =>
      s.key === "em_negociacao" ? { ...s, label: "Negociando com bancos" } : s,
    );
    expect(statusRotulo("em_negociacao", renomeado)).toBe("Negociando com bancos");
  });

  it("cai no padrão e, por fim, em texto legível", () => {
    expect(statusRotulo("novo", STATUS_PADRAO, { novo: "Novo" })).toBe("Novo");
    expect(statusRotulo("em_analise_juridica", STATUS_PADRAO)).toBe("Em analise juridica");
  });
});
