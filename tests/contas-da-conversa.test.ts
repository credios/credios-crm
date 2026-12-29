import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { SIMULACAO_FAIXA_DEFAULTS } from "@/lib/simulador/faixa-config";
import { tabelaDeParcelas } from "@/lib/whatsapp/assistente/contexto";

// As contas que a IA recebe prontas para responder sem calcular de cabeça.
describe("contas prontas para a conversa", () => {
  const t = tabelaDeParcelas(900_000, 2_000_000, SIMULACAO_FAIXA_DEFAULTS)!;
  const nums = (linha: string) => [...linha.matchAll(/R\$\s?([\d.]+)/g)].map((m) => Number(m[1]!.replace(/\./g, "")));
  it("quanto sai no total quitando no mês 18 = parcelas pagas + quitação", () => {
    const linha = t.texto.split("\n").find((l) => l.startsWith("- em 240 meses:"))!;
    const [min, max, totalMin, totalMax] = nums(/depois de 18 meses, ([^;]+)/.exec(linha)![1]!);
    expect(min).toBeGreaterThan(900_000);
    // 18 parcelas de R$ 11 mil a R$ 16 mil, mais a quitação.
    expect(totalMin! - min!).toBeGreaterThan(18 * 11_000);
    expect(totalMax! - max!).toBeLessThan(18 * 16_500);
  });
  it("a SAC sai mais barata que a Price no total, e os números valem na conferência", () => {
    const linhas = t.texto.split("\n");
    const price = nums(linhas.slice(linhas.findIndex((l) => l.startsWith("Soma de todas"))).find((l) => l.startsWith("- 120 meses"))!);
    const sac = nums(/soma de todas ([^;]+)/.exec(linhas.find((l) => l.startsWith("- 120 meses: a primeira"))!)![1]!);
    expect(sac[0]).toBeLessThan(price[0]!);
    expect(sac[1]).toBeLessThan(price[1]!);
    expect(t.numeros.reais.some((n) => Math.round(n) === sac[0])).toBe(true);
  });
});
