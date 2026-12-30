import { describe, expect, it } from "vitest";

import {
  montarFatos,
  msgConfirmacao,
  proximaPerguntaRoteiro,
  msgManual,
  msgOfertaHorarios,
  msgRecusaImovel,
  respostaAntesDoFecho,
  respostaEPasso,
  reprovacaoDispensaDocumentos,
} from "@/lib/sdr/fluxo";
import { avaliarQualificacao } from "@/lib/sdr/qualificacao";
import type { Qualificacao } from "@/lib/whatsapp/heloisa";

// Lead "cru" mínimo — só os campos que montarFatos lê. Cast pra evitar montar as
// ~95 colunas; montarFatos não toca no resto.
function lead(over: Record<string, unknown> = {}) {
  return {
    valorCreditoCentavos: 20_000_000,
    valorImovelCentavos: 100_000_000,
    saldoDevedorCentavos: null,
    situacaoImovel: "Quitado",
    tipoImovel: "Casa",
    qualifTemImovelGarantia: null,
    qualifImovelRegularizado: null,
    qualifPendenciaBloqueante: null,
    ...over,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

describe("montarFatos", () => {
  it("mapeia sim/nao da conversa para boolean", () => {
    const q: Qualificacao = {
      tem_imovel_garantia: "sim",
      imovel_regularizado: "sim",
      pendencia_bloqueante: "nao",
    };
    const f = montarFatos(lead(), q);
    expect(f.temImovelGarantia).toBe(true);
    expect(f.pendenciaBloqueante).toBe(false);
    expect(f.imovelRegularizado).toBe("sim");
  });

  it("nao_sei vira null (booleanos), não false", () => {
    const f = montarFatos(lead(), { tem_imovel_garantia: "nao_sei", pendencia_bloqueante: "nao_sei" });
    expect(f.temImovelGarantia).toBeNull();
    expect(f.pendenciaBloqueante).toBeNull();
  });

  it("a conversa (turno) tem prioridade sobre o que estava persistido no lead", () => {
    const persistido = lead({
      qualifTemImovelGarantia: "nao",
      qualifPendenciaBloqueante: "sim",
      qualifImovelRegularizado: "nao",
    });
    const f = montarFatos(persistido, {
      tem_imovel_garantia: "sim",
      pendencia_bloqueante: "nao",
      imovel_regularizado: "sim",
    });
    expect(f.temImovelGarantia).toBe(true);
    expect(f.pendenciaBloqueante).toBe(false);
    expect(f.imovelRegularizado).toBe("sim");
  });

  it("usa o persistido quando o turno não traz o campo", () => {
    const f = montarFatos(lead({ qualifTemImovelGarantia: "sim" }), {});
    expect(f.temImovelGarantia).toBe(true);
  });

  it("valor corrigido pelo cliente na conversa vale mais que o do simulador", () => {
    // Pediu R$ 350 mil sobre imóvel de R$ 580 mil (LTV 60,3%) — caso real da
    // auditoria em que o valor novo não era reavaliado.
    const f = montarFatos(lead({ valorImovelCentavos: 58_000_000 }), {
      valor_credito_reais: 350_000,
      tem_imovel_garantia: "sim",
      imovel_regularizado: "sim",
      pendencia_bloqueante: "nao",
    });
    expect(f.valorCreditoCentavos).toBe(35_000_000);
    expect(avaliarQualificacao(f).reprovados.some((x) => /LTV/.test(x))).toBe(true);
  });

  it("leva renda (com cônjuge só se ele compõe), saldo e classe do imóvel pro motor", () => {
    const f = montarFatos(
      lead({ rendaMensalCentavos: 300_000, conjugeCompoeRenda: false, conjugeRendaCentavos: 900_000 }),
      { saldo_devedor_reais: 120_000, classe_imovel: "terreno_em_condominio", imovel_financiado: "sim" },
    );
    expect(f.rendaConjugeCentavos).toBe(0);
    expect(f.saldoDevedorCentavos).toBe(12_000_000);
    expect(f.classeImovel).toBe("terreno_em_condominio");
    expect(f.imovelFinanciado).toBe(true);
  });

  it("fluxo completo: fatos montados de um lead qualificável passam na avaliação", () => {
    const f = montarFatos(lead(), {
      tem_imovel_garantia: "sim",
      imovel_regularizado: "sim",
      pendencia_bloqueante: "nao",
    });
    expect(avaliarQualificacao(f).qualificado).toBe(true);
  });
});

describe("mensagens do fluxo", () => {
  it("reunião marcada: confirma e pergunta dos documentos (sem link do portal)", () => {
    const m = msgConfirmacao("segunda-feira, 30/11 às 10:00", "https://meet.google.com/abc");
    expect(m).toContain("Agendado! ✅");
    expect(m).toMatch(/documentos/);
    expect(m).not.toContain("/portal/");
    expect(msgConfirmacao("segunda", null, false)).not.toContain("documentos");
  });

  it("pediu telefone: diz quem liga e de que número, sem link de vídeo nem documentos", () => {
    const m = msgConfirmacao("terça-feira, 29/12 às 17:30", null, false, { nome: "Rodrigo", artigo: "o", numero: "5547900000000" });
    expect(m).toContain("por telefone. Quem liga para você é o Rodrigo, por este número: (47) 90000-0000");
    expect(m).not.toMatch(/https?:|documentos/);
  });

  it("fila manual sem link quando documento não resolve (valor, LTV, renda)", () => {
    expect(reprovacaoDispensaDocumentos(["crédito abaixo de R$ 100.000"])).toBe(true);
    expect(reprovacaoDispensaDocumentos(["LTV 70% acima de 60%"])).toBe(true);
    expect(reprovacaoDispensaDocumentos(["imóvel não regularizado"])).toBe(false);
    const hora = "O Rodrigo fala com você hoje, até as 15h.";
    expect(msgManual("Ana", false, hora)).toContain(hora);
    expect(msgManual("Ana", false, hora)).not.toMatch(/documentos/);
    expect(msgManual("Ana", true, hora)).toMatch(/documentos/);
    // Sem link solto: primeiro a PERGUNTA, o link só quando ele aceita.
    expect(msgManual("Ana", true, hora)).not.toContain("http");
  });

  it("horários: agradece só quando nada foi respondido antes", () => {
    const slots = [{ inicioISO: "2026-12-03T15:00:00-03:00", label: "quinta-feira, 03/12 às 15:00" }] as never;
    expect(msgOfertaHorarios("Ana", slots)).toMatch(/^Obrigada, Ana! Já tenho o que preciso 🙂 O próximo passo/);
    expect(msgOfertaHorarios("Ana", slots, true)).toMatch(/^O próximo passo é uma conversa por vídeo/);
  });

  it("recusa de imóvel explica o motivo e não promete nada", () => {
    expect(msgRecusaImovel("Ana", "rural")).toMatch(/rural/);
    expect(msgRecusaImovel("Ana", "terreno_fora_condominio")).toMatch(/condomínio/);
    const lote = msgRecusaImovel("Ana", "lote_divida_loteadora");
    expect(lote).toMatch(/dívida com a loteadora/);
    expect(lote).toMatch(/Quando o lote estiver quitado, ou se você tiver outro imóvel/);
  });
});

describe("proximaPerguntaRoteiro (quando o PDF previsto não sai)", () => {
  it("objetivo primeiro; depois o primeiro dado que o motor ainda precisa", () => {
    expect(proximaPerguntaRoteiro(false, [])).toMatch(/para que você precisa/);
    expect(proximaPerguntaRoteiro(true, ["se o terreno fica dentro de um condomínio", "se o imóvel está regularizado"])).toMatch(
      /condomínio/,
    );
    expect(proximaPerguntaRoteiro(true, ["se o lote já está quitado com a loteadora"])).toMatch(/loteadora/);
    expect(proximaPerguntaRoteiro(true, ["se há pendência jurídica no imóvel"])).toMatch(/pendência/);
  });
  it("nada faltando no motor → urgência (último passo do roteiro)", () => {
    expect(proximaPerguntaRoteiro(true, [])).toMatch(/Em quanto tempo/);
  });
});

describe("respostaEPasso (o convite entrava no meio da lista)", () => {
  const convite = "Tenho estes horários:\n• quarta-feira às 10:30";
  it("pediu os documentos: a lista fica com a resposta, e o passo sai em outra mensagem", () => {
    expect(respostaEPasso("Aqui está a lista para você separar.", convite, true)).toEqual({
      texto: "Aqui está a lista para você separar.",
      depois: convite,
    });
  });
  it("sem documentos: uma mensagem só, como sempre", () => {
    expect(respostaEPasso("Isso mesmo.", convite, false)).toEqual({ texto: `Isso mesmo.\n\n${convite}` });
    expect(respostaEPasso("", convite, false)).toEqual({ texto: convite });
  });
});

describe("respostaAntesDoFecho (pergunta do cliente no fim da qualificação)", () => {
  const r = (resposta: string, mensagemCliente: string, mandouArquivo = false) =>
    respostaAntesDoFecho(resposta, { mensagemCliente, mandouArquivo });
  it("a resposta a uma pergunta sai antes do texto do sistema", () => {
    expect(r("Obrigada, Carlos. A sua mãe manda o RG dela.", "não tem nada\nquais documentos pego com minha mãe")).toBe(
      "A sua mãe manda o RG dela.",
    );
    expect(r("Dá para quitar antes, com desconto dos juros.", "não. e posso quitar antes?")).toMatch(/quitar antes/);
  });
  it("arquivo que precisa vir de novo não se perde", () => {
    expect(r("A foto chegou difícil de ler: consegue mandar de novo?", "pendência nenhuma", true)).toMatch(/mandar de novo/);
  });
  it("sem pergunta, só o texto do sistema", () => {
    expect(r("Obrigada, já anotei.", "não, nenhuma")).toBe("");
  });
  it("sem ponto de interrogação, mas pedindo resposta", () => {
    expect(r("Um consultor confere tudo, de segunda a sexta.", "nenhuma\npronto e agora o que acontece")).toMatch(/consultor confere/);
    expect(
      r("Obrigada, Nina. Faz todo sentido esclarecer isso antes, e não há pressa nenhuma.", "Entendi. Espero que ele me explique isso antes de eu juntar tudo"),
    ).toMatch(/não há pressa/);
    expect(r("Obrigada. Agora vou te explicar como funciona a operação, com calma.", "nenhuma")).toBe("");
  });
  it("agradecimento solto e oferta do link ficam de fora", () => {
    expect(r("Obrigada, já anotei. Posso te mandar o link?", "quanto tempo demora?")).toBe("");
  });
});
