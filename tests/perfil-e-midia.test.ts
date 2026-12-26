import { describe, expect, it } from "vitest";

import { elegivelAgendaPublica } from "@/lib/agenda/prequal";
import { marcaDividaLoteadora } from "@/lib/sdr/qualificacao";
import { decidirMidia, imovelForaDaPolitica, valorDoEvento, valorFaixaReais } from "@/lib/capi/regras";
import { minutosUteisEntre, primeiroInicioComAntecedencia } from "@/lib/horario-comercial";
import { calcularPerfil } from "@/lib/leads/perfil";
import { matchesConditions } from "@/lib/routing/conditions";

const mi = 100_000_000;
const mil = 100_000;

describe("calcularPerfil", () => {
  const p = (imovel: number, credito: number, produto = "CGI") =>
    calcularPerfil({ produto, valorImovelCentavos: imovel, valorCreditoCentavos: credito });

  it("A1: pedido ≥ 500 mil com imóvel ≥ 1 mi, ou imóvel ≥ 2 mi", () => {
    expect(p(mi, 500 * mil)).toBe("A1");
    expect(p(2 * mi, 100 * mil)).toBe("A1");
  });
  it("A2: imóvel de 1 a 2 mi com pedido menor", () => {
    expect(p(mi, 499 * mil)).toBe("A2");
  });
  it("padrão abaixo de 1 mi; sem perfil fora do CGI", () => {
    expect(p(99 * 1_000_000, 600 * mil)).toBe("padrao");
    expect(p(3 * mi, mi, "CONDOMINIO")).toBeNull();
  });
});

describe("faixa de valor e decisão de mídia", () => {
  it("faixas do plano", () => {
    expect(valorFaixaReais(49_999_999)).toBeNull();
    expect(valorFaixaReais(50_000_000)).toBe(200);
    expect(valorFaixaReais(mi)).toBe(500);
    expect(valorFaixaReais(2 * mi)).toBe(1000);
    expect(valorFaixaReais(4 * mi)).toBe(1500);
    expect(valorDoEvento("SubmitApplication", mi)).toBe(4000);
    expect(valorDoEvento("SimDone", mi)).toBeNull();
  });

  it("LeadPlus exige Perfil A, score ≥ 650 conhecido e imóvel na política", () => {
    const lead = { produto: "CGI", valorImovelCentavos: mi, tipoImovel: "Casa de rua" };
    expect(decidirMidia(lead, 650)).toEqual({ lead: true, leadPlus: true, valor: 500 });
    expect(decidirMidia(lead, 649).leadPlus).toBe(false);
    expect(decidirMidia(lead, null)).toMatchObject({ lead: true, leadPlus: false });
    expect(decidirMidia({ ...lead, tipoImovel: "Rural" }, 800).leadPlus).toBe(false);
    expect(decidirMidia({ ...lead, valorImovelCentavos: 80_000_000 }, 800).leadPlus).toBe(false);
  });

  it("imóvel que parece digitado errado espera confirmação", () => {
    // Caso real de 25/12/2026: R$ 420 mil declarados como R$ 40 milhões.
    const lead = {
      produto: "CGI",
      valorImovelCentavos: 40 * mi,
      valorCreditoCentavos: 250 * mil,
      tipoImovel: "Apartamento",
    };
    const nada = { lead: false, leadPlus: false, valor: null };
    expect(decidirMidia(lead, 668)).toEqual(nada);
    expect(decidirMidia({ ...lead, valorImovelCentavos: 20 * mi }, 668)).toEqual(nada);
    // Abaixo do corte segue como sempre.
    expect(decidirMidia({ ...lead, valorImovelCentavos: 20 * mi - 1 }, 668).lead).toBe(true);
    // Confirmado pelo cliente ou pela equipe: vale.
    const vale = { lead: true, leadPlus: true, valor: 1500 };
    expect(decidirMidia(lead, 668, { clienteConfirmou: true })).toEqual(vale);
    expect(decidirMidia({ ...lead, valoresRevisadoEm: new Date() }, 668)).toEqual(vale);
    // Corrigido para R$ 420 mil: nunca foi Lead.
    expect(decidirMidia({ ...lead, valorImovelCentavos: 420 * mil }, 668)).toEqual(nada);
    // Corrigir só a renda não confirma o imóvel; dizer que está tudo certo, sim.
    const revisado = { ...lead, valoresRevisadoEm: new Date(), valoresSuspeitos: { campos: { renda: true } } };
    expect(decidirMidia({ ...revisado, valoresRevisadoAcao: "dividido_por_1000" }, 668)).toEqual(nada);
    expect(decidirMidia({ ...revisado, valoresRevisadoAcao: "corrigido" }, 668)).toEqual(nada);
    expect(decidirMidia({ ...revisado, valoresRevisadoAcao: "mantido" }, 668)).toEqual(vale);
    // Confirmar o valor não passa por cima do score.
    expect(decidirMidia(lead, 540, { clienteConfirmou: true })).toEqual(nada);
  });

  it("terreno só dentro de condomínio", () => {
    expect(imovelForaDaPolitica("Terreno")).toBe(true);
    expect(imovelForaDaPolitica("Terreno em condomínio")).toBe(false);
    expect(imovelForaDaPolitica("Sala comercial")).toBe(false);
    expect(imovelForaDaPolitica("Terreno em condomínio", marcaDividaLoteadora("sim"))).toBe(true);
    expect(imovelForaDaPolitica("Terreno em condomínio", marcaDividaLoteadora("nao"))).toBe(false);
  });
});

