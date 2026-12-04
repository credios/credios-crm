import { describe, expect, it } from "vitest";

import {
  ACOES,
  DESTINOS,
  SECOES_LEADS,
  SECOES_RELATORIOS,
  entradasDoMenu,
  itemAtivo,
  type NavItem,
} from "@/components/shared/nav-config";
import type { Perfil } from "@/lib/auth/types";

const rotulos = (perfil: Perfil) =>
  entradasDoMenu(perfil)
    .filter((e): e is NavItem => !("divider" in e))
    .map((e) => e.label);

describe("menu por perfil (plano de design, 6.1)", () => {
  it("admin: 6 itens", () => {
    expect(rotulos("admin")).toEqual([
      "Minha mesa",
      "Leads",
      "Parceiros",
      "Meu desempenho",
      "Relatórios",
      "Configurações",
    ]);
  });

  it("gerente: 5 itens, sem Configurações", () => {
    expect(rotulos("gerente")).toEqual([
      "Minha mesa",
      "Leads",
      "Parceiros",
      "Meu desempenho",
      "Relatórios",
    ]);
  });

  it("consultor sem o módulo de parceiros: 3 itens, sem Parceiros", () => {
    expect(rotulos("consultor")).toEqual(["Minha mesa", "Leads", "Meu desempenho"]);
  });

  it("consultor com o módulo de parceiros: 4 itens", () => {
    expect(
      entradasDoMenu("consultor", { moduloParceiros: true })
        .filter((e): e is NavItem => !("divider" in e))
        .map((e) => e.label),
    ).toEqual(["Minha mesa", "Leads", "Parceiros", "Meu desempenho"]);
  });

  it("marketing nunca vê Parceiros, nem com a chave ligada", () => {
    expect(
      entradasDoMenu("marketing", { moduloParceiros: true }).some(
        (e) => !("divider" in e) && e.label === "Parceiros",
      ),
    ).toBe(false);
  });

  it("marketing: 2 itens (Leads e Relatórios)", () => {
    expect(rotulos("marketing")).toEqual(["Leads", "Relatórios"]);
  });

  it("divisor só fica entre dois blocos com itens", () => {
    for (const perfil of ["admin", "gerente", "marketing"] as Perfil[]) {
      const e = entradasDoMenu(perfil);
      expect("divider" in e[0]!).toBe(false);
      expect("divider" in e[e.length - 1]!).toBe(false);
    }
    // Consultor não tem o segundo bloco: sem divisor.
    expect(entradasDoMenu("consultor").some((e) => "divider" in e)).toBe(false);
  });
});

describe("item ativo", () => {
  const item = (label: string) =>
    entradasDoMenu("admin").find(
      (e): e is NavItem => !("divider" in e) && e.label === label,
    )!;

  it("Leads fica ativo nas suas seções e na ficha", () => {
    for (const p of ["/leads", "/leads/kanban", "/leads/abc", "/admin/leads-novos", "/negociacoes", "/duplicidades"]) {
      expect(itemAtivo(p, item("Leads"))).toBe(true);
    }
    expect(itemAtivo("/parceiros", item("Leads"))).toBe(false);
  });

  it("Relatórios fica ativo no executivo e em atividades", () => {
    for (const p of ["/relatorios", "/relatorios/google-ads", "/admin/painel-executivo", "/atividades"]) {
      expect(itemAtivo(p, item("Relatórios"))).toBe(true);
    }
  });

  it("Configurações inclui a Auditoria", () => {
    expect(itemAtivo("/configuracoes/usuarios", item("Configurações"))).toBe(true);
    expect(itemAtivo("/audit", item("Configurações"))).toBe(true);
  });

  it("Meu desempenho inclui a tela de consultores", () => {
    expect(itemAtivo("/admin/consultores", item("Meu desempenho"))).toBe(true);
  });
});

describe("seções e destinos", () => {
  it("marketing tem uma seção só em Leads (sem barra) e duas em Relatórios", () => {
    expect(SECOES_LEADS.filter((s) => s.perfis.includes("marketing"))).toHaveLength(1);
    expect(SECOES_RELATORIOS.filter((s) => s.perfis.includes("marketing")).map((s) => s.label)).toEqual([
      "Operação",
      "Google Ads",
    ]);
  });

  it("consultor vê Pipeline e Em negociação, não Sem dono", () => {
    expect(SECOES_LEADS.filter((s) => s.perfis.includes("consultor")).map((s) => s.label)).toEqual([
      "Pipeline",
      "Em negociação",
    ]);
  });

  it("Duplicidades só aparece quando há pendência", () => {
    expect(SECOES_LEADS.find((s) => s.label === "Duplicidades")?.soComContador).toBe(true);
  });

  it("nenhum destino da busca é aberto a quem não pode ver a tela", () => {
    const semConfig = DESTINOS.filter((d) => d.perfis.includes("consultor"));
    expect(semConfig.some((d) => d.href.startsWith("/configuracoes"))).toBe(false);
    expect(semConfig.some((d) => d.href === "/audit")).toBe(false);
    expect(DESTINOS.filter((d) => d.perfis.includes("marketing")).map((d) => d.href)).not.toContain("/minha-mesa");
    expect(ACOES.find((a) => a.label === "Novo parceiro")?.perfis).toEqual(["admin"]);
  });
});
