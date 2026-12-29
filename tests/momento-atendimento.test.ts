import { describe, expect, it } from "vitest";

import { PROMPT_ASSISTENTE } from "@/lib/whatsapp/assistente/prompt";
import { buildLeadContext } from "@/lib/whatsapp/heloisa";
import { linkDuvidoso, tirarLinkDuvidoso } from "@/lib/whatsapp/links";
import { blocoMomento, excessoNaResposta, momentoDoAtendimento, soAchouCaro } from "@/lib/whatsapp/momento";

// O caso de 28/12/2026: cliente com documentos entregues e pedido em dois bancos,
// atendido como se tivesse acabado de chegar.

const base = { status: "conversa_inicial", bancos: 0, algumDocumento: false, documentosCompletos: false };

describe("momentoDoAtendimento", () => {
  it.each([
    [{}, "conhecendo"],
    [{ status: "aguardando_documentacao" }, "conhecendo"],
    [{ algumDocumento: true }, "documentos"],
    [{ status: "aguardando_cadastro", algumDocumento: true, bancos: 2 }, "analise"],
    [{ algumDocumento: true, documentosCompletos: true }, "analise"],
    [{ status: "documentacao_enviada" }, "analise"],
  ])("%o é %s", (p, esperado) => expect(momentoDoAtendimento({ ...base, ...p })).toBe(esperado));
});

describe("o que a IA lê em cada momento", () => {
  it("só pergunta sobre ele enquanto está conhecendo", () => {
    expect(blocoMomento("conhecendo", 0)).not.toMatch(/Não pergunte nada/);
    expect(blocoMomento("documentos", 0)).toMatch(/Não pergunte nada sobre ele, o trabalho/);
    expect(blocoMomento("analise", 2)).toMatch(/ENVIADA a 2 instituições/);
    expect(blocoMomento("analise", 1)).toMatch(/ENVIADA a uma instituição/);
    expect(blocoMomento("analise", 0)).toMatch(/JÁ FORAM ENTREGUES/);
  });

  it("chega aos dois assistentes, e a Heloísa das outras páginas não muda (teste A/B)", () => {
    const lead = { nome: "Ana Souza" } as Parameters<typeof buildLeadContext>[0];
    const momento = { qual: "analise" as const, bancos: 2 };
    expect(PROMPT_ASSISTENTE).toContain("Em que pé está");
    expect(buildLeadContext(lead, { piloto: true, momento })).toContain("A SOLICITAÇÃO JÁ FOI ENVIADA");
    expect(buildLeadContext(lead, { piloto: true, momento, porDizer: ["x"] })).not.toContain("ainda não ouviu sobre a Credios");
    expect(buildLeadContext(lead, { momento })).not.toContain("A SOLICITAÇÃO JÁ FOI ENVIADA");
  });
});

describe("excessoNaResposta", () => {
  // As mensagens reais que o owner reprovou.
  it.each([
    "E nesse trabalho você emite nota fiscal?",
    "Você tem clientes fixos ou cada vez é um cliente diferente?",
    "O seu trabalho tem alguma rede social ou site?",
    "Há quanto tempo você trabalha com isso?",
  ])("detalhe do trabalho, em qualquer momento: %s", (t) => {
    for (const m of ["conhecendo", "documentos", "analise", null] as const) expect(excessoNaResposta(t, "faço frete", m)).toMatch(/detalhe/);
  });

  it("aviso óbvio sem ele perguntar", () => {
    const aviso = "Só toma um cuidado, o crédito ainda está em análise.";
    expect(excessoNaResposta(aviso, "vou abrir uma lavanderia", "analise")).toMatch(/aviso/);
    expect(excessoNaResposta(aviso, "então já foi aprovado né?", "analise")).toBeNull();
  });

  it("pergunta que não é de documento só cabe enquanto está conhecendo", () => {
    expect(excessoNaResposta("Para quando você precisa?", "ok", "conhecendo")).toBeNull();
    expect(excessoNaResposta("Para quando você precisa?", "ok", "documentos")).toMatch(/Nesta etapa/);
    expect(excessoNaResposta("Consegue me mandar a certidão hoje?", "ok", "analise")).toBeNull();
    expect(excessoNaResposta("Vocês vivem em união estável?", "ok", "documentos")).toBeNull();
    expect(excessoNaResposta("Você é solteiro mesmo? Se for, é a de nascimento.", "ok", "analise")).toBeNull();
  });

  it("deixa passar o que é útil", () => {
    expect(excessoNaResposta("A fatura do cartão entra nessa conta?", "quero quitar dívidas", "conhecendo")).toBeNull();
    expect(excessoNaResposta("Falta só a autorização assinada.", "faço frete", "analise")).toBeNull();
  });
});

