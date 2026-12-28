import { describe, expect, it } from "vitest";

import {
  cadenciaParada,
  chaveDaLinha,
  classificar,
  DIAS_CADENCIA_PARADA,
  diasUteisEntre,
  duracaoCurta,
  LIMITE_ITENS_POR_GRUPO,
  minutosUteisDecorridos,
  montarGrupos,
  quandoReuniao,
  rotuloDiaReuniao,
  textoUltimoRegistro,
  type FilaItem,
  type GrupoMesa,
} from "@/lib/minha-mesa/grupos";

// 30/11/2026 é segunda-feira. Feriado nacional na sexta, 20/11 (Consciência Negra).
const brt = (s: string) => new Date(`${s}-03:00`);

describe("diasUteisEntre", () => {
  it("conta os dias úteis depois do dia de partida, até o dia de chegada", () => {
    const chegou = brt("2026-11-27T17:00:00"); // sexta
    expect(diasUteisEntre(chegou, brt("2026-11-27T18:00:00"))).toBe(0);
    expect(diasUteisEntre(chegou, brt("2026-11-28T10:00:00"))).toBe(0); // sábado
    expect(diasUteisEntre(chegou, brt("2026-11-30T17:00:00"))).toBe(1); // segunda
    expect(diasUteisEntre(chegou, brt("2026-12-01T17:00:00"))).toBe(2);
    expect(diasUteisEntre(chegou, brt("2026-12-02T09:00:00"))).toBe(3);
  });

  it("ignora feriado nacional", () => {
    // Quinta 19/11 → segunda 23/11: a sexta 20/11 é feriado, sobra só a segunda.
    expect(diasUteisEntre(brt("2026-11-19T10:00:00"), brt("2026-11-23T10:00:00"))).toBe(1);
  });

  it("usa o dia no fuso de Brasília, não em UTC", () => {
    // 23h de terça no BRT já é quarta em UTC, mas ainda é o mesmo dia útil.
    expect(diasUteisEntre(brt("2026-12-01T09:00:00"), brt("2026-12-01T23:30:00"))).toBe(0);
  });
});

describe("minutosUteisDecorridos", () => {
  it("conta só o horário comercial (08h–18h, dias úteis)", () => {
    expect(minutosUteisDecorridos(brt("2026-11-30T10:00:00"), brt("2026-11-30T10:40:00"))).toBe(40);
    // sexta 17h30 → segunda 8h30: 30 min na sexta + 30 na segunda
    expect(minutosUteisDecorridos(brt("2026-11-27T17:30:00"), brt("2026-11-30T08:30:00"))).toBe(60);
    // antes de abrir
    expect(minutosUteisDecorridos(brt("2026-11-30T06:00:00"), brt("2026-11-30T08:20:00"))).toBe(20);
    // fim de semana
    expect(minutosUteisDecorridos(brt("2026-11-28T10:00:00"), brt("2026-11-28T12:00:00"))).toBe(0);
    // feriado
    expect(minutosUteisDecorridos(brt("2026-11-20T10:00:00"), brt("2026-11-20T12:00:00"))).toBe(0);
  });
});

describe("textos", () => {
  it("duracaoCurta", () => {
    expect(duracaoCurta(40)).toBe("40 min");
    expect(duracaoCurta(120)).toBe("2h");
    expect(duracaoCurta(130)).toBe("2h10");
    expect(duracaoCurta(24 * 60)).toBe("1 dia");
    expect(duracaoCurta(5 * 24 * 60)).toBe("5 dias");
  });

  it("quandoReuniao: hoje, ontem e data", () => {
    const agora = brt("2026-11-30T15:00:00");
    expect(quandoReuniao(brt("2026-11-30T10:00:00"), agora)).toBe("hoje, 10h");
    expect(quandoReuniao(brt("2026-11-29T14:30:00"), agora)).toBe("ontem, 14h30");
    expect(quandoReuniao(brt("2026-11-12T09:00:00"), agora)).toBe("12/11, 9h");
  });

  it("rotuloDiaReuniao: hoje, amanhã, dia da semana e data", () => {
    const agora = brt("2026-11-30T15:00:00"); // segunda
    expect(rotuloDiaReuniao(brt("2026-11-30T17:00:00"), agora)).toBe("hoje");
    expect(rotuloDiaReuniao(brt("2026-12-01T09:00:00"), agora)).toBe("amanhã");
    expect(rotuloDiaReuniao(brt("2026-12-03T16:30:00"), agora)).toBe("qui");
    expect(rotuloDiaReuniao(brt("2026-12-12T10:00:00"), agora)).toBe("12/12");
  });

  it("textoUltimoRegistro: conteúdo, rótulo do tipo e corte", () => {
    expect(textoUltimoRegistro("ligacao", "Atendeu")).toBe("Ligação: Atendeu");
    expect(textoUltimoRegistro("whatsapp_enviado", null)).toBe("WhatsApp enviado");
    expect(textoUltimoRegistro("anotacao", "a".repeat(300)).length).toBeLessThan(170);
  });
});

