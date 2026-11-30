import { describe, expect, it } from "vitest";

import {
  ehMensagemDaConversa,
  montarFluxo,
  rotuloDoDia,
  tipoDoCanal,
  tituloDoContato,
  tituloECorpoDaAnotacao,
  type InteracaoFluxo,
} from "@/lib/leads/atividade";

// 02/12/2026, 15:00 em Brasília.
const AGORA = new Date("2026-12-02T18:00:00Z");
const ROTULOS = { status: { novo: "Novo", aguardando_resposta: "Aguardando resposta" }, usuarios: {} };

function i(sobre: Partial<InteracaoFluxo> & { id: string; tipo: string; criadoEm: string }): InteracaoFluxo {
  return { conteudo: null, metadata: null, autorId: "u1", autorNome: "Rodrigo", ...sobre };
}

const status = (id: string, criadoEm: string) =>
  i({
    id,
    tipo: "mudanca_status",
    criadoEm,
    autorId: null,
    autorNome: null,
    conteudo: "Status alterado de novo para aguardando_resposta",
  });

describe("rotuloDoDia", () => {
  it("usa Hoje, Ontem e a data curta", () => {
    expect(rotuloDoDia("2026-12-02", AGORA)).toBe("Hoje");
    expect(rotuloDoDia("2026-12-01", AGORA)).toBe("Ontem");
    expect(rotuloDoDia("2026-11-27", AGORA)).toBe("27 nov");
    expect(rotuloDoDia("2025-11-27", AGORA)).toBe("27 nov 2025");
  });
});

describe("montarFluxo", () => {
  const base = { rotulos: ROTULOS, agora: AGORA, conversa: null, filtro: "tudo" as const };

  it("ordena do mais recente ao mais antigo e separa por dia", () => {
    const blocos = montarFluxo(
      [
        i({ id: "a", tipo: "ligacao", criadoEm: "2026-12-01T13:00:00Z" }),
        i({ id: "b", tipo: "email", criadoEm: "2026-12-02T14:00:00Z" }),
        i({ id: "c", tipo: "contato", criadoEm: "2026-12-02T12:00:00Z" }),
      ],
      base,
    );
    expect(blocos.map((b) => b.rotulo)).toEqual(["Hoje", "Ontem"]);
    expect(blocos[0]!.itens.map((x) => x.id)).toEqual(["b", "c"]);
    expect(blocos[1]!.itens.map((x) => x.id)).toEqual(["a"]);
  });

  it("anotação antiga da mesa (tipo anotacao) não entra no fluxo", () => {
    const blocos = montarFluxo(
      [i({ id: "n", tipo: "anotacao", criadoEm: "2026-12-02T14:00:00Z" })],
      base,
    );
    expect(blocos).toEqual([]);
  });

  it("evento do sistema vira uma linha com texto de gente", () => {
    const [bloco] = montarFluxo([status("s1", "2026-12-02T14:00:00Z")], base);
    const item = bloco!.itens[0]!;
    expect(item.tipo).toBe("sistema");
    if (item.tipo === "sistema") {
      expect(item.item.texto).toBe("Status: Novo → Aguardando resposta");
    }
  });

  it("três eventos do sistema seguidos recolhem; dois não", () => {
    const tres = montarFluxo(
      [
        status("s1", "2026-12-02T14:03:00Z"),
        status("s2", "2026-12-02T14:02:00Z"),
        status("s3", "2026-12-02T14:01:00Z"),
      ],
      base,
    );
    expect(tres[0]!.itens).toHaveLength(1);
    expect(tres[0]!.itens[0]).toMatchObject({ tipo: "sistema-grupo" });

    const dois = montarFluxo(
      [status("s1", "2026-12-02T14:02:00Z"), status("s2", "2026-12-02T14:01:00Z")],
      base,
    );
    expect(dois[0]!.itens.map((x) => x.tipo)).toEqual(["sistema", "sistema"]);
  });

  it("um contato no meio interrompe a corrida de eventos", () => {
    const blocos = montarFluxo(
      [
        status("s1", "2026-12-02T14:05:00Z"),
        status("s2", "2026-12-02T14:04:00Z"),
        i({ id: "c", tipo: "ligacao", criadoEm: "2026-12-02T14:03:00Z" }),
        status("s3", "2026-12-02T14:02:00Z"),
        status("s4", "2026-12-02T14:01:00Z"),
      ],
      base,
    );
    expect(blocos[0]!.itens.map((x) => x.tipo)).toEqual([
      "sistema",
      "sistema",
      "contato",
      "sistema",
      "sistema",
    ]);
  });

  it("as mensagens da Heloísa viram um item só, na hora da última", () => {
    const robo = (id: string, criadoEm: string) =>
      i({ id, tipo: "whatsapp_enviado", criadoEm, autorId: null, autorNome: null, conteudo: "Oi" });
    const blocos = montarFluxo(
      [
        robo("m1", "2026-12-02T14:00:00Z"),
        robo("m2", "2026-12-02T14:10:00Z"),
        i({ id: "c", tipo: "ligacao", criadoEm: "2026-12-02T14:05:00Z" }),
      ],
      { ...base, conversa: { total: 4, ultimaEm: "2026-12-02T14:10:00Z" } },
    );
    expect(blocos[0]!.itens.map((x) => x.tipo)).toEqual(["conversa", "contato"]);
    expect(blocos[0]!.itens[0]).toMatchObject({ tipo: "conversa", total: 4 });
  });

  it("mensagem registrada pelo consultor (com autor) é contato, não conversa", () => {
    expect(ehMensagemDaConversa({ tipo: "whatsapp_enviado", autorId: null })).toBe(true);
    expect(ehMensagemDaConversa({ tipo: "whatsapp_enviado", autorId: "u1" })).toBe(false);
    const [bloco] = montarFluxo(
      [i({ id: "w", tipo: "whatsapp_enviado", criadoEm: "2026-12-02T14:00:00Z", conteudo: "Registro" })],
      base,
    );
    expect(bloco!.itens[0]).toMatchObject({ tipo: "contato" });
  });

  it("o filtro Contatos tira os eventos do sistema e mantém a conversa", () => {
    const blocos = montarFluxo(
      [
        status("s1", "2026-12-02T14:00:00Z"),
        i({ id: "c", tipo: "reuniao", criadoEm: "2026-12-02T13:00:00Z" }),
      ],
      { ...base, filtro: "contatos", conversa: { total: 2, ultimaEm: "2026-12-02T12:00:00Z" } },
    );
    expect(blocos[0]!.itens.map((x) => x.tipo)).toEqual(["contato", "conversa"]);
  });
});