describe("aviso de garantia que ninguém pediu (owner, 28/12/2026)", () => {
  it.each([
    // A mensagem real que ele reprovou.
    "Enquanto você olha a proposta, um ponto importante: a casa fica em garantia e você continua usando normalmente, mas, se as parcelas deixarem de ser pagas, o banco pode retomar o imóvel.",
    "Por isso, veja se a parcela cabe com folga no seu mês.",
    "Vale lembrar que o apartamento fica em garantia.",
    "É importante saber que a parcela muda todo mês.",
  ])("volta para reescrever: %s", (t) => {
    for (const m of ["conhecendo", "analise"] as const) expect(excessoNaResposta(t, "E o que estou fazendo agora!", m)).toMatch(/aviso ou conselho/);
  });

  it.each(["E se eu atrasar, perco a casa?", "Como funciona essa garantia?", "tenho medo de perder o imóvel"])("ele perguntou: %s", (dele) =>
    expect(
      excessoNaResposta("Não por um atraso. Se nada for pago, aí sim a instituição pode retomar o imóvel.", dele, "conhecendo"),
    ).toBeNull(),
  );

  it.each([
    "O da proposta é o Proposta Inter - Italo.pdf. O outro é a autorização, que serve só para os outros bancos.",
    "O seu apartamento entra como garantia e o crédito é para comprar a casa.",
    "A parcela é corrigida todo mês pelo IPCA, que é a inflação oficial.",
  ])("texto comum passa: %s", (t) => expect(excessoNaResposta(t, "ok", "conhecendo")).toBeNull());
  it("perguntar que parcela cabe para ele é conversa", () =>
    expect(excessoNaResposta("Que valor de parcela cabe no seu mês?", "achei caro", "conhecendo")).toBeNull());
});

describe("achar caro não é desistir (owner, 28/12/2026)", () => {
  it.each([
    // A mensagem real em que o assistente parou.
    "Nenhum vou correr sabe, um juro exorbitante desses ainda corrigido pelo IPCA aí amigo pego 850 mil e vou pagar quase 3 milhões!!!",
    "muito caro isso, assim não quero",
    "Essa taxa está salgada demais",
  ])("é objeção: %s", (t) => expect(soAchouCaro(t)).toBe(true));
  it.each([
    "Achei caro e já fechei com o Bradesco",
    "Os juros são altos, não tenho mais interesse",
    "pode cancelar, a taxa é alta",
    "Obrigado, vou deixar para o ano que vem",
  ])("não é só objeção: %s", (t) => expect(soAchouCaro(t)).toBe(false));
});

describe("links", () => {
  it("tira a frase do link duvidoso e mantém o resto", () => {
    expect(tirarLinkDuvidoso("Falta a matrícula. Peça em cartorio-facil.com hoje.")).toBe("Falta a matrícula.");
    expect(tirarLinkDuvidoso("Peça em https://ridigital.org.br.")).toBe("Peça em https://ridigital.org.br.");
  });
  it("texto comum não tem link", () => {
    expect(linkDuvidoso("Pode mandar aos poucos.Se preferir, tudo junto. São R$ 1.200,00 ou 1,5%.")).toBeNull();
  });
});
