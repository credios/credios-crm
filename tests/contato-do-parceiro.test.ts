import { beforeEach, describe, expect, it, vi } from "vitest";

// "Seu contato na Credios", no rodapé do portal: o parceiro vê o número de
// TRABALHO do responsável, nunca o do cadastro (`users.whatsapp`).

const linhas = vi.fn();
const campos = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  db: {
    select: (c: Record<string, unknown>) => {
      campos(Object.keys(c));
      return { from: () => ({ innerJoin: () => ({ where: () => ({ limit: linhas }) }) }) };
    },
  },
}));

const { whatsappUrl } = await import("@/lib/formatters/phone");
const { contatoDoParceiro } = await import("@/lib/portal-parceiro/contato");

const responsavel = {
  id: "u1",
  nome: "Rodrigo Teste",
  email: "rodrigo@credios.com.br",
  whatsapp: "+5511988887777",
  perfil: "consultor",
  ativo: true,
  moduloParceiros: true,
};

beforeEach(() => campos.mockClear());

describe("contatoDoParceiro", () => {
  it("primeiro nome e número de trabalho; o do cadastro nem é lido", async () => {
    linhas.mockResolvedValueOnce([responsavel]);
    const contato = await contatoDoParceiro("p1");
    expect(contato).toEqual({ nome: "Rodrigo", whatsapp: "+5547933852630" });
    // O link que o rodapé monta com ele.
    expect(whatsappUrl(contato?.whatsapp)).toBe("https://wa.me/5547933852630");
    expect(campos.mock.calls[0]![0]).not.toContain("whatsapp");
  });

  it("responsável sem número de trabalho: só o nome, sem link", async () => {
    linhas.mockResolvedValueOnce([{ ...responsavel, nome: "Outra Pessoa", email: "outra@credios.com.br" }]);
    expect(await contatoDoParceiro("p1")).toEqual({ nome: "Outra", whatsapp: null });
  });

  it("sem responsável ativo ou sem o módulo: não mostra contato", async () => {
    linhas.mockResolvedValueOnce([]);
    expect(await contatoDoParceiro("p1")).toBeNull();
    linhas.mockResolvedValueOnce([{ ...responsavel, ativo: false }]);
    expect(await contatoDoParceiro("p1")).toBeNull();
    linhas.mockResolvedValueOnce([{ ...responsavel, moduloParceiros: false }]);
    expect(await contatoDoParceiro("p1")).toBeNull();
  });
});
