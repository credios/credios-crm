import { existsSync } from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Quem o parceiro vê no portal: a pessoa do relacionamento, com nome completo,
// e-mail e foto. O WhatsApp é sempre o número de TRABALHO, nunca o do cadastro
// (`users.whatsapp`). O responsável pela carteira segue só com o primeiro nome.

const linhas = vi.fn();
const campos = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  db: {
    select: (c: Record<string, unknown>) => {
      campos(Object.keys(c));
      const where = () => ({ limit: linhas });
      return { from: () => ({ where, innerJoin: () => ({ where }) }) };
    },
  },
}));
const config = vi.fn();
vi.mock("@/lib/parceiros/atribuicao", () => ({ lerConfigParceiros: config }));

const { whatsappUrl } = await import("@/lib/formatters/phone");
const { contatoDoParceiro, contatoRelacionamento, linkWhatsAppContato } = await import("@/lib/portal-parceiro/contato");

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

describe("contatoRelacionamento", () => {
  const gabriel = { nome: "Gabriel Teste Silva", email: "Gabriel.Meirelles@credios.com.br" };
  const configurado = { relacionamentoUserId: "u2", relacionamentoCargo: null };

  it("nome completo, cargo, e-mail, número de trabalho e foto", async () => {
    config.mockResolvedValueOnce(configurado);
    linhas.mockResolvedValueOnce([gabriel]);
    const c = await contatoRelacionamento();
    expect(c).toEqual({
      nome: "Gabriel Teste Silva",
      cargo: "Responsável pelo relacionamento com parceiros",
      email: "Gabriel.Meirelles@credios.com.br",
      whatsapp: "+5547933894166",
      foto: "/equipe/gabriel.webp",
    });
    // O número do cadastro nem é lido.
    expect(campos.mock.calls[0]![0]).toEqual(["nome", "email"]);
    // A foto existe, com a cópia .jpg que o e-mail usa.
    for (const foto of [c!.foto!, c!.foto!.replace(/\.webp$/, ".jpg")]) {
      expect(existsSync(path.join(process.cwd(), "public", foto))).toBe(true);
    }
  });

  it("usa o cargo da configuração; sem número de trabalho e sem foto, não inventa", async () => {
    config.mockResolvedValueOnce({ relacionamentoUserId: "u3", relacionamentoCargo: " Parcerias " });
    linhas.mockResolvedValueOnce([{ nome: "Outra Pessoa", email: "outra@credios.com.br" }]);
    expect(await contatoRelacionamento()).toEqual({
      nome: "Outra Pessoa",
      cargo: "Parcerias",
      email: "outra@credios.com.br",
      whatsapp: null,
      foto: null,
    });
  });

  it("ninguém configurado ou usuário inativo: null (a tela mostra o contato geral)", async () => {
    config.mockResolvedValueOnce({ relacionamentoUserId: null, relacionamentoCargo: null });
    expect(await contatoRelacionamento()).toBeNull();
    expect(campos).not.toHaveBeenCalled();
    config.mockResolvedValueOnce(configurado);
    linhas.mockResolvedValueOnce([]);
    expect(await contatoRelacionamento()).toBeNull();
  });
});

describe("linkWhatsAppContato", () => {
  const c = { nome: "Gabriel Teste Silva", whatsapp: "+5547933894166" };
  const texto = (url: string | null) => new URL(url!).searchParams.get("text");

  it("abre o número de trabalho com a mensagem pronta e o primeiro nome", () => {
    const url = linkWhatsAppContato(c);
    expect(url).toMatch(/^https:\/\/wa\.me\/5547933894166\?text=/);
    expect(texto(url)).toBe("Oi, Gabriel! Sou parceiro da Credios e queria falar com você.");
  });

  it("quem ainda não é parceiro não se apresenta como um", () => {
    expect(texto(linkWhatsAppContato(c, { parceiro: false }))).not.toMatch(/sou parceiro/i);
  });

  it("sem número, sem link", () => {
    expect(linkWhatsAppContato({ ...c, whatsapp: null })).toBeNull();
  });
});
