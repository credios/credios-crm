import { describe, expect, it } from "vitest";

import { elegivelAgendaPublica } from "@/lib/agenda/prequal";
import { descreverPerfil } from "@/components/leads/perfil-badge";
import { marcaClasseImovel, marcaDividaLoteadora } from "@/lib/sdr/qualificacao";
import { decidirMidia, imovelForaDaPolitica, valorDoEvento, valorFaixaReais } from "@/lib/capi/regras";
import { minutosUteisEntre, primeiroInicioComAntecedencia } from "@/lib/horario-comercial";
import { calcularPerfil, ehPerfilA, type LeadParaPerfil, PERFIS_A } from "@/lib/leads/perfil";
import { matchesConditions } from "@/lib/routing/conditions";

const mi = 100_000_000;
const mil = 100_000;

describe("calcularPerfil", () => {
  const base = {
    produto: "CGI",
    valorImovelCentavos: 900 * mil,
    valorCreditoCentavos: 300 * mil,
    tipoImovel: "Apartamento",
    scoreCredito: 700 as number | null,
  };
  const p = (extra: Partial<LeadParaPerfil> = {}) => calcularPerfil({ ...base, ...extra });
  const aa = { valorImovelCentavos: 1500 * mil, valorCreditoCentavos: 700 * mil };

  it("A: imóvel de R$ 900 mil com crédito de R$ 300 mil; o número é o score", () => {
    expect(p()).toBe("A1");
    expect(p({ scoreCredito: 699 })).toBe("A2");
    expect(p({ scoreCredito: 600 })).toBe("A2");
    expect(p({ scoreCredito: 599 })).toBe("B");
    expect(p({ scoreCredito: null })).toBe("A");
  });
  it("AA: imóvel de R$ 1,5 mi com crédito de R$ 700 mil", () => {
    expect(p(aa)).toBe("AA1");
    expect(p({ ...aa, scoreCredito: 650 })).toBe("AA2");
    expect(p({ ...aa, scoreCredito: 400 })).toBe("B");
    expect(p({ ...aa, scoreCredito: null })).toBe("AA");
    expect(p({ ...aa, valorCreditoCentavos: 699 * mil })).toBe("A1");
    expect(p({ ...aa, valorImovelCentavos: 1499 * mil })).toBe("A1");
  });
  it("abaixo de um dos dois valores não tem categoria, com qualquer score", () => {
    expect(p({ valorImovelCentavos: 899 * mil })).toBe("padrao");
    expect(p({ valorImovelCentavos: 5000 * mil, valorCreditoCentavos: 299 * mil })).toBe("padrao");
    expect(p({ valorImovelCentavos: null })).toBe("padrao");
  });
  it("só imóvel residencial; o que o cliente confirmou vale mais que o cadastro", () => {
    for (const t of ["Casa", "Casa de rua", "Casa de condomínio", "Apartamento", "Terreno em condomínio"]) {
      expect(p({ tipoImovel: t })).toBe("A1");
    }
    for (const t of ["Sala comercial", "Galpão", "Loja", "Rural", "Outro", "Terreno", null]) {
      expect(p({ tipoImovel: t })).toBe("B");
    }
    const det = marcaClasseImovel;
    expect(p({ tipoImovel: "Terreno", tipoImovelDetalhes: det("terreno_em_condominio") })).toBe("A1");
    expect(p({ tipoImovel: "Terreno", tipoImovelDetalhes: det("terreno_fora_condominio") })).toBe("B");
    expect(p({ tipoImovel: "Casa de rua", tipoImovelDetalhes: det("comercial") })).toBe("B");
    expect(p({ tipoImovel: "Outro", tipoImovelDetalhes: det("residencial") })).toBe("A1");
    expect(
      p({
        tipoImovel: "Terreno",
        tipoImovelDetalhes: `${det("terreno_em_condominio")}\n${marcaDividaLoteadora("sim")}`,
      }),
    ).toBe("B");
  });
  it("sem perfil fora do CGI", () => {
    expect(p({ produto: "CONDOMINIO" })).toBeNull();
  });
  it("etiqueta: B e padrão não são Perfil A; o texto diz o critério", () => {
    expect(PERFIS_A.every(ehPerfilA)).toBe(true);
    expect([null, "B", "padrao"].some(ehPerfilA)).toBe(false);
    expect(descreverPerfil("AA2")).toBe(
      "Perfil AA2: imóvel residencial a partir de R$ 1,5 milhão e crédito a partir de R$ 700 mil; score de 600 a 699.",
    );
    expect(descreverPerfil("A")).toMatch(/score ainda não consultado/);
    expect(descreverPerfil("padrao")).toBeNull();
  });
});

