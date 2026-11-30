import { describe, expect, it } from "vitest";

import {
  agruparCanais,
  CANAL_POSICAO,
  COR_OUTROS,
  corDaEtapa,
  corDoCanal,
  SERIE_OUTROS,
} from "@/components/relatorios/charts/theme";

describe("cor por canal (paleta de 8 posições, plano de design 4.12)", () => {
  it("cada canal tem a posição fixa do plano", () => {
    expect(CANAL_POSICAO).toEqual({
      "Paid Search": 1,
      "Paid Social": 2,
      "Organic Search": 3,
      "Indicação": 4,
      "Organic Social": 5,
      "Referral": 6,
      "AI Assistant": 7,
      "Paid Video": 8,
    });
  });

  it("a cor é a variável da posição, nunca um hexadecimal", () => {
    expect(corDoCanal("Paid Search")).toBe("var(--chart-1)");
    expect(corDoCanal("Paid Video")).toBe("var(--chart-8)");
  });

  it("Direto, Manual, Sem canal, E-mail e Paid Display ficam no cinza", () => {
    for (const canal of ["Direct", "Manual", "Sem canal", "Email", "Paid Display", "Interno"]) {
      expect(corDoCanal(canal)).toBe(COR_OUTROS);
    }
  });
});

describe("agruparCanais", () => {
  it("canais com posição ficam com cor própria, na ordem da paleta", () => {
    const { series, destino } = agruparCanais({
      "Organic Search": 5,
      "Paid Search": 9,
      "Paid Social": 7,
    });
    expect(series.map((s) => s.chave)).toEqual(["Paid Search", "Paid Social", "Organic Search"]);
    expect(destino["Paid Search"]).toBe("Paid Search");
  });

  it("os canais sem posição somam em Outros, que fica por último e em cinza", () => {
    const { series, destino } = agruparCanais({
      "Paid Search": 9,
      Direct: 4,
      Manual: 2,
      Email: 1,
    });
    expect(series.map((s) => s.chave)).toEqual(["Paid Search", SERIE_OUTROS]);
    expect(series[1]!.cor).toBe(COR_OUTROS);
    expect(destino).toMatchObject({ Direct: SERIE_OUTROS, Manual: SERIE_OUTROS, Email: SERIE_OUTROS });
  });

  it("passando de 6 canais, os de menor volume entram em Outros", () => {
    const totais = {
      "Paid Search": 80,
      "Paid Social": 70,
      "Organic Search": 60,
      "Indicação": 50,
      "Organic Social": 40,
      "Referral": 30,
      "AI Assistant": 20,
      "Paid Video": 10,
    };
    const { series, destino } = agruparCanais(totais);
    expect(series).toHaveLength(7); // 6 canais + Outros
    expect(destino["AI Assistant"]).toBe(SERIE_OUTROS);
    expect(destino["Paid Video"]).toBe(SERIE_OUTROS);
    expect(destino["Referral"]).toBe("Referral");
  });

  it("a cor de um canal não muda quando outro canal aparece ou some", () => {
    const so = agruparCanais({ "AI Assistant": 3 }).series[0]!;
    const com = agruparCanais({ "Paid Search": 9, "AI Assistant": 3 }).series.find(
      (s) => s.chave === "AI Assistant",
    )!;
    expect(so.cor).toBe(com.cor);
    expect(so.cor).toBe("var(--chart-7)");
  });

  it("o canal escolhido no filtro nunca é agrupado, mesmo sem posição", () => {
    const { series, destino } = agruparCanais({ Direct: 12 }, { selecionado: "Direct" });
    expect(series).toEqual([{ chave: "Direct", nome: "Direct", cor: COR_OUTROS }]);
    expect(destino.Direct).toBe("Direct");
  });

  it("canal sem nenhum lead não vira série", () => {
    const { series } = agruparCanais({ "Paid Search": 0, "Paid Social": 4 });
    expect(series.map((s) => s.chave)).toEqual(["Paid Social"]);
  });
});

describe("cor da etapa no funil", () => {
  it("em andamento é azul da marca; fechado, verde; encerrados, cinza", () => {
    expect(corDaEtapa("novo")).toBe("var(--brand)");
    expect(corDaEtapa("em_negociacao")).toBe("var(--brand)");
    expect(corDaEtapa("fechado")).toBe("var(--success)");
    expect(corDaEtapa("perdido")).toBe(COR_OUTROS);
    expect(corDaEtapa("desqualificado")).toBe(COR_OUTROS);
  });

  it("um terminal criado pelo admin também fica cinza", () => {
    expect(corDaEtapa("sem_interesse", new Set(["sem_interesse"]))).toBe(COR_OUTROS);
  });
});
