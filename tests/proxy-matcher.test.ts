import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";

import { loginSemCookie } from "@/lib/portal-parceiro/host";
import { config } from "@/proxy";

// O proxy é a barreira de MFA do CRM e o isolamento do host do portal. O
// matcher pula arquivos estáticos — mas antes pulava QUALQUER caminho que
// terminasse em .png/.svg/…, inclusive /api/…: `DELETE
// /api/configuracoes/tracking/aliases/x.png` chegava ao handler sem passar
// pela checagem de MFA nem pelo isolamento de host.
const passa = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe("matcher do proxy", () => {
  it("roda em toda rota de API, mesmo terminada em extensão de imagem", () => {
    expect(passa("/api/configuracoes/tracking/aliases/x.png")).toBe(true);
    expect(passa("/api/configuracoes/tracking/sources/y.svg")).toBe(true);
    expect(passa("/api/leads")).toBe(true);
  });

  it("roda nas páginas do CRM e do portal", () => {
    expect(passa("/minha-mesa")).toBe(true);
    expect(passa("/portal-parceiro/entrar")).toBe(true);
    expect(passa("/")).toBe(true);
  });

  it("continua pulando assets estáticos", () => {
    expect(passa("/credios-logo.png")).toBe(false);
    expect(passa("/favicon.ico")).toBe(false);
    expect(passa("/_next/static/chunks/main.js")).toBe(false);
    expect(passa("/_next/image")).toBe(false);
  });
});


describe("portal: área logada sem cookie vai direto para o login", () => {
  it("leva o caminho de volta", () => {
    expect(loginSemCookie("/portal-parceiro/clientes/abc", false)).toBe(
      "/portal-parceiro/entrar?voltar=%2Fportal-parceiro%2Fclientes%2Fabc",
    );
    expect(loginSemCookie("/portal-parceiro", false)).toBe("/portal-parceiro/entrar");
  });
  it("páginas públicas, CRM e quem tem cookie seguem", () => {
    for (const p of ["entrar", "convite/x", "recuperar-senha", "redefinir-senha/x", "verificar/CRD-1", "termos", "privacidade"]) {
      expect(loginSemCookie(`/portal-parceiro/${p}`, false)).toBeNull();
    }
    expect(loginSemCookie("/parceiros", false)).toBeNull();
    expect(loginSemCookie("/portal-parceiro/clientes", true)).toBeNull();
  });
});
