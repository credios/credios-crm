import { describe, expect, it } from "vitest";

import { variaveisDoAviso, variavelLimpa } from "@/lib/notifications/aviso-lead-texto";

describe("aviso ao consultor", () => {
  it("monta as cinco variáveis do modelo, na ordem", () => {
    expect(
      variaveisDoAviso({
        consultorNome: "Rodrigo Silva",
        perfil: "A1",
        leadNome: "Maria\nde  Souza",
        valorCreditoCentavos: 60_000_000,
        valorImovelCentavos: null,
      }),
    ).toEqual(["Rodrigo", "A1", "Maria de Souza", "R$ 600.000", "não informado"]);
  });

  it("nunca manda variável vazia", () => {
    expect(variavelLimpa("   ")).toBe("não informado");
  });
});
