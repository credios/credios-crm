import { describe, expect, it } from "vitest";

import {
  distribuirFila,
  grupoDaFila,
  passoEquivalente,
  passoInicial,
  vagaDe,
  type ClienteDaFila,
} from "../scripts/recomeco-fila";

const AGORA = new Date("2026-12-25T15:00:00Z");
const ha = (dias: number) => new Date(AGORA.getTime() - dias * 86_400_000);

let n = 0;
const cliente = (sobre: Partial<ClienteDaFila> = {}): ClienteDaFila => ({
  id: `c${String(++n).padStart(3, "0")}`,
  consultorId: "gabriel",
  status: "conversa_inicial",
  valorCentavos: 1000,
  perfilA: false,
  teveReuniaoOuDocumento: false,
  clienteFalouEm: ha(200),
  nosFalamosEm: ha(150),
  ...sobre,
});
const opcoes = { inicio: "2027-01-05", porDia: 5, agora: AGORA };

describe("recomeço da fila", () => {
  it("5 por dia útil por consultor, a partir de 05/01, pulando o fim de semana", () => {
    const fila = distribuirFila(
      [
        ...Array.from({ length: 23 }, () => cliente()),
        ...Array.from({ length: 7 }, () => cliente({ consultorId: "rodrigo" })),
      ],
      opcoes,
    );
    const dias = (dono: string) => {
      const conta: Record<string, number> = {};
      for (const l of fila.filter((x) => x.cliente.consultorId === dono)) conta[l.dia] = (conta[l.dia] ?? 0) + 1;
      return conta;
    };
    expect(dias("gabriel")).toEqual({
      "2027-01-05": 5, "2027-01-06": 5, "2027-01-07": 5, "2027-01-08": 5, "2027-01-11": 3,
    });
    expect(dias("rodrigo")).toEqual({ "2027-01-05": 5, "2027-01-06": 2 });
  });

  it("ninguém some, ninguém muda de consultor", () => {
    const todos = [cliente(), cliente({ consultorId: "rodrigo" }), cliente({ consultorId: null })];
    const fila = distribuirFila(todos, opcoes);
    expect(fila.map((l) => l.cliente).sort((a, b) => a.id.localeCompare(b.id))).toEqual(todos);
    expect(fila.every((l) => l.dia === "2027-01-05")).toBe(true);
  });

  it("ordem: respondeu por último, Perfil A, reunião ou documento, conversou há pouco, parado", () => {
    const parado = cliente({ valorCentavos: 9_000_000 });
    const conversou = cliente({ clienteFalouEm: ha(40), nosFalamosEm: ha(39) });
    const reuniao = cliente({ teveReuniaoOuDocumento: true });
    const perfilA = cliente({ perfilA: true });
    const respondeu = cliente({ clienteFalouEm: ha(10), nosFalamosEm: ha(12) });
    const fila = distribuirFila([parado, conversou, reuniao, perfilA, respondeu], opcoes);
    expect(fila.map((l) => l.cliente.id)).toEqual(
      [respondeu, perfilA, reuniao, conversou, parado].map((c) => c.id),
    );
    expect(grupoDaFila(cliente({ clienteFalouEm: null, nosFalamosEm: null }), AGORA)).toBe(5);
    // Falamos com ele há 10 dias: não é cliente parado, mesmo sem resposta no CRM.
    expect(grupoDaFila(cliente({ clienteFalouEm: null, nosFalamosEm: ha(10) }), AGORA)).toBe(4);
  });

  it("no mesmo grupo, primeiro quem teve contato há pouco, depois o maior valor", () => {
    const antigoCaro = cliente({ perfilA: true, valorCentavos: 900 });
    const antigo = cliente({ perfilA: true, valorCentavos: 100 });
    const recente = cliente({ perfilA: true, valorCentavos: 1, nosFalamosEm: ha(9) });
    expect(distribuirFila([antigo, antigoCaro, recente], opcoes).map((l) => l.cliente.id)).toEqual(
      [recente, antigoCaro, antigo].map((c) => c.id),
    );
  });

  it("Perfil A em conversa inicial começa pela ligação", () => {
    expect(passoInicial({ status: "conversa_inicial", perfilA: true })).toBe(1);
    expect(passoInicial({ status: "aguardando_resposta", perfilA: true })).toBe(0);
    expect(passoInicial({ status: "conversa_inicial", perfilA: false })).toBe(0);
  });

  it("conta quem já estava marcado para o dia", () => {
    const ocupados = new Map([
      [vagaDe("gabriel", "2027-01-05"), 3],
      [vagaDe("gabriel", "2027-01-06"), 5],
      [vagaDe("rodrigo", "2027-01-05"), 5],
    ]);
    const fila = distribuirFila(Array.from({ length: 4 }, () => cliente()), { ...opcoes, ocupados });
    expect(fila.map((l) => l.dia)).toEqual(["2027-01-05", "2027-01-05", "2027-01-07", "2027-01-07"]);
  });

  it("quem mantém a data continua no mesmo tipo de tarefa", () => {
    const novos = [{ tipo: "mensagem" }, { tipo: "ligacao" }, { tipo: "decisao" }];
    expect(passoEquivalente("decisao", novos)).toBe(2);
    expect(passoEquivalente("ligacao", novos)).toBe(1);
    expect(passoEquivalente("mensagem", novos)).toBe(0);
    expect(passoEquivalente(undefined, novos)).toBe(0);
    expect(passoEquivalente("ligacao", [{ tipo: "mensagem" }, { tipo: "decisao" }])).toBe(0);
  });
});
