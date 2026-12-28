import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const caminho = vi.fn(() => "/portal-parceiro");
vi.mock("next/navigation", () => ({ usePathname: caminho, useRouter: () => ({}) }));

const { CabecalhoPortal } = await import("@/components/portal-parceiro/cabecalho");

type Props = Parameters<typeof CabecalhoPortal>[0];
function abas(props: Partial<Props> = {}) {
  const html = renderToStaticMarkup(createElement(CabecalhoPortal, { parceiroNome: "Parceiro Teste", ...props }));
  const nav = /<nav[\s\S]*<\/nav>/.exec(html)![0];
  return [...nav.matchAll(/<a([^>]*)href="([^"]+)"([^>]*)>/g)].map((m) => ({
    href: m[2]!.replace("/portal-parceiro", "") || "/",
    ativa: `${m[1]}${m[3]}`.includes('aria-current="page"'),
  }));
}

beforeEach(() => caminho.mockReturnValue("/portal-parceiro"));

describe("menu do portal", () => {
  it("sete abas, na ordem do plano", () => {
    expect(abas({ simular: true }).map((a) => a.href)).toEqual([
      "/", "/clientes", "/simulacoes", "/comissoes", "/contrato", "/duvidas", "/perfil",
    ]);
  });

  it("sem contrato assinado, Contrato, Dúvidas e Perfil continuam; o que exige contrato sai", () => {
    const hrefs = abas({ contratoPendente: true }).map((a) => a.href);
    expect(hrefs).toEqual(expect.arrayContaining(["/contrato", "/duvidas", "/perfil"]));
    expect(hrefs).not.toContain("/clientes");
    expect(hrefs).not.toContain("/comissoes");
  });

  it("uma aba ativa por página, e o Início não acende nas outras", () => {
    caminho.mockReturnValue("/portal-parceiro/duvidas");
    expect(abas({ simular: true }).filter((a) => a.ativa).map((a) => a.href)).toEqual(["/duvidas"]);
  });
});
