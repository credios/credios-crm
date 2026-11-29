import { describe, expect, it } from "vitest";

import { matchesConditions, regraDeCobertura } from "@/lib/routing/conditions";
import type { RoutingRule } from "@/lib/routing/types";

const ctx = {
  valorCreditoCentavos: null,
  valorImovelCentavos: null,
  estado: null,
  origem: null,
  tipoImovel: null,
};
const regra = (condicoes: RoutingRule["condicoes"], extra: Partial<RoutingRule> = {}): RoutingRule => ({
  id: "r",
  nome: "Férias",
  ativa: true,
  prioridade: 1000,
  condicoes,
  acao: "atribuir_usuario",
  parametros: { usuario_id: "u" },
  ...extra,
});

describe("regra temporária", () => {
  const dia23 = new Date("2026-12-24T02:59:00Z"); // 23/12 23:59 em Brasília
  const dia24 = new Date("2026-12-24T03:00:00Z"); // 24/12 00:00

  it("vale até o fim do último dia, no horário de Brasília", () => {
    expect(matchesConditions({ ...ctx, agora: dia23 }, { valida_ate: "2026-12-23" })).toBe(true);
    expect(matchesConditions({ ...ctx, agora: dia24 }, { valida_ate: "2026-12-23" })).toBe(false);
  });

  it("só a regra que tem apenas o prazo cobre a agenda e a Heloísa", () => {
    expect(regraDeCobertura([regra({ valida_ate: "2026-12-23" })], dia23)?.id).toBe("r");
    expect(regraDeCobertura([regra({ valida_ate: "2026-12-23" })], dia24)).toBeNull();
    expect(regraDeCobertura([regra({ valida_ate: "2026-12-23", perfil_in: ["A1"] })], dia23)).toBeNull();
    expect(regraDeCobertura([regra({})], dia23)).toBeNull();
    expect(regraDeCobertura([regra({ valida_ate: "2026-12-23" }, { ativa: false })], dia23)).toBeNull();
  });
});