describe("tituloDoContato", () => {
  it("diz se a ligação foi atendida", () => {
    expect(tituloDoContato({ tipo: "ligacao", metadata: { atendida: true } })).toBe("Ligação · atendida");
    expect(tituloDoContato({ tipo: "ligacao", metadata: { atendeu: false } })).toBe("Ligação · não atendida");
    expect(tituloDoContato({ tipo: "ligacao", metadata: null })).toBe("Ligação");
    expect(tituloDoContato({ tipo: "whatsapp_recebido", metadata: null })).toBe("WhatsApp");
  });
});

describe("tipoDoCanal", () => {
  it("mapeia o canal do compositor para o tipo que a API aceita", () => {
    expect(tipoDoCanal("whatsapp")).toBe("whatsapp_recebido");
    expect(tipoDoCanal("ligacao")).toBe("ligacao");
    expect(tipoDoCanal("reuniao")).toBe("reuniao");
    expect(tipoDoCanal("outro")).toBe("contato");
  });
});

describe("tituloECorpoDaAnotacao", () => {
  it("usa o título; sem ele, a primeira linha", () => {
    expect(tituloECorpoDaAnotacao({ titulo: "Cônjuge", conteudo: "Maria, 40 anos" })).toEqual({
      titulo: "Cônjuge",
      corpo: "Maria, 40 anos",
    });
    expect(
      tituloECorpoDaAnotacao({ titulo: null, conteudo: "Pendência no cartório\nFalta certidão" }),
    ).toEqual({ titulo: "Pendência no cartório", corpo: "Falta certidão" });
  });
});
