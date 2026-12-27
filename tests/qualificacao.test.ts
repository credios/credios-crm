import { describe, expect, it } from "vitest";

import {
  avaliarQualificacao,
  perguntaAntesDaSimulacao,
  classeConfirmada,
  dividaLoteadoraConfirmada,
  marcaClasseImovel,
  marcaDividaLoteadora,
  podeSeguirNoPiloto,
  type FatosQualificacao,
} from "@/lib/sdr/qualificacao";

// Lead "ideal": passa em tudo. R$ 200k de crédito, imóvel R$ 1M (LTV 20%),
// quitado, regularizado, sem pendência, casa.
const base: FatosQualificacao = {
  valorCreditoCentavos: 20_000_000,
  valorImovelCentavos: 100_000_000,
  saldoDevedorCentavos: null,
  situacaoImovel: "Quitado",
  tipoImovel: "Casa",
  temImovelGarantia: true,
  imovelRegularizado: "sim",
  pendenciaBloqueante: false,
};

describe("avaliarQualificacao", () => {
  it("qualifica o lead ideal", () => {
    const r = avaliarQualificacao(base);
    expect(r.qualificado).toBe(true);
    expect(r.reprovados).toEqual([]);
    expect(r.faltando).toEqual([]);
  });

  it("reprova crédito abaixo de R$ 100k", () => {
    const r = avaliarQualificacao({ ...base, valorCreditoCentavos: 5_000_000 });
    expect(r.qualificado).toBe(false);
    expect(r.reprovados.some((x) => /100\.000/.test(x))).toBe(true);
  });

  it("reprova LTV acima de 60%", () => {
    // crédito R$ 70k sobre imóvel R$ 100k = 70%
    const r = avaliarQualificacao({
      ...base,
      valorCreditoCentavos: 70_000_000,
      valorImovelCentavos: 100_000_000,
    });
    expect(r.qualificado).toBe(false);
    expect(r.reprovados.some((x) => /LTV/.test(x))).toBe(true);
  });

  it("aceita LTV exatamente em 60%", () => {
    const r = avaliarQualificacao({
      ...base,
      valorCreditoCentavos: 60_000_000,
      valorImovelCentavos: 100_000_000,
    });
    expect(r.qualificado).toBe(true);
  });

  it("reprova quando não tem imóvel para garantia", () => {
    const r = avaliarQualificacao({ ...base, temImovelGarantia: false });
    expect(r.qualificado).toBe(false);
    expect(r.reprovados.some((x) => /garantia/.test(x))).toBe(true);
  });

  it("reprova imóvel não regularizado", () => {
    const r = avaliarQualificacao({ ...base, imovelRegularizado: "nao" });
    expect(r.qualificado).toBe(false);
  });

  it("reprova com pendência jurídica", () => {
    const r = avaliarQualificacao({ ...base, pendenciaBloqueante: true });
    expect(r.qualificado).toBe(false);
  });

  it("reprova tipo de imóvel 'Outros'", () => {
    const r = avaliarQualificacao({ ...base, tipoImovel: "Outros" });
    expect(r.qualificado).toBe(false);
    expect(r.reprovados.some((x) => /Outros/.test(x))).toBe(true);
  });

  it("financiado: reprova saldo em 50% ou mais do imóvel (régua unificada com o funil)", () => {
    const r = avaliarQualificacao({
      ...base,
      situacaoImovel: "Financiado",
      saldoDevedorCentavos: 50_000_000, // exatamente 50% de R$ 1M
    });
    expect(r.qualificado).toBe(false);
    expect(r.reprovados.some((x) => /saldo/.test(x))).toBe(true);
  });

  it("financiado: aceita saldo abaixo de 50% (30% e 49% passam)", () => {
    for (const saldo of [30_000_000, 49_000_000]) {
      const r = avaliarQualificacao({
        ...base,
        situacaoImovel: "Financiado",
        saldoDevedorCentavos: saldo,
      });
      expect(r.qualificado).toBe(true);
    }
  });

  it("dado faltando vira 'faltando', não reprovação", () => {
    const r = avaliarQualificacao({
      ...base,
      valorImovelCentavos: null,
      imovelRegularizado: null,
    });
    expect(r.qualificado).toBe(false);
    expect(r.reprovados).toEqual([]);
    expect(r.faltando.length).toBeGreaterThan(0);
  });
});