describe("agenda do Perfil A", () => {
  const base = {
    valorCreditoCentavos: 600 * mil,
    valorImovelCentavos: 2 * mi,
    rendaMensalCentavos: 100_000,
    tipoImovel: "Sala comercial",
  };
  it("vê a agenda mesmo com imóvel comercial e renda baixa; rural não", () => {
    expect(elegivelAgendaPublica(base)).toBe(true);
    expect(elegivelAgendaPublica({ ...base, tipoImovel: "Rural" })).toBe(false);
    expect(elegivelAgendaPublica({ ...base, valorImovelCentavos: 80_000_000 })).toBe(false);
  });
});

describe("roteamento por perfil", () => {
  const ctx = {
    valorCreditoCentavos: 100 * mil,
    valorImovelCentavos: mi,
    estado: "SC",
    origem: null,
    tipoImovel: null,
  };
  it("perfil_in casa com o perfil calculado", () => {
    expect(matchesConditions(ctx, { perfil_in: ["A2"] })).toBe(true);
    expect(matchesConditions(ctx, { perfil_in: ["A1"] })).toBe(false);
  });
});

describe("minutos de horário comercial", () => {
  // 2026-12-07 é segunda-feira; BRT = UTC-3.
  it("conta só das 8h às 18h em dia útil", () => {
    const sexta = new Date("2026-12-04T20:50:00Z"); // sex 17:50
    const segunda = new Date("2026-12-07T11:10:00Z"); // seg 08:10
    expect(minutosUteisEntre(sexta, segunda)).toBe(20);
  });
  it("zero no fim de semana", () => {
    expect(
      minutosUteisEntre(new Date("2026-12-05T13:00:00Z"), new Date("2026-12-05T15:00:00Z")),
    ).toBe(0);
  });
});

describe("antecedência mínima de reunião: 2 horas úteis", () => {
  const brt = (s: string) => new Date(`${s}-03:00`);
  const em = (s: string) => primeiroInicioComAntecedencia(brt(s)).toISOString();
  // 2026-12-04 é sexta; 2026-12-07 é segunda.
  it("dentro do expediente soma 2 horas", () => {
    expect(em("2026-12-07T10:00:00")).toBe(brt("2026-12-07T12:00:00").toISOString());
  });
  it("fim do dia joga o resto para o dia útil seguinte", () => {
    expect(em("2026-12-07T17:00:00")).toBe(brt("2026-12-08T09:00:00").toISOString());
  });
  it("sexta à tarde e fim de semana só liberam na segunda", () => {
    expect(em("2026-12-04T17:30:00")).toBe(brt("2026-12-07T09:30:00").toISOString());
    expect(em("2026-12-05T11:00:00")).toBe(brt("2026-12-07T10:00:00").toISOString());
  });
});