describe("classificar — primeiro contato", () => {
  const agora = brt("2026-11-30T10:30:00"); // segunda, 10h30

  it("atrasado há poucos minutos fica em Agora, em vermelho", () => {
    const c = classificar(
      { tipo: "primeiro_contato", atribuidoEm: brt("2026-11-30T09:50:00"), prazoDesde: brt("2026-11-30T09:50:00"), perfil: null, alertaAberto: true },
      agora,
    );
    expect(c.grupo).toBe("agora");
    expect(c.tom).toBe("atrasado");
    expect(c.motivo).toBe("1º contato atrasado há 10 min"); // 40 min úteis − 30 de prazo
  });

  it("Perfil A tem prazo de 15 minutos", () => {
    const c = classificar(
      { tipo: "primeiro_contato", atribuidoEm: brt("2026-11-30T10:05:00"), prazoDesde: brt("2026-11-30T10:05:00"), perfil: "A1", alertaAberto: false },
      agora,
    );
    expect(c.motivo).toBe("1º contato atrasado há 10 min"); // 25 − 15
    expect(c.tom).toBe("atrasado");
  });

  it("Perfil A: o prazo conta do aviso, não da atribuição", () => {
    const fato = { tipo: "primeiro_contato" as const, atribuidoEm: brt("2026-11-30T10:05:00"), perfil: "A1", alertaAberto: false };
    expect(classificar({ ...fato, prazoDesde: brt("2026-11-30T10:20:00") }, agora).motivo).toBe("1º contato — vence em 5 min");
    // Aviso ainda por sair, no meio do expediente: o prazo inteiro pela frente.
    expect(classificar({ ...fato, prazoDesde: brt("2026-11-30T10:35:00") }, agora).motivo).toBe("1º contato — vence em 15 min");
  });

  it("dentro do prazo mostra quanto falta, em âmbar quando está perto", () => {
    const c = classificar(
      { tipo: "primeiro_contato", atribuidoEm: brt("2026-11-30T10:10:00"), prazoDesde: brt("2026-11-30T10:10:00"), perfil: null, alertaAberto: false },
      agora,
    );
    expect(c.motivo).toBe("1º contato — vence em 10 min");
    expect(c.tom).toBe("atencao");
    expect(c.grupo).toBe("agora");
  });

  it("chegou fora do horário comercial: o relógio do prazo não correu", () => {
    const c = classificar(
      { tipo: "primeiro_contato", atribuidoEm: brt("2026-11-28T10:00:00"), prazoDesde: brt("2026-11-28T10:00:00"), perfil: null, alertaAberto: false },
      brt("2026-11-28T12:00:00"),
    );
    expect(c.motivo).toBe("Novo — chegou fora do horário comercial");
    expect(c.tom).toBe("normal");
  });

  it("envelhecimento: 2 dias úteis ainda é Agora; o terceiro vira Decidir (decisão 26)", () => {
    const chegou = brt("2026-11-27T10:00:00"); // sexta
    const fato = { tipo: "primeiro_contato" as const, atribuidoEm: chegou, prazoDesde: chegou, perfil: null, alertaAberto: true };
    expect(classificar(fato, brt("2026-12-01T10:00:00")).grupo).toBe("agora"); // terça: 2 dias úteis
    const quarta = classificar(fato, brt("2026-12-02T10:00:00")); // quarta: 3
    expect(quarta.grupo).toBe("decidir");
    expect(quarta.motivo).toBe("1º contato atrasado há 5 dias — ainda vale?");
    expect(quarta.tom).toBe("atencao");
  });

  it("o caso do print (72 dias) aparece em Decidir, não em Agora", () => {
    const c = classificar(
      { tipo: "primeiro_contato", atribuidoEm: brt("2026-09-19T10:00:00"), prazoDesde: brt("2026-09-19T10:00:00"), perfil: "A2", alertaAberto: true },
      agora,
    );
    expect(c.grupo).toBe("decidir");
    expect(c.motivo).toContain("72 dias");
  });
});