describe("faixa de valor e decisão de mídia", () => {
  it("faixas do plano", () => {
    expect(valorFaixaReais(49_999_999)).toBeNull();
    expect(valorFaixaReais(50_000_000)).toBe(200);
    expect(valorFaixaReais(900 * mil)).toBe(500);
    expect(valorFaixaReais(1500 * mil)).toBe(1000);
    expect(valorFaixaReais(4 * mi)).toBe(1500);
    expect(valorDoEvento("SubmitApplication", mi)).toBe(4000);
    expect(valorDoEvento("SimDone", mi)).toBeNull();
  });

  it("Lead: imóvel residencial a partir de R$ 900 mil", () => {
    const lead = { produto: "CGI", valorImovelCentavos: 900 * mil, tipoImovel: "Casa de rua" };
    const nada = { lead: false, valor: null };
    expect(decidirMidia(lead)).toEqual({ lead: true, valor: 500 });
    expect(decidirMidia({ ...lead, valorImovelCentavos: 899 * mil })).toEqual(nada);
    expect(decidirMidia({ ...lead, tipoImovel: "Sala comercial" })).toEqual(nada);
    expect(decidirMidia({ ...lead, tipoImovel: "Terreno" })).toEqual(nada);
    expect(decidirMidia({ ...lead, status: "desqualificado" })).toEqual(nada);
    expect(decidirMidia({ ...lead, produto: "CONDOMINIO" })).toEqual(nada);
  });

  it("imóvel que parece digitado errado espera confirmação", () => {
    // Caso real de 25/12/2026: R$ 420 mil declarados como R$ 40 milhões.
    const lead = { produto: "CGI", valorImovelCentavos: 40 * mi, tipoImovel: "Apartamento" };
    const nada = { lead: false, valor: null };
    expect(decidirMidia(lead)).toEqual(nada);
    expect(decidirMidia({ ...lead, valorImovelCentavos: 20 * mi })).toEqual(nada);
    // Abaixo do corte segue como sempre.
    expect(decidirMidia({ ...lead, valorImovelCentavos: 20 * mi - 1 }).lead).toBe(true);
    // Confirmado pelo cliente ou pela equipe: vale.
    const vale = { lead: true, valor: 1500 };
    expect(decidirMidia(lead, { clienteConfirmou: true })).toEqual(vale);
    expect(decidirMidia({ ...lead, valoresRevisadoEm: new Date() })).toEqual(vale);
    // Corrigido para R$ 420 mil: nunca foi Lead.
    expect(decidirMidia({ ...lead, valorImovelCentavos: 420 * mil })).toEqual(nada);
    // Corrigir só a renda não confirma o imóvel; dizer que está tudo certo, sim.
    const revisado = { ...lead, valoresRevisadoEm: new Date(), valoresSuspeitos: { campos: { renda: true } } };
    expect(decidirMidia({ ...revisado, valoresRevisadoAcao: "dividido_por_1000" })).toEqual(nada);
    expect(decidirMidia({ ...revisado, valoresRevisadoAcao: "corrigido" })).toEqual(nada);
    expect(decidirMidia({ ...revisado, valoresRevisadoAcao: "mantido" })).toEqual(vale);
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
    valorCreditoCentavos: 300 * mil,
    valorImovelCentavos: 900 * mil,
    rendaMensalCentavos: 100_000,
    tipoImovel: "Apartamento",
  };
  it("vê a agenda mesmo com renda baixa; B segue a régua comum", () => {
    expect(elegivelAgendaPublica(base)).toBe(true);
    expect(elegivelAgendaPublica({ ...base, valorCreditoCentavos: 299 * mil })).toBe(false);
    expect(elegivelAgendaPublica({ ...base, tipoImovel: "Sala comercial" })).toBe(false);
    expect(elegivelAgendaPublica({ ...base, tipoImovel: "Rural" })).toBe(false);
  });
});

describe("roteamento por perfil", () => {
  const ctx = {
    valorCreditoCentavos: 700 * mil,
    valorImovelCentavos: 1500 * mil,
    estado: "SC",
    origem: null,
    tipoImovel: "Casa de rua",
  };
  it("perfil_in compara a categoria, sem o número do score", () => {
    expect(matchesConditions(ctx, { perfil_in: ["AA"] })).toBe(true);
    expect(matchesConditions(ctx, { perfil_in: ["A", "B"] })).toBe(false);
    expect(matchesConditions({ ...ctx, tipoImovel: "Galpão" }, { perfil_in: ["B"] })).toBe(true);
    expect(matchesConditions({ ...ctx, valorCreditoCentavos: 100 * mil }, { perfil_in: ["padrao"] })).toBe(true);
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