// Política de imóvel do owner (26/11/2026): terreno só dentro de condomínio;
// rural nunca. Só esses casos são recusa definitiva (desqualifica).
describe("avaliarQualificacao — tipo de imóvel", () => {
  it("rural (conversa) é recusa definitiva", () => {
    const r = avaliarQualificacao({ ...base, classeImovel: "rural" });
    expect(r.recusaDefinitiva).toBe("rural");
    expect(r.qualificado).toBe(false);
  });

  it("texto livre sugerindo rural vira PERGUNTA, não recusa", () => {
    const r = avaliarQualificacao({
      ...base,
      tipoImovel: "Outro",
      detalhesImovel: "Matrícula de área rural livre de alienação",
    });
    expect(r.recusaDefinitiva).toBeNull();
    expect(r.faltando.some((x) => /urbana ou rural/.test(x))).toBe(true);
  });

  it("bairro com nome de chácara/sítio não é imóvel rural", () => {
    for (const det of ["Apartamento na Chácara Klabin", "Casa no Sítio Cercado, Curitiba"]) {
      const r = avaliarQualificacao({ ...base, tipoImovel: "Casa de rua", detalhesImovel: det });
      expect(r.recusaDefinitiva).toBeNull();
      expect(r.qualificado).toBe(true);
    }
  });

  it("classe confirmada num turno vale nos turnos seguintes (marca persistida)", () => {
    // Cadastro "Terreno", cliente disse que é casa: no turno seguinte a IA não
    // repete o campo — a marca gravada impede a pergunta em loop.
    const r = avaliarQualificacao({
      ...base,
      tipoImovel: "Terreno",
      detalhesImovel: marcaClasseImovel("residencial"),
    });
    expect(r.qualificado).toBe(true);
    // A última marca vale.
    const det = `${marcaClasseImovel("terreno_em_condominio")}\n${marcaClasseImovel("terreno_fora_condominio")}`;
    expect(classeConfirmada(det)).toBe("terreno_fora_condominio");
  });

  it("terreno sem saber se é em condomínio → a Heloísa precisa perguntar", () => {
    const r = avaliarQualificacao({ ...base, tipoImovel: "Terreno" });
    expect(r.recusaDefinitiva).toBeNull();
    expect(r.faltando.some((x) => /condomínio/.test(x))).toBe(true);
  });

  it("terreno fora de condomínio é recusa definitiva", () => {
    const r = avaliarQualificacao({
      ...base,
      tipoImovel: "Terreno",
      classeImovel: "terreno_fora_condominio",
    });
    expect(r.recusaDefinitiva).toBe("terreno_fora_condominio");
  });

  it("terreno em condomínio passa (pela conversa ou pela marca persistida)", () => {
    expect(
      avaliarQualificacao({
        ...base,
        tipoImovel: "Terreno",
        classeImovel: "terreno_em_condominio",
        dividaLoteadora: "nao",
      }).qualificado,
    ).toBe(true);
    expect(
      avaliarQualificacao({
        ...base,
        tipoImovel: "Terreno",
        detalhesImovel: `${marcaClasseImovel("terreno_em_condominio")}\n${marcaDividaLoteadora("nao")}`,
      }).qualificado,
    ).toBe(true);
  });

  it("cadastro 'Terreno' mas o cliente conta que é casa → vale a conversa", () => {
    const r = avaliarQualificacao({ ...base, tipoImovel: "Terreno", classeImovel: "residencial" });
    expect(r.qualificado).toBe(true);
  });

  it("'Outro' (valor real do simulador) vai pra revisão manual, sem recusa", () => {
    const r = avaliarQualificacao({ ...base, tipoImovel: "Outro" });
    expect(r.qualificado).toBe(false);
    expect(r.recusaDefinitiva).toBeNull();
  });
});

describe("avaliarQualificacao — renda e financiamento", () => {
  it("renda abaixo de R$ 5 mil sem cônjuge → manual", () => {
    const r = avaliarQualificacao({ ...base, rendaMensalCentavos: 400_000 });
    expect(r.qualificado).toBe(false);
    expect(r.reprovados.some((x) => /renda/.test(x))).toBe(true);
  });

  it("renda baixa compondo com cônjuge até R$ 8 mil passa", () => {
    const r = avaliarQualificacao({
      ...base,
      rendaMensalCentavos: 400_000,
      rendaConjugeCentavos: 400_000,
    });
    expect(r.qualificado).toBe(true);
  });

  it("sem renda informada não bloqueia", () => {
    expect(avaliarQualificacao({ ...base, rendaMensalCentavos: null }).qualificado).toBe(true);
  });

  it("cliente diz que é financiado (cadastro 'Quitado') → precisa do saldo", () => {
    const r = avaliarQualificacao({ ...base, imovelFinanciado: true });
    expect(r.faltando).toContain("saldo devedor do financiamento");
  });
});

