import { describe, expect, it } from "vitest";

import { acaoDaTecla, atalhoIgnorado, ehFichaDeLead } from "@/lib/atalhos";

const base = { tecla: "c", ctrl: false, meta: false, alt: false, emCampo: false, dialogoAberto: false };

describe("atalhoIgnorado", () => {
  it("vale quando não há campo, diálogo nem modificador", () => {
    expect(atalhoIgnorado(base)).toBe(false);
  });
  it("não dispara enquanto a pessoa digita", () => {
    expect(atalhoIgnorado({ ...base, emCampo: true })).toBe(true);
  });
  it("não dispara com diálogo aberto", () => {
    expect(atalhoIgnorado({ ...base, dialogoAberto: true })).toBe(true);
  });
  it("não rouba atalho do navegador (Ctrl, ⌘, Alt)", () => {
    expect(atalhoIgnorado({ ...base, ctrl: true })).toBe(true);
    expect(atalhoIgnorado({ ...base, meta: true })).toBe(true);
    expect(atalhoIgnorado({ ...base, alt: true })).toBe(true);
  });
});

describe("acaoDaTecla", () => {
  it("globais valem em qualquer tela", () => {
    expect(acaoDaTecla("?", false)).toEqual({ tipo: "lista-atalhos" });
    expect(acaoDaTecla("/", false)).toEqual({ tipo: "foco-busca" });
    expect(acaoDaTecla("n", false)).toEqual({ tipo: "novo-lead" });
  });
  it("c, s, w e números só na ficha", () => {
    for (const t of ["c", "s", "w", "1", "3"]) expect(acaoDaTecla(t, false)).toBeNull();
    expect(acaoDaTecla("c", true)).toEqual({ tipo: "ficha", alvo: "contato" });
    expect(acaoDaTecla("s", true)).toEqual({ tipo: "ficha", alvo: "status" });
    expect(acaoDaTecla("w", true)).toEqual({ tipo: "ficha", alvo: "whatsapp" });
    expect(acaoDaTecla("2", true)).toEqual({ tipo: "aba", indice: 1 });
  });
  it("tecla qualquer não faz nada", () => {
    expect(acaoDaTecla("x", true)).toBeNull();
  });
});

describe("ehFichaDeLead", () => {
  it("reconhece a ficha e não confunde com novo lead nem kanban", () => {
    expect(ehFichaDeLead("/leads/c477eeb6-c8e0-4034-91ef-ea8c68132cdc")).toBe(true);
    expect(ehFichaDeLead("/leads/novo")).toBe(false);
    expect(ehFichaDeLead("/leads/kanban")).toBe(false);
    expect(ehFichaDeLead("/leads")).toBe(false);
    expect(ehFichaDeLead("/leads/abc/proposta")).toBe(false);
  });
});
