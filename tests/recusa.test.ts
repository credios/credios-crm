import { describe, expect, it } from "vitest";

import { MOTIVOS_DESQUALIFICACAO } from "@/lib/constants";
import { motivoQuePodemosDizer, msgRecusa } from "@/lib/leads/recusa";

const caso = (motivo: string | null, saldo: number | null = null, imovel: number | null = 100_000_000) => ({
  motivoDesqualificacao: motivo,
  saldoDevedorCentavos: saldo,
  valorImovelCentavos: imovel,
});

describe("recusa ao cliente", () => {
  it("só localização, tipo de imóvel e saldo devedor alto são ditos", () => {
    expect(motivoQuePodemosDizer(caso("Localização fora da política"))).toMatch(/região/);
    expect(motivoQuePodemosDizer(caso("Imóvel não atende critérios"))).toMatch(/garantia/);
    expect(motivoQuePodemosDizer(caso("LTV muito alto", 50_000_000))).toMatch(/metade/);
    expect(motivoQuePodemosDizer(caso("LTV muito alto", 40_000_000))).toBeNull();
    expect(motivoQuePodemosDizer(caso("LTV muito alto", null))).toBeNull();
  });

  it("renda, restrição no nome e documentos nunca aparecem", () => {
    for (const m of [...MOTIVOS_DESQUALIFICACAO, "Qualquer outra coisa", null]) {
      const texto = msgRecusa("Ana", caso(m));
      expect(texto, String(m)).not.toMatch(/renda|restri|nome sujo|score|document|LTV/i);
      expect(texto).toMatch(/^Oi, Ana!/);
    }
  });

  it("a reunião cancelada só é citada quando existia", () => {
    expect(msgRecusa("", caso(null), { tinhaReuniao: true })).toMatch(/cancelada/);
    expect(msgRecusa("", caso(null))).not.toMatch(/cancelada/);
  });
});
