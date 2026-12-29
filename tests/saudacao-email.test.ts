import { beforeEach, describe, expect, it, vi } from "vitest";

import { nomeNaSaudacao } from "@/lib/notifications/nome-na-saudacao";

vi.mock("server-only", () => ({}));

type Envio = { to: string | string[]; subject: string; html: string };
const { enviados } = vi.hoisted(() => {
  process.env.RESEND_API_KEY = "re_teste";
  return { enviados: [] as Envio[] };
});
// Nenhum e-mail sai daqui: o Resend é trocado por uma lista.
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (e: Envio) => {
        enviados.push(e);
        return { data: { id: "1" }, error: null };
      },
    };
  },
}));

const { sendPortalEmail } = await import("@/lib/portal/email");

const URL_PORTAL = "https://crm.exemplo.test/portal/abc";
const GOLPES = [
  "https://golpe.exemplo/premio",
  "golpe.com",
  "bit.ly/abc123",
  "www.golpe.com João",
  "Ganhe https://golpe.exemplo agora",
  "<a/href=//golpe.exemplo>Clique",
  "Maria <img/src=x>",
  "fulano@golpe.com",
  "golpe。com",
  "+55 11 99999-9999",
  "A".repeat(60),
  "   ",
];

beforeEach(() => {
  enviados.length = 0;
});

describe("primeiro nome na saudação", () => {
  it.each([
    ["Marina Exemplo", "Marina"],
    ["  joão   da silva ", "joão"],
    ["ANA-LUÍZA D'Arc", "ANA-LUÍZA"],
    ["D’Ávila Souza", "D’Ávila"],
    ["Jose\u0301 Lima", "Jose\u0301"],
    ["M. Souza", "M."],
    ["Dr. Paulo", "Dr."],
  ])("%s vira %s", (nome, esperado) => {
    expect(nomeNaSaudacao(nome)).toBe(esperado);
  });

  it.each(GOLPES)("não usa %s", (nome) => {
    expect(nomeNaSaudacao(nome)).toBe("");
  });

  it("aceita nome ausente", () => {
    expect(nomeNaSaudacao(null)).toBe("");
    expect(nomeNaSaudacao(undefined)).toBe("");
  });
});

describe("e-mail do portal de documentos", () => {
  const mandar = async (nome: string, comHeloisa: boolean) => {
    const r = await sendPortalEmail({ nome, email: "cliente@exemplo.test", url: URL_PORTAL, comHeloisa });
    expect(r.ok).toBe(true);
    expect(enviados).toHaveLength(1);
    return enviados[0]!;
  };

  it("continua chamando o cliente pelo nome", async () => {
    const e = await mandar("Marina Exemplo", false);
    expect(e.subject).toBe("Marina, vamos adiantar sua proposta de crédito");
    expect(e.html).toContain(">Marina, vamos adiantar sua proposta</h1>");
    expect(e.html).toContain(`href="${URL_PORTAL}"`);
  });

  it("continua chamando pelo nome na versão com a Heloísa", async () => {
    const e = await mandar("Marina Exemplo", true);
    expect(e.subject).toBe("Marina, vamos adiantar sua proposta de crédito");
    expect(e.html).toContain(">Marina, recebemos a sua simulação</h1>");
  });

  it.each(GOLPES.flatMap((nome) => [[nome, false] as const, [nome, true] as const]))(
    "com %s no lugar do nome, sai sem nome (Heloísa: %s)",
    async (nome, comHeloisa) => {
      const e = await mandar(nome, comHeloisa);
      expect(e.subject).toBe("Vamos adiantar sua proposta de crédito");
      expect(e.html).toContain(comHeloisa ? ">Recebemos a sua simulação</h1>" : ">Vamos adiantar sua proposta</h1>");
      if (nome.trim()) expect(e.html).not.toContain(nome.trim());
      expect(e.html).not.toMatch(/golpe/i);
      expect(e.html).toContain(`href="${URL_PORTAL}"`);
    },
  );
});
