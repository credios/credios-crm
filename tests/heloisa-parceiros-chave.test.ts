import { beforeEach, describe, expect, it, vi } from "vitest";

// Com a chave desligada, a mensagem segue o caminho de sempre e o banco só é
// lido uma vez, para a configuração. Qualquer outra consulta aqui é falha.

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const banco = vi.hoisted(() => ({ consultas: 0 }));
vi.mock("@/lib/db", () => ({
  db: new Proxy(
    {},
    {
      get: () => {
        banco.consultas++;
        throw new Error("consulta indevida");
      },
    },
  ),
}));
const config = vi.hoisted(() => ({ lerConfigParceiros: vi.fn() }));
vi.mock("@/lib/parceiros/atribuicao", () => config);

import { lembrarConversasParadas, registrarEntradaParceiro } from "@/lib/whatsapp/parceiros";

const entrada = { telefone: "5547999990000", wamid: "w1", texto: "quero ser parceiro", eraAudio: false };

describe("chave da Heloísa para parceiros", () => {
  beforeEach(() => {
    banco.consultas = 0;
    config.lerConfigParceiros.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it.each(["", "off", "5548988887777"])('"%s": nada além da configuração é lido', async (chave) => {
    config.lerConfigParceiros.mockResolvedValue({ heloisaParceiros: chave });
    expect(await registrarEntradaParceiro(entrada)).toEqual({ tipo: "nao_e_parceiro" });
    expect(config.lerConfigParceiros).toHaveBeenCalledTimes(1);
    expect(banco.consultas).toBe(0);
  });

  it.each(["", "off"])('"%s": o cron também não faz nada', async (chave) => {
    config.lerConfigParceiros.mockResolvedValue({ heloisaParceiros: chave });
    expect(await lembrarConversasParadas()).toBe(0);
    expect(banco.consultas).toBe(0);
  });

  it("configuração ou banco fora do ar: a mensagem segue para o atendimento de sempre", async () => {
    config.lerConfigParceiros.mockRejectedValue(new Error("banco"));
    expect(await registrarEntradaParceiro(entrada)).toEqual({ tipo: "nao_e_parceiro" });
    config.lerConfigParceiros.mockResolvedValue({ heloisaParceiros: "on" });
    expect(await registrarEntradaParceiro(entrada)).toEqual({ tipo: "nao_e_parceiro" });
  });
});
