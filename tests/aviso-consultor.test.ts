import { describe, expect, it } from "vitest";

import { variaveisDoAviso, variavelLimpa, situacaoDaReuniao, variaveisDaReuniao } from "@/lib/notifications/aviso-lead-texto";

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

describe("aviso de reunião ao consultor", () => {
  it("monta as 8 variáveis do modelo, sem quebra de linha", () => {
    const v = variaveisDaReuniao({
      consultorNome: "Rodrigo Silva",
      situacao: situacaoDaReuniao(false, "site"),
      leadNome: "Fulano\nde Tal",
      perfil: "A1",
      produto: "CGI",
      inicio: new Date("2026-12-07T17:00:00Z"),
      telefone: "+55 11 99999-9999",
      valorCreditoCentavos: 60_000_000,
      valorImovelCentavos: 150_000_000,
      tipoImovel: "Apartamento",
      cidade: "Blumenau",
      estado: "SC",
      meetLink: "https://meet.google.com/abc-defg-hij",
    });
    expect(v).toEqual([
      "Rodrigo",
      "marcada pelo cliente no site",
      "Fulano de Tal (lead A1)",
      "segunda-feira, 07/12 às 14:00",
      "+55 11 99999-9999",
      "R$ 600.000",
      "R$ 1.500.000 · Apartamento · Blumenau/SC",
      "https://meet.google.com/abc-defg-hij",
    ]);
  });

  it("cliente pediu telefone: o aviso diz que é o consultor quem liga, sem link", () => {
    const v = variaveisDaReuniao({
      consultorNome: "Rodrigo Silva",
      situacao: situacaoDaReuniao(false, "heloisa"),
      leadNome: "Fulana",
      perfil: null,
      produto: "CGI",
      inicio: new Date("2026-12-29T20:30:00Z"),
      telefone: "+55 11 99999-9999",
      valorCreditoCentavos: null,
      valorImovelCentavos: null,
      tipoImovel: null,
      cidade: null,
      estado: null,
      meetLink: "https://meet.google.com/abc-defg-hij",
      porTelefone: true,
    });
    expect(v.at(-1)).toMatch(/por TELEFONE/);
    expect(v.join(" ")).not.toContain("meet.google");
  });
  it("diz quando foi remarcada ou marcada com a Heloísa", () => {
    expect(situacaoDaReuniao(true, "site")).toContain("remarcada");
    expect(situacaoDaReuniao(false, null)).toContain("Heloísa");
  });
});
