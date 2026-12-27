import { describe, expect, it } from "vitest";

import { montarSituacao, resumoBancos, type DadosSituacao } from "@/lib/leads/situacao";

function dados(sobre: Partial<DadosSituacao> = {}): DadosSituacao {
  return {
    cgi: true,
    isMarketing: false,
    isAdmin: false,
    encerrado: false,
    statusRotulo: "Aguardando resposta",
    motivoEncerramento: null,
    atendimento: { heloisaConduzindo: false, consultorNome: "Rodrigo", desde: "01/12" },
    qualificacao: null,
    reuniao: null,
    score: null,
    temCpf: true,
    documentos: null,
    preAnalise: null,
    bancos: {},
    fechamento: null,
    ...sobre,
  };
}

const chaves = (d: DadosSituacao) => montarSituacao(d).map((l) => l.chave);

describe("montarSituacao", () => {
  it("mostra só as linhas que têm dado", () => {
    expect(chaves(dados())).toEqual(["atendimento"]);
  });

  it("a Heloísa conduzindo leva à aba Conversa", () => {
    const [atendimento] = montarSituacao(
      dados({ atendimento: { heloisaConduzindo: true, consultorNome: "Rodrigo", desde: "01/12" } }),
    );
    expect(atendimento).toMatchObject({ valor: "Heloísa", aba: "conversa" });
  });

  it("piloto de IA: mostra a escolha do cliente ou por que terminou", () => {
    const ativo = montarSituacao(dados({ pilotoIa: { ativo: true, desde: "28/12", motivoSaida: null } }));
    expect(ativo.find((l) => l.chave === "piloto-ia")?.valor).toBe("Escolha do cliente em 28/12");
    const saiu = montarSituacao(
      dados({ pilotoIa: { ativo: false, desde: "30/12", motivoSaida: "o cliente pediu para falar com uma pessoa" } }),
    );
    expect(saiu.find((l) => l.chave === "piloto-ia")?.valor).toBe(
      "Encerrado em 30/12: o cliente pediu para falar com uma pessoa",
    );
    // Chave desligada no meio do caminho: a linha some.
    expect(chaves(dados({ pilotoIa: { ativo: false, desde: "30/12", motivoSaida: null } }))).not.toContain("piloto-ia");
  });

  it("sem a Heloísa, diz com quem está e desde quando", () => {
    const [atendimento] = montarSituacao(dados());
    expect(atendimento?.valor).toBe("Rodrigo desde 01/12");
    expect(atendimento?.aba).toBeUndefined();
  });

  it("lead ativo sem dono pede atenção", () => {
    const [atendimento] = montarSituacao(
      dados({ atendimento: { heloisaConduzindo: false, consultorNome: null, desde: null } }),
    );
    expect(atendimento).toMatchObject({ valor: "Sem dono", tom: "atencao" });
  });

  it("score com CPF leva ao Crédito; sem CPF diz que falta", () => {
    const comScore = montarSituacao(dados({ score: { valor: 720, faixa: "Baixo risco" } }));
    expect(comScore.find((l) => l.chave === "score")).toMatchObject({
      valor: "720 · Baixo risco",
      aba: "credito",
    });
    const semCpf = montarSituacao(dados({ temCpf: false }));
    expect(semCpf.find((l) => l.chave === "score")).toMatchObject({
      valor: "Falta o CPF",
      tom: "atencao",
    });
  });

  it("documentos só aparecem quando algo chegou", () => {
    expect(chaves(dados({ documentos: { recebidos: 0, essenciais: 6, algumRecebido: false } }))).not.toContain(
      "documentos",
    );
    const linhas = montarSituacao(dados({ documentos: { recebidos: 2, essenciais: 6, algumRecebido: true } }));
    expect(linhas.find((l) => l.chave === "documentos")).toMatchObject({
      valor: "2 de 6",
      aba: "documentos",
    });
  });

  it("pré-análise impeditiva fica em vermelho", () => {
    const linhas = montarSituacao(dados({ preAnalise: "vermelho" }));
    expect(linhas.find((l) => l.chave === "pre-analise")).toMatchObject({
      valor: "Impeditivo",
      tom: "erro",
    });
  });

  it("quem marcou reunião pelo site aparece como \"Antes da reunião\"", () => {
    const linha = montarSituacao(dados({ qualificacao: "agenda" })).find((l) => l.chave === "qualificacao");
    expect(linha?.valor).toBe("Antes da reunião");
    const andamento = montarSituacao(dados({ qualificacao: "em_andamento" })).find((l) => l.chave === "qualificacao");
    expect(andamento?.valor).toBe("Em andamento");
  });

  it("marketing não vê atendimento, qualificação, documentos, pré-análise nem bancos", () => {
    const linhas = chaves(
      dados({
        isMarketing: true,
        qualificacao: "concluida",
        score: { valor: 700, faixa: "Médio" },
        documentos: { recebidos: 3, essenciais: 6, algumRecebido: true },
        preAnalise: "verde",
        bancos: { enviado: 2 },
      }),
    );
    expect(linhas).toEqual(["score"]);
  });

  it("condomínio não tem score, documentos, pré-análise nem bancos", () => {
    const linhas = chaves(
      dados({
        cgi: false,
        temCpf: false,
        qualificacao: "em_andamento",
        score: { valor: 700, faixa: "Médio" },
        documentos: { recebidos: 3, essenciais: 6, algumRecebido: true },
        preAnalise: "verde",
        bancos: { enviado: 2 },
      }),
    );
    expect(linhas).toEqual(["atendimento"]);
  });

  describe("fechamento", () => {
    const fechado = dados({
      encerrado: true,
      statusRotulo: "Fechado",
      fechamento: {
        banco: "Banco X",
        valorLiberado: "R$ 500.000",
        comissao: "R$ 12.000,00",
        data: "20/11",
      },
    });

    it("admin vê banco, valor, data e comissão", () => {
      const linhas = montarSituacao({ ...fechado, isAdmin: true });
      expect(linhas.find((l) => l.chave === "fechamento")?.valor).toBe("Banco X · R$ 500.000 · 20/11");
      expect(linhas.find((l) => l.chave === "comissao")?.valor).toBe("R$ 12.000,00");
    });

    it("quem não é admin nunca vê a comissão, mesmo que o dado chegue", () => {
      expect(chaves(fechado)).not.toContain("comissao");
    });

    it("sem dados de fechamento (gerente, consultor) não há linha de fechamento", () => {
      expect(chaves({ ...fechado, fechamento: null })).not.toContain("fechamento");
    });

    it("lead encerrado mostra o motivo", () => {
      const perdido = montarSituacao(
        dados({ encerrado: true, statusRotulo: "Perdido", motivoEncerramento: "Cliente desistiu" }),
      );
      expect(perdido.find((l) => l.chave === "encerramento")?.valor).toBe("Perdido · Cliente desistiu");
    });
  });
});

describe("resumoBancos", () => {
  it("sem bancos não devolve nada", () => {
    expect(resumoBancos({})).toBeNull();
  });

  it("resume por status, do mais adiantado ao menos", () => {
    expect(resumoBancos({ enviado: 2, em_analise: 1 })).toBe("3 bancos · 1 em análise · 2 enviados");
    expect(resumoBancos({ aprovado: 1 })).toBe("1 banco · 1 aprovado");
  });
});
