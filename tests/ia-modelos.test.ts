import { afterEach, describe, expect, it, vi } from "vitest";

const carregar = async (modelo = "") => {
  vi.resetModules();
  vi.stubEnv("HELOISA_MODEL", modelo);
  return import("@/lib/ia/modelos");
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("modelo da Heloísa e reserva", () => {
  it("usa o Opus; sem falha, a reserva nem é chamada", async () => {
    const { comReserva, MODELO_HELOISA } = await carregar();
    const pedir = vi.fn(async (m: string) => m);
    expect(await comReserva(pedir)).toBe("claude-opus-5-6");
    expect(MODELO_HELOISA).toBe("claude-opus-5-6");
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("o principal falhou: o Sonnet responde", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { comReserva, MODELO_RESERVA } = await carregar();
    const pedir = vi.fn(async (m: string) => {
      if (m !== MODELO_RESERVA) throw new Error("fora do ar");
      return m;
    });
    expect(await comReserva(pedir)).toBe(MODELO_RESERVA);
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it("os dois falharam: o erro chega a quem chamou", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { comReserva } = await carregar();
    await expect(comReserva(async () => Promise.reject(new Error("fora do ar")))).rejects.toThrow("fora do ar");
  });

  it("HELOISA_MODEL igual à reserva: um pedido só", async () => {
    const { comReserva, MODELO_RESERVA } = await carregar("claude-sonnet-5-6");
    const pedir = vi.fn(async () => Promise.reject(new Error("x")));
    await expect(comReserva(pedir)).rejects.toThrow("x");
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(pedir.mock.calls[0]![0 as never]).toBe(MODELO_RESERVA);
  });
});
