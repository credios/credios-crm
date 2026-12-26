import { describe, expect, it } from "vitest";

import { resumoPeriodoAtividades } from "@/lib/atividades/filters";
import { totaisDaEquipe } from "@/lib/atividades/totais";
import { carimboDados, formatarDuracaoHoras } from "@/lib/reports/formatacao";
import { hrefVerLista, toneSaude } from "@/lib/reports/saude";
import { variacaoDoComparativo, variacaoStat } from "@/lib/reports/variacao";
import { listLeadsQuerySchema } from "@/lib/validators/lead";

describe("coluna Variação do comparativo de períodos", () => {
  it("período anterior quase sem leads: não mostra percentual (2 → 876 era +43.700%)", () => {
    const semBase = { comparavel: false };
    expect(variacaoDoComparativo(876, 2, semBase)).toEqual({ texto: "—", tone: "neutral" });
    expect(variacaoDoComparativo(1.2, 50, semBase).texto).toBe("—");
    expect(variacaoDoComparativo(5, 5, semBase).texto).toBe("—");
  });

  it("com base, mostra a variação, ou estável abaixo de 2%", () => {
    const comBase = { comparavel: true };
    expect(variacaoDoComparativo(61, 38, comBase)).toEqual({ texto: "▲ 60,5%", tone: "success" });
    expect(variacaoDoComparativo(101, 100, comBase)).toEqual({ texto: "estável", tone: "neutral" });
    expect(variacaoDoComparativo(0, 0, comBase).texto).toBe("estável");
    expect(variacaoDoComparativo(3, 0, comBase).texto).toBe("—");
    expect(variacaoDoComparativo(30, 60, { comparavel: true, menorEMelhor: true })).toEqual({
      texto: "▼ 50,0%",
      tone: "success",
    });
  });
});

describe("variação do número (seta e cor no texto, sem pílula)", () => {
  it("alta é verde, queda é vermelha", () => {
    expect(variacaoStat(12.4)).toEqual({ texto: "▲ 12,4%", tone: "success" });
    expect(variacaoStat(-3)).toEqual({ texto: "▼ 3,0%", tone: "danger" });
  });

  it("zero não tem seta nem cor", () => {
    expect(variacaoStat(0)).toEqual({ texto: "0,0%", tone: "neutral" });
    expect(variacaoStat(0.04)).toEqual({ texto: "0,0%", tone: "neutral" });
  });

  it("onde menor é melhor (ciclo de venda), cair é verde", () => {
    expect(variacaoStat(-4, { sufixo: " dias", casas: 0, menorEMelhor: true })).toEqual({
      texto: "▼ 4 dias",
      tone: "success",
    });
    expect(variacaoStat(2, { sufixo: " dias", casas: 0, menorEMelhor: true })?.tone).toBe("danger");
  });

  it("sem base de comparação não mostra nada", () => {
    expect(variacaoStat(null)).toBeUndefined();
    expect(variacaoStat(undefined)).toBeUndefined();
    expect(variacaoStat(Number.NaN)).toBeUndefined();
  });

  it("pontos percentuais", () => {
    expect(variacaoStat(5, { sufixo: " pts" })?.texto).toBe("▲ 5,0 pts");
  });
});

describe("saúde da carteira: o link da lista e o número batem", () => {
  it("ponto de cor: zero nada, até 3 âmbar, acima vermelho", () => {
    expect(toneSaude(0)).toBeUndefined();
    expect(toneSaude(1)).toBe("warning");
    expect(toneSaude(3)).toBe("warning");
    expect(toneSaude(4)).toBe("danger");
    expect(toneSaude(73)).toBe("danger");
  });

  it("cada link leva o consultor e um atalho que a lista entende", () => {
    const casos = [
      [{ ultimoContato: "esfriando" as const }, "ultimoContato", "esfriando"],
      [{ sla: "atrasado" as const }, "sla", "atrasado"],
      [{ acao: "pendente" as const }, "acao", "pendente"],
    ] as const;
    for (const [atalho, chave, valor] of casos) {
      const href = hrefVerLista("11111111-1111-4111-8111-111111111111", atalho);
      expect(href.startsWith("/leads?")).toBe(true);
      const query = Object.fromEntries(new URLSearchParams(href.split("?")[1]));
      const lido = listLeadsQuerySchema.parse(query);
      expect(lido.consultorId).toBe("11111111-1111-4111-8111-111111111111");
      expect(lido[chave]).toBe(valor);
    }
  });
});

describe("textos de duração e carimbo", () => {
  it("duração na unidade que se lê sem conta", () => {
    expect(formatarDuracaoHoras(0)).toBe("0 h");
    expect(formatarDuracaoHoras(0.5)).toBe("30 min");
    expect(formatarDuracaoHoras(7.5)).toBe("7,5 h");
    expect(formatarDuracaoHoras(47.9)).toBe("47,9 h");
    expect(formatarDuracaoHoras(72)).toBe("3 dias");
    expect(formatarDuracaoHoras(210.4)).toBe("8,8 dias");
  });

  it("carimbo de atualização no horário de Brasília, com uma vírgula só", () => {
    expect(carimboDados("2026-11-30T12:00:00Z")).toBe("Dados de 30/11, 09:00");
    expect(carimboDados("2026-12-01T02:05:00Z")).toBe("Dados de 30/11, 23:05");
  });
});

describe("Atividades", () => {
  it("o chip de período mostra o nome ou as datas", () => {
    expect(resumoPeriodoAtividades("semana")).toBe("Últimos 7 dias");
    expect(resumoPeriodoAtividades("personalizado", "2026-11-01", "2026-11-30")).toBe(
      "01/11/26 – 30/11/26",
    );
    expect(resumoPeriodoAtividades("personalizado")).toBe("Personalizado");
  });

  it("os totais da equipe somam todos os consultores; sem atividade, zero", () => {
    expect(totaisDaEquipe([])).toEqual({ total: 0, porTipo: {} });
    const t = totaisDaEquipe([
      { consultorId: "a", consultorNome: "A", total: 3, porTipo: { whatsapp: 2, ligacao: 1 } },
      { consultorId: "b", consultorNome: "B", total: 2, porTipo: { whatsapp: 1, reuniao: 1 } },
    ]);
    expect(t.total).toBe(5);
    expect(t.porTipo).toEqual({ whatsapp: 3, ligacao: 1, reuniao: 1 });
  });
});