describe("classificar — reunião sem registro", () => {
  const agora = brt("2026-11-30T10:00:00");
  const fato = (inicio: string) => ({ tipo: "reuniao_sem_desfecho" as const, inicio: brt(inicio) });

  it("até 7 dias: Agora, em vermelho", () => {
    const c = classificar(fato("2026-11-29T10:00:00"), agora);
    expect(c.grupo).toBe("agora");
    expect(c.tom).toBe("atrasado");
    expect(c.motivo).toBe("Reunião de ontem, 10h, sem registro");
  });

  it("exatamente 7 dias ainda é Agora; passou disso vai para Decidir", () => {
    expect(classificar(fato("2026-11-23T10:00:00"), agora).grupo).toBe("agora");
    const velha = classificar(fato("2026-11-23T08:00:00"), agora);
    expect(velha.grupo).toBe("decidir");
    expect(velha.motivo).toBe("Reunião de 23/11, 8h sem registro há 7 dias");
    const antiga = classificar(fato("2026-09-11T10:00:00"), agora);
    expect(antiga.grupo).toBe("decidir");
    expect(antiga.motivo).toContain("há 80 dias");
  });
});

describe("classificar — cadência, negociação, alto valor e faxina", () => {
  const agora = brt("2026-11-30T10:00:00");
  const cad = (over: Partial<Extract<Parameters<typeof classificar>[0], { tipo: "cadencia" }>> = {}) =>
    classificar(
      {
        tipo: "cadencia",
        passoTipo: "ligacao",
        passoIdx: 1,
        totalPassos: 5,
        titulo: "Ligação",
        energia: "O não já temos!",
        atrasoDias: 0,
        diasSemContato: 4,
        ...over,
      },
      agora,
    );

  it("passo de mensagem ou ligação é Hoje, com o texto de gente", () => {
    const c = cad();
    expect(c.grupo).toBe("hoje");
    expect(c.motivo).toBe("Passo 2 de 5 · ligação");
    expect(c.instrucao).toBe("Ligação — O não já temos!");
    expect(c.tom).toBe("normal");
  });

  it("passo atrasado vira âmbar e ganha 5 pontos", () => {
    const c = cad({ passoTipo: "mensagem", atrasoDias: 2 });
    expect(c.motivo).toBe("Passo 2 de 5 · mensagem · 2 dias de atraso");
    expect(c.tom).toBe("atencao");
    expect(c.score).toBe(95);
  });

  it("fim de cadência é Decidir", () => {
    const c = cad({ passoTipo: "decisao", diasSemContato: 7 });
    expect(c.grupo).toBe("decidir");
    expect(c.motivo).toBe("Sem resposta há 7 dias — decidir");
    expect(cad({ passoTipo: "decisao", diasSemContato: null }).motivo).toBe("Fim da cadência — decidir");
  });

  it("cliente que escreveu por último é Agora; virou o dia útil, está atrasado", () => {
    const desde = new Date(agora.getTime() - 40 * 60_000);
    expect(classificar({ tipo: "respondeu", desde }, agora)).toMatchObject({
      grupo: "agora",
      motivo: "Respondeu há 40 min",
      tom: "atencao",
    });
    const antes = new Date(agora.getTime() - 3 * 86_400_000);
    expect(classificar({ tipo: "respondeu", desde: antes }, agora).tom).toBe("atrasado");
  });

  it("dar notícia é Hoje; alto valor parado e faxina são Decidir", () => {
    expect(classificar({ tipo: "dar_noticia", diasSemContato: 6 }, agora)).toMatchObject({
      grupo: "hoje",
      motivo: "Sem notícia há 6 dias",
    });
    expect(classificar({ tipo: "alto_valor_parado", diasSemContato: 1 }, agora)).toMatchObject({
      grupo: "decidir",
      motivo: "Alto valor sem contato há 1 dia",
    });
    expect(classificar({ tipo: "faxina", diasParado: 40 }, agora)).toMatchObject({
      grupo: "decidir",
      motivo: "Parado há 40 dias — decidir",
    });
  });

  it("documentos novos são Agora, no singular e no plural", () => {
    expect(classificar({ tipo: "docs_novos", quantidade: 1 }, agora).motivo).toBe("1 documento novo no portal");
    expect(classificar({ tipo: "docs_novos", quantidade: 3 }, agora).motivo).toBe("3 documentos novos no portal");
    expect(classificar({ tipo: "docs_novos", quantidade: 3 }, agora).grupo).toBe("agora");
  });
});