describe("avaliarQualificacao — lote com dívida na loteadora", () => {
  const lote: FatosQualificacao = {
    ...base,
    tipoImovel: "Terreno",
    classeImovel: "terreno_em_condominio",
  };

  it("com dívida é recusa definitiva, mesmo em condomínio e com cadastro 'Quitado'", () => {
    const r = avaliarQualificacao({ ...lote, dividaLoteadora: "sim" });
    expect(r.recusaDefinitiva).toBe("lote_divida_loteadora");
    expect(r.qualificado).toBe(false);
  });

  it("recusa antes de saber se o terreno fica em condomínio", () => {
    const r = avaliarQualificacao({ ...lote, classeImovel: null, dividaLoteadora: "sim" });
    expect(r.recusaDefinitiva).toBe("lote_divida_loteadora");
  });

  it("sem resposta, a Heloísa precisa perguntar", () => {
    const r = avaliarQualificacao(lote);
    expect(r.recusaDefinitiva).toBeNull();
    expect(r.faltando).toContain("se o lote já está quitado com a loteadora");
  });

  it("cliente não sabe → consultor confere, sem recusa", () => {
    const r = avaliarQualificacao({ ...lote, dividaLoteadora: "nao_sei" });
    expect(r.recusaDefinitiva).toBeNull();
    expect(r.faltando).toEqual([]);
    expect(r.qualificado).toBe(false);
  });

  it("terreno financiado por banco segue a régua do saldo, sem recusa", () => {
    const r = avaliarQualificacao({
      ...lote,
      dividaLoteadora: "nao",
      imovelFinanciado: true,
      saldoDevedorCentavos: 20_000_000,
    });
    expect(r.recusaDefinitiva).toBeNull();
    expect(r.qualificado).toBe(true);
  });

  it("a resposta vale nos turnos seguintes; a última marca ganha", () => {
    const det = [
      "Condomínio fechado, lote plano",
      marcaClasseImovel("terreno_em_condominio"),
      marcaDividaLoteadora("sim"),
    ].join("\n");
    expect(avaliarQualificacao({ ...lote, detalhesImovel: det }).recusaDefinitiva).toBe(
      "lote_divida_loteadora",
    );
    expect(classeConfirmada(det)).toBe("terreno_em_condominio");
    expect(dividaLoteadoraConfirmada(`${det}\n${marcaDividaLoteadora("nao")}`)).toBe("nao");
    expect(dividaLoteadoraConfirmada("Ainda pago a loteadora")).toBeNull();
  });

  it("casa ou apartamento: não pergunta nem recusa; dívida citada vai pro consultor", () => {
    expect(avaliarQualificacao(base).faltando).toEqual([]);
    const r = avaliarQualificacao({ ...base, dividaLoteadora: "sim" });
    expect(r.recusaDefinitiva).toBeNull();
    expect(r.qualificado).toBe(false);
  });

  it("rural e terreno fora de condomínio continuam com o próprio motivo", () => {
    expect(
      avaliarQualificacao({ ...lote, classeImovel: "rural", dividaLoteadora: "sim" }).recusaDefinitiva,
    ).toBe("rural");
  });
});

describe("o que só a matrícula responde (atendimento por IA)", () => {
  it("não saber da matrícula reprova na régua normal, mas deixa seguir para os documentos", () => {
    const r = avaliarQualificacao({ ...base, imovelRegularizado: "nao_sei" });
    expect(r.qualificado).toBe(false);
    expect(r.aConferir).toHaveLength(1);
    expect(podeSeguirNoPiloto(r)).toBe(true);
  });
  it("não saber de pendência também segue", () => {
    const r = avaliarQualificacao({ ...base, pendenciaBloqueante: null, pendenciaNaoSabe: true });
    expect(podeSeguirNoPiloto(r)).toBe(true);
  });
  it("com outro problema junto, ou ainda faltando perguntar, não segue", () => {
    for (const f of [
      { ...base, imovelRegularizado: "nao_sei" as const, valorCreditoCentavos: 5_000_000 },
      { ...base, imovelRegularizado: "nao_sei" as const, pendenciaBloqueante: null },
      { ...base, imovelRegularizado: "nao_sei" as const, pendenciaBloqueante: true },
      { ...base, imovelRegularizado: "nao" as const },
    ]) {
      expect(podeSeguirNoPiloto(avaliarQualificacao(f))).toBe(false);
    }
  });
});

describe("lote: o que perguntar antes da simulação", () => {
  const em = marcaClasseImovel("terreno_em_condominio");
  it("condomínio primeiro, depois a loteadora, depois nada", () => {
    expect(perguntaAntesDaSimulacao({ tipoImovel: "Terreno", tipoImovelDetalhes: null })).toMatch(/condomínio/);
    expect(perguntaAntesDaSimulacao({ tipoImovel: "Terreno", tipoImovelDetalhes: em })).toMatch(/loteadora/);
    expect(perguntaAntesDaSimulacao({ tipoImovel: "Terreno", tipoImovelDetalhes: `${em}\n${marcaDividaLoteadora("nao")}` })).toBeNull();
    expect(perguntaAntesDaSimulacao({ tipoImovel: "Terreno", tipoImovelDetalhes: `${em}\n${marcaDividaLoteadora("nao_sei")}` })).toBeNull();
  });
  it("só vale para lote: casa segue direto, e lote dito na conversa conta", () => {
    expect(perguntaAntesDaSimulacao({ tipoImovel: "Casa", tipoImovelDetalhes: null })).toBeNull();
    expect(perguntaAntesDaSimulacao({ tipoImovel: "Terreno", tipoImovelDetalhes: marcaClasseImovel("residencial") })).toBeNull();
    expect(perguntaAntesDaSimulacao({ tipoImovel: "Casa", tipoImovelDetalhes: em })).toMatch(/loteadora/);
  });
});
