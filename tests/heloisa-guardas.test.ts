import { describe, expect, it } from "vitest";

import {
  afirmaAgendamento,
  ehOptOut,
  querConferirContato,
  querMexerNaReuniao,
  querMexerNaReuniaoNoRoteiro,
  prefereTelefone,
  recusaLigacao,
} from "@/lib/whatsapp/guardas";

describe("afirmaAgendamento (trava anti-reunião-fantasma)", () => {
  // Frases REAIS da auditoria de 26/11/2026: a IA confirmou e nenhuma reunião
  // foi criada. A trava antiga deixou passar todas.
  it.each([
    "Confirmado: segunda-feira, 02/11 às 08:30",
    "Ficou confirmado sexta-feira, 21/08 às 08:30 com o nosso consultor 📅",
    "Fechado, sexta 21/08 às 08:00",
    "Confirmado então: hoje… 17:30",
    "Confirmado pra segunda-feira, 23/11 às 08:00",
    "Vou deixar agendado pra hoje, sexta às 17h30",
    "Perfeito! Está marcado para amanhã às 10h 🙂",
    "Combinado, quinta às 15h!",
  ])("pega: %s", (texto) => {
    expect(afirmaAgendamento(texto)).toBe(true);
  });

  it.each([
    "Tenho segunda às 08:30 ou terça às 17:00 — qual fica melhor pra você?",
    "Pode ser amanhã às 10h?",
    "Um instante, vou confirmar na agenda",
    "Sem problema! O consultor fala com você por mensagem 🙂",
    "Qual horário fica melhor pra você?",
  ])("não pega: %s", (texto) => {
    expect(afirmaAgendamento(texto)).toBe(false);
  });
});

describe("ehOptOut", () => {
  it("reconhece o botão 'Agora não' com ou sem acento", () => {
    expect(ehOptOut("Agora não")).toBe(true);
    expect(ehOptOut("  agora nao ")).toBe(true);
  });
  it("não confunde com frases maiores", () => {
    expect(ehOptOut("agora não posso, me chama amanhã")).toBe(false);
  });
});

describe("querMexerNaReuniao", () => {
  it("detecta pedido de remarcação/cancelamento", () => {
    expect(querMexerNaReuniao("Pode reagendar?")).toBe(true);
    expect(querMexerNaReuniao("não vou conseguir participar hoje")).toBe(true);
    expect(querMexerNaReuniao("preciso cancelar")).toBe(true);
  });
  it("ignora conversa comum", () => {
    expect(querMexerNaReuniao("Quais documentos vocês precisam?")).toBe(false);
  });
});

describe("querMexerNaReuniaoNoRoteiro (questionário antes da reunião)", () => {
  it("resposta do questionário não é pedido de remarcação", () => {
    for (const t of [
      "Quero trocar dívidas caras",
      "Tem parcelas em atraso",
      "Comprei há 3 anos atrás",
      "Quero cancelar o cheque especial",
      "Quero mudar de banco",
    ]) {
      expect(querMexerNaReuniaoNoRoteiro(t)).toBe(false);
    }
  });

  it("pedido sobre a reunião continua sendo detectado", () => {
    for (const t of [
      "Pode remarcar?",
      "Preciso cancelar a reunião",
      "Podemos passar pra sexta?",
      "Consegue outro horário?",
      "Não vou poder participar",
      "Vou atrasar um pouco para a reunião",
    ]) {
      expect(querMexerNaReuniaoNoRoteiro(t)).toBe(true);
    }
  });
});

describe("querConferirContato (página É a Credios mesmo?)", () => {
  it("reconhece quem veio conferir e não confunde com pedido de crédito", () => {
    for (const t of [
      "Olá! Recebi um contato em nome da Credios e quero confirmar se é de vocês.",
      "isso é golpe?",
      "é a credios mesmo?",
    ]) {
      expect(querConferirContato(t)).toBe(true);
    }
    for (const t of ["Quero uma simulação", "Tenho uma dívida em nome da empresa", "Oi, sou cliente da Credios"]) {
      expect(querConferirContato(t)).toBe(false);
    }
  });
});

describe("recusaLigacao", () => {
  it.each(["Eu não pedi ligação de ninguém", "não quero falar por telefone", "Diz pra ele não ligar hoje", "sem ligação por favor"])(
    "recusa: %s",
    (t) => expect(recusaLigacao(t)).toBe(true),
  );
  it.each(["Pode me ligar", "Dá pra usar dois imóveis?", "Não sei. Me liga amanhã"])("não recusa: %s", (t) =>
    expect(recusaLigacao(t)).toBe(false),
  );
});

describe("prefereTelefone", () => {
  it.each(["Terça 17:30 então, por telefone mesmo", "Ele me liga?", "pode ligar amanhã às 8"])("sim: %s", (t) =>
    expect(prefereTelefone(t)).toBe(true),
  );
  it.each(["terça 17:30", "vou entrar pelo celular", "não quero por telefone", "por vídeo está bom"])("não: %s", (t) =>
    expect(prefereTelefone(t)).toBe(false),
  );
});