// ── montarGrupos ────────────────────────────────────────────────────────────

function linha(id: string, grupo: GrupoMesa, over: Partial<FilaItem> = {}): FilaItem {
  return {
    chave: id,
    leadId: id,
    leadNome: `Lead ${id}`,
    whatsapp: null,
    status: "conversa_inicial",
    produto: "CGI",
    origem: null,
    cidade: null,
    estado: null,
    valorCreditoCentavos: 10_000_000,
    perfil: null,
    grupo,
    motivo: "x",
    motivoTipo: "cadencia",
    tom: "normal",
    score: 90,
    instrucao: null,
    acao: { tipo: "faxina", diasParado: 1 },
    mensagem: null,
    tarefa: null,
    ultimoRegistro: null,
    ...over,
  };
}

describe("chaveDaLinha", () => {
  const agora = new Date("2027-01-05T13:00:00Z");
  const respondeu = (iso: string) =>
    chaveDaLinha("a", { tipo: "respondeu", desde: new Date(iso) }, { tipo: "respondeu" }, agora);

  it("o cliente que escreve de novo depois de respondido é outra linha", () => {
    expect(respondeu("2027-01-05T12:00:00Z")).toBe(respondeu("2027-01-05T12:00:00Z"));
    expect(respondeu("2027-01-05T12:00:00Z")).not.toBe(respondeu("2027-01-05T12:50:00Z"));
  });

  it("outra reunião do mesmo cliente, ou o mesmo assunto em outro dia, também", () => {
    const reuniao = (reuniaoId: string, quando = agora) =>
      chaveDaLinha(
        "a",
        { tipo: "reuniao_sem_desfecho", inicio: agora },
        { tipo: "desfecho_reuniao", reuniaoId, quando: "hoje" },
        quando,
      );
    expect(reuniao("r1")).not.toBe(reuniao("r2"));
    expect(reuniao("r1")).not.toBe(reuniao("r1", new Date("2027-01-06T13:00:00Z")));
  });
});

describe("montarGrupos", () => {
  it("cliente novo que escreveu aparece como \"Respondeu\", não em Decidir", () => {
    const g = montarGrupos([
      linha("a", "decidir", { motivoTipo: "sla_estourado", score: 98 }),
      linha("a", "agora", { motivoTipo: "respondeu", score: 105 }),
    ]);
    expect(g.agora.itens.map((i) => i.motivoTipo)).toEqual(["respondeu"]);
    expect(g.decidir.total).toBe(0);
  });

  it("a contagem de cada grupo é a soma das linhas, sem repetir lead", () => {
    const g = montarGrupos([
      linha("a", "agora"),
      linha("b", "agora"),
      linha("c", "hoje"),
      linha("d", "decidir"),
      linha("e", "decidir"),
      linha("f", "decidir"),
    ]);
    expect(g.agora.total).toBe(2);
    expect(g.hoje.total).toBe(1);
    expect(g.decidir.total).toBe(3);
    expect(g.agora.itens).toHaveLength(2);
    expect(g.decidir.itens).toHaveLength(3);
  });

  it("o mesmo lead aparece uma vez só, no grupo mais urgente", () => {
    const g = montarGrupos([
      linha("a", "decidir", { score: 98 }),
      linha("a", "agora", { score: 60 }),
      linha("a", "hoje", { score: 99 }),
    ]);
    expect(g.agora.total).toBe(1);
    expect(g.hoje.total).toBe(0);
    expect(g.decidir.total).toBe(0);
  });

  it("no mesmo grupo vale a maior nota", () => {
    const g = montarGrupos([
      linha("a", "agora", { score: 85, motivo: "novo" }),
      linha("a", "agora", { score: 98, motivo: "sla" }),
    ]);
    expect(g.agora.itens[0]?.motivo).toBe("sla");
  });

  it("a contagem é a real, não o teto de linhas enviadas", () => {
    const muitos = Array.from({ length: LIMITE_ITENS_POR_GRUPO + 30 }, (_, i) => linha(`l${i}`, "decidir"));
    const g = montarGrupos(muitos);
    expect(g.decidir.total).toBe(LIMITE_ITENS_POR_GRUPO + 30);
    expect(g.decidir.itens).toHaveLength(LIMITE_ITENS_POR_GRUPO);
  });

  it("ordena por nota e depois por valor; Perfil A novo passa na frente", () => {
    const g = montarGrupos([
      linha("baixa", "agora", { score: 85, valorCreditoCentavos: 90_000_000 }),
      linha("alta", "agora", { score: 98, valorCreditoCentavos: 5_000_000 }),
      linha("perfilA", "agora", { score: 85, status: "novo", perfil: "A1" }),
      linha("empate", "agora", { score: 85, valorCreditoCentavos: 20_000_000 }),
    ]);
    expect(g.agora.itens.map((i) => i.leadId)).toEqual(["perfilA", "alta", "baixa", "empate"]);
  });

  it("conta os atrasados de todo o grupo (ponto vermelho em Agora)", () => {
    const g = montarGrupos([
      linha("a", "agora", { tom: "atrasado" }),
      linha("b", "agora", { tom: "atencao" }),
      linha("c", "agora", { tom: "atrasado" }),
      linha("d", "hoje", { tom: "atrasado" }),
    ]);
    expect(g.agora.atrasados).toBe(2);
    expect(g.hoje.atrasados).toBe(1);
    expect(g.decidir.atrasados).toBe(0);
  });

  it("fila vazia devolve três grupos zerados", () => {
    const g = montarGrupos([]);
    expect(g.agora).toEqual({ total: 0, atrasados: 0, itens: [] });
    expect(g.hoje.total + g.decidir.total).toBe(0);
  });
});

