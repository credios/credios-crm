import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { CARENCIAS, simularPrazo, TAXAS_PADRAO_CONDOMINIO } from "@/lib/condominio/simulacao";
import { buildProposta } from "@/lib/simulador/faixa";
import { SIMULACAO_FAIXA_DEFAULTS } from "@/lib/simulador/faixa-config";

// A mesma simulação por outro caminho: em vez da fórmula Price, procura por
// tentativa a parcela que zera o saldo, mês a mês. Os dois têm de concordar.

function parcelaQueZera(valor: number, taxa: number, meses: number, mesesAntes = 0): number {
  let menor = 0;
  let maior = valor * 3;
  for (let k = 0; k < 200; k++) {
    const parcela = (menor + maior) / 2;
    let saldo = valor;
    for (let m = 0; m < mesesAntes; m++) saldo *= 1 + taxa;
    for (let m = 0; m < meses; m++) saldo = saldo * (1 + taxa) - parcela;
    if (saldo > 0) menor = parcela;
    else maior = parcela;
  }
  return (menor + maior) / 2;
}

/** Taxa mensal que iguala as parcelas ao dinheiro recebido. */
function taxaInterna(recebido: number, parcelas: number[]): number {
  let menor = 0;
  let maior = 0.2;
  for (let k = 0; k < 200; k++) {
    const taxa = (menor + maior) / 2;
    const vpl = parcelas.reduce((soma, p, m) => soma + p / (1 + taxa) ** (m + 1), -recebido);
    if (vpl > 0) menor = taxa;
    else maior = taxa;
  }
  return (menor + maior) / 2;
}

describe("simuladores conferidos por outra conta", () => {
  it("condomínio: todos os prazos e carências, com o total igual às parcelas somadas", () => {
    for (const valor of [20_000, 87_654, 300_000, 1_234_567, 20_000_000]) {
      for (const t of TAXAS_PADRAO_CONDOMINIO) {
        for (const carencia of CARENCIAS) {
          const l = simularPrazo({ valor, carencia, unidades: 40 }, t);
          const conferida = parcelaQueZera(valor, t.taxaAm / 100, t.meses, carencia / 30 - 1);
          expect(Math.abs(l.parcela - conferida)).toBeLessThan(0.0051);
          expect(Math.round(l.total * 100)).toBe(Math.round(l.parcela * 100) * t.meses);
        }
      }
    }
  });

  it("garantia de imóvel: primeira e última parcela, com IOF, despesas e seguros, e o CET", () => {
    const config = SIMULACAO_FAIXA_DEFAULTS;
    const [credito, imovel] = [300_000, 900_000];
    const r = buildProposta(
      { clientName: "x", clientCPF: "", creditAmount: credito, propertyValue: imovel, indexation: "pos" },
      config,
      { simulationId: "HE-1" },
    );
    const financiado = credito * (1 + 0.0338 + 0.02);
    for (const l of r.linhas) {
      for (const k of ["min", "max"] as const) {
        const taxa = r.taxaAm[k] / 100;
        const parcela = parcelaQueZera(financiado, taxa, l.prazo);
        let saldo = financiado;
        const parcelas: number[] = [];
        for (let m = 0; m < l.prazo; m++) {
          parcelas.push(
            parcela + (saldo * config.seguros.mipPctMes) / 100 + (imovel * config.seguros.dfiPctMes) / 100,
          );
          saldo = saldo * (1 + taxa) - parcela;
        }
        expect(Math.abs(parcelas[0]! - l.price[k])).toBeLessThan(0.01);
        expect(Math.abs(parcelas.at(-1)! - l.priceUltima[k])).toBeLessThan(0.01);
        expect(Math.abs(taxaInterna(credito, parcelas) * 100 - l.cetAm[k])).toBeLessThan(0.0005);
      }
    }
  });
});
