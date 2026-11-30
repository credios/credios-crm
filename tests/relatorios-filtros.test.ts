import { describe, expect, it } from "vitest";

import {
  comParams,
  dataIsoCurta,
  listaDoParam,
  listaParaParam,
  montarChipsExecutivo,
  montarChipsRelatorio,
  resumoPeriodo,
  resumoSelecao,
  resumoValor,
} from "@/lib/reports/filtros-chips";

const p = (qs: string) => new URLSearchParams(qs);
/** O formato compacto do Intl usa espaço sem quebra ("500 mil"); no teste vale como espaço. */
const sp = (texto: string | null) => texto?.replace(/\s/g, " ") ?? null;
const consultores = [
  { id: "c1", nome: "Consultor A" },
  { id: "c2", nome: "Consultor B" },
];

describe("lista no parâmetro", () => {
  it("separa por vírgula e ignora vazios e espaços", () => {
    expect(listaDoParam("a, b,,c")).toEqual(["a", "b", "c"]);
    expect(listaDoParam(null)).toEqual([]);
    expect(listaDoParam("")).toEqual([]);
  });

  it("lista vazia tira o parâmetro da URL", () => {
    expect(listaParaParam([])).toBeNull();
    expect(listaParaParam(["a", "b"])).toBe("a,b");
  });
});

describe("comParams", () => {
  it("aplica as mudanças sem mexer no que não foi pedido", () => {
    const next = comParams(p("periodo=7d&produto=CGI"), { origens: "Google", produto: null });
    expect(next.toString()).toBe("periodo=7d&origens=Google");
  });

  it("não altera o original", () => {
    const original = p("periodo=7d");
    comParams(original, { periodo: "30d" });
    expect(original.get("periodo")).toBe("7d");
  });

  it("valor vazio também tira o parâmetro", () => {
    expect(comParams(p("dataDe=2026-11-01"), { dataDe: "" }).has("dataDe")).toBe(false);
  });
});

describe("período no chip", () => {
  it("sem parâmetro, mostra o padrão da tela", () => {
    expect(resumoPeriodo(p(""))).toBe("Últimos 30 dias");
    expect(resumoPeriodo(p(""), "mes_atual")).toBe("Mês atual");
  });

  it("mostra o nome do período escolhido", () => {
    expect(resumoPeriodo(p("periodo=90d"))).toBe("Últimos 90 dias");
  });

  it("valor desconhecido na URL cai no padrão, não quebra", () => {
    expect(resumoPeriodo(p("periodo=xyz"))).toBe("Últimos 30 dias");
  });

  it("no personalizado, mostra as duas datas", () => {
    expect(resumoPeriodo(p("periodo=custom&dataDe=2026-11-01&dataAte=2026-11-30"))).toBe(
      "01/11/26 – 30/11/26",
    );
    expect(resumoPeriodo(p("periodo=custom&dataDe=2026-11-01"))).toBe("desde 01/11/26");
    expect(resumoPeriodo(p("periodo=custom"))).toBe("Personalizado");
  });

  it("data fora do formato é ignorada", () => {
    expect(dataIsoCurta("30/11/2026")).toBeNull();
    expect(dataIsoCurta("2026-11-30")).toBe("30/11/26");
  });
});

describe("seleção e valor", () => {
  it("seleção: nada, um ou vários", () => {
    const nome = (id: string) => id.toUpperCase();
    expect(resumoSelecao([], nome, "estados")).toBeNull();
    expect(resumoSelecao(["sc"], nome, "estados")).toBe("SC");
    expect(resumoSelecao(["sc", "sp", "pr"], nome, "estados")).toBe("3 estados");
  });

  it("faixa de valor: mínimo, máximo ou os dois", () => {
    expect(resumoValor(null, null)).toBeNull();
    expect(resumoValor(0, 0)).toBeNull();
    expect(sp(resumoValor(50_000_000, null))).toBe("R$ 500 mil+");
    expect(sp(resumoValor(null, 100_000_000))).toBe("até R$ 1 mi");
    expect(sp(resumoValor(50_000_000, 100_000_000))).toBe("R$ 500 mil – R$ 1 mi");
  });
});

describe("chips de Relatórios a partir da URL", () => {
  it("URL limpa: só o período, nada filtrado", () => {
    const c = montarChipsRelatorio(p(""), { consultores });
    expect(c).toMatchObject({
      periodo: "Últimos 30 dias",
      periodoPreset: "30d",
      produto: null,
      consultor: null,
      origem: null,
      uf: null,
      valor: null,
      filtrado: false,
    });
  });

  it("lê os mesmos parâmetros de sempre", () => {
    const c = montarChipsRelatorio(
      p(
        "periodo=7d&produto=CONDOMINIO&consultorIds=c1,c2&origens=Google&ufs=SC,SP,PR&valorMinCentavos=50000000",
      ),
      { consultores },
    );
    expect(c.periodo).toBe("Últimos 7 dias");
    expect(c.produto).toBe("Condomínio");
    expect(c.consultor).toBe("2 consultores");
    expect(c.origem).toBe("Google");
    expect(c.uf).toBe("3 estados");
    expect(sp(c.valor)).toBe("R$ 500 mil+");
    expect(c.filtrado).toBe(true);
  });

  it("um consultor aparece pelo nome; id desconhecido não quebra", () => {
    expect(montarChipsRelatorio(p("consultorIds=c2"), { consultores }).consultor).toBe("Consultor B");
    expect(montarChipsRelatorio(p("consultorIds=zzz"), { consultores }).consultor).toBe("1 consultor");
  });

  it("produto inválido é ignorado", () => {
    expect(montarChipsRelatorio(p("produto=XYZ"), { consultores }).produto).toBeNull();
  });

  it("mudar só o período já conta como filtrado", () => {
    expect(montarChipsRelatorio(p("periodo=90d"), { consultores }).filtrado).toBe(true);
    expect(montarChipsRelatorio(p("periodo=30d"), { consultores }).filtrado).toBe(false);
  });
});

describe("chips do Painel executivo", () => {
  it("abre no mês atual, comparando com o período anterior", () => {
    const c = montarChipsExecutivo(p(""));
    expect(c.periodo).toBe("Mês atual");
    expect(c.periodoPreset).toBe("mes_atual");
    expect(c.compararModo).toBe("anterior_equivalente");
    expect(c.comparar).toBe("Anterior");
    expect(c.produto).toBeNull();
  });

  it("lê comparar e produto da URL", () => {
    const c = montarChipsExecutivo(p("periodo=ano&comparar=ano_passado&produto=CGI"));
    expect(c.periodo).toBe("Ano atual");
    expect(c.comparar).toBe("Ano passado");
    expect(c.produto).toBe("CGI");
  });
});