describe("cadenciaParada — passo vencido há uma semana vira decisão", () => {
  const base = { passoTipo: "mensagem" as const, atrasoDias: 3, diasSemContato: 10 };

  it("passo de mensagem ou ligação com 7 dias ou mais de atraso e sem contato há 5+ dias", () => {
    expect(DIAS_CADENCIA_PARADA).toBe(7);
    expect(cadenciaParada({ ...base, atrasoDias: 7 })).toBe(true);
    expect(cadenciaParada({ ...base, passoTipo: "ligacao", atrasoDias: 126 })).toBe(true);
  });

  it("até 6 dias de atraso continua sendo tarefa de hoje", () => {
    expect(cadenciaParada({ ...base, atrasoDias: 6 })).toBe(false);
    expect(cadenciaParada({ ...base, atrasoDias: 0 })).toBe(false);
  });

  it("cliente com contato recente não é lead parado, mesmo com o passo velho", () => {
    expect(cadenciaParada({ ...base, atrasoDias: 30, diasSemContato: 4 })).toBe(false);
    expect(cadenciaParada({ ...base, atrasoDias: 30, diasSemContato: 5 })).toBe(true);
  });

  it("sem data de contato conhecida conta como sem contato", () => {
    expect(cadenciaParada({ ...base, atrasoDias: 30, diasSemContato: null })).toBe(true);
  });

  it("passo de decisão não passa por aqui: ele já é Decidir", () => {
    expect(cadenciaParada({ ...base, passoTipo: "decisao", atrasoDias: 30 })).toBe(false);
  });
});

describe("cliente esperando o contato combinado", () => {
  const base = { tipo: "promessa" as const, pedida: false, dita: true, motivo: "pediu_pessoa", assunto: null };

  it("fica em Agora, na frente de tudo", () => {
    const c = classificar({ ...base, para: brt("2026-11-30T15:00:00") }, brt("2026-11-30T11:00:00"));
    expect(c).toMatchObject({
      grupo: "agora",
      tom: "atencao",
      motivo: "Cliente espera o seu contato hoje até as 15h",
      instrucao: "Pediu para falar com uma pessoa.",
    });
    const reuniao = classificar({ tipo: "reuniao_sem_desfecho", inicio: brt("2026-11-30T09:00:00") }, brt("2026-11-30T11:00:00"));
    expect(c.score).toBeGreaterThan(reuniao.score);
  });

  it("passou da hora, inclusive de outro dia", () => {
    expect(classificar({ ...base, para: brt("2026-11-30T15:00:00") }, brt("2026-11-30T15:20:00"))).toMatchObject({
      tom: "atrasado",
      motivo: "Cliente esperando desde as 15h",
    });
    expect(classificar({ ...base, para: brt("2026-11-27T10:15:00") }, brt("2026-11-30T09:00:00")).motivo).toBe(
      "Cliente esperando desde 27/11, 10h15",
    );
  });

  it("hora que o cliente não ouviu é só para a equipe", () => {
    expect(classificar({ ...base, dita: false, para: brt("2026-11-30T15:00:00") }, brt("2026-11-30T11:00:00")).motivo).toBe(
      "Falar com o cliente hoje até as 15h",
    );
  });
});
