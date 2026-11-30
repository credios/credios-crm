import { describe, expect, it } from "vitest";

import {
  RECURSOS_DO_FILTRO,
  rotuloDaAcao,
  rotuloDoRecurso,
} from "@/components/audit/acoes-rotulo";

describe("rótulos da auditoria", () => {
  it("traduz as ações conhecidas", () => {
    expect(rotuloDaAcao("login")).toBe("Entrou no sistema");
    expect(rotuloDaAcao("lead_status_mudou")).toBe("Mudou a etapa de um lead");
    expect(rotuloDaAcao("lead_criado_manual")).toBe("Criou um lead à mão");
  });

  it("ação sem rótulo vira texto legível, nunca a chave crua", () => {
    expect(rotuloDaAcao("alguma_acao_nova")).toBe("Alguma acao nova");
    expect(rotuloDaAcao("alguma_acao_nova")).not.toMatch(/_/);
  });

  it("todo tipo de recurso do filtro tem nome em português", () => {
    for (const r of RECURSOS_DO_FILTRO) {
      expect(rotuloDoRecurso(r)).not.toBe(r);
      expect(rotuloDoRecurso(r)).not.toMatch(/_/);
    }
    expect(rotuloDoRecurso("regra_roteamento")).toBe("Regra de roteamento");
  });
});
