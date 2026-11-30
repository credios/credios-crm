import { describe, expect, it } from "vitest";

import {
  CONFIG_GRUPOS,
  CONFIG_PAGINA_INICIAL,
  itemConfigAtivo,
} from "@/components/configuracoes/nav-itens";

describe("navegação interna de Configurações", () => {
  const itens = CONFIG_GRUPOS.flatMap((g) => g.itens);

  it("tem os quatro grupos do plano, na ordem", () => {
    expect(CONFIG_GRUPOS.map((g) => g.rotulo)).toEqual([
      "Equipe",
      "Funil",
      "Simulações",
      "Integrações",
    ]);
  });

  it("lista os 11 itens com os nomes sem jargão", () => {
    expect(itens.map((i) => i.label)).toEqual([
      "Usuários",
      "Auditoria",
      "Status",
      "Roteamento",
      "Cadências",
      "Mensagens",
      "Proposta (CGI)",
      "Condomínio",
      "Origens",
      "Google Ads",
      "WhatsApp",
    ]);
  });

  it("não repete endereço e mantém a Auditoria em /audit", () => {
    const hrefs = itens.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toContain("/audit");
    expect(CONFIG_GRUPOS[0]!.itens.map((i) => i.href)).toEqual([
      "/configuracoes/usuarios",
      "/audit",
    ]);
  });

  it("Configurações abre em Usuários", () => {
    expect(CONFIG_PAGINA_INICIAL).toBe("/configuracoes/usuarios");
  });

  it("marca o item ativo pelo endereço e pelos filhos", () => {
    expect(itemConfigAtivo("/configuracoes/usuarios", "/configuracoes/usuarios")).toBe(true);
    expect(itemConfigAtivo("/audit", "/audit")).toBe(true);
    expect(itemConfigAtivo("/audit/qualquer", "/audit")).toBe(true);
    expect(itemConfigAtivo("/configuracoes/simulacao-condominio", "/configuracoes/simulacao")).toBe(
      false,
    );
    expect(itemConfigAtivo("/configuracoes/status", "/configuracoes/usuarios")).toBe(false);
  });
});
