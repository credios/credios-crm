import { describe, expect, it } from "vitest";

import {
  conferirLeitura,
  diaFuturo,
  mensagemDaReuniao,
  mensagemSemReuniao,
  passoConfiavel,
} from "@/lib/reunioes/mensagem-texto";

const HOJE = "2026-12-28";
const RESUMO =
  "Quer 300 mil em 180 meses para quitar dívidas, está com restrição no nome. Vai falar com o marido e mandar os documentos até sexta. Eu escrevo na quinta com o andamento.";
const LINK = "https://crm.credios.com.br/portal/abc";

describe("a IA só repassa o que o consultor escreveu", () => {
  it.each([
    "Você conversa com o seu marido sobre a parcela",
    "Vamos seguir com R$ 300 mil em 180 meses",
  ])("aceita: %s", (t) => expect(passoConfiavel(t, RESUMO)).toBe(true));
  it.each([
    ["número inventado", "A parcela fica em R$ 4.200"],
    ["taxa inventada", "A taxa é de 1,09% ao mês"],
    ["promessa inventada", "Seu crédito já está aprovado"],
    ["assunto interno", "Vamos resolver a restrição no seu nome"],
  ])("recusa %s", (_, t) => expect(passoConfiavel(t, RESUMO)).toBe(false));
  it("aprovação dita pelo consultor pode ir", () => {
    expect(passoConfiavel("Assim que for aprovado, eu te aviso", "depois da aprovação eu aviso")).toBe(true);
  });
  it("garantia de imóvel não é promessa", () => {
    expect(passoConfiavel("Você confirma se a casa é a garantia", "ele vai ver qual imóvel usar")).toBe(true);
  });

  it("limpa, corta em cinco e descarta link e data ruim", () => {
    const l = conferirLeitura(
      {
        segue: true,
        retorno: "2026-12-28",
        passos: [
          { texto: "1. Você me manda os documentos https://x.com/y", documentos: true },
          { texto: "Parcela de 9.999 reais", documentos: false },
          ...Array.from({ length: 6 }, () => ({ texto: "Eu te escrevo na quinta", documentos: false })),
        ],
      },
      RESUMO,
      HOJE,
    );
    expect(l.passos).toHaveLength(5);
    expect(l.passos[0]).toEqual({ texto: "Você me manda os documentos", documentos: true });
    expect(l.retorno).toBeNull();
  });
  it("resposta sem pé nem cabeça vira lista vazia", () => {
    expect(conferirLeitura("nada", RESUMO, HOJE)).toEqual({ segue: true, passos: [], retorno: null });
  });
  it("dia de retorno: amanhã em diante, até 60 dias", () => {
    expect(diaFuturo("2026-12-31", HOJE)).toBe("2026-12-31");
    expect(diaFuturo("2026-12-27", HOJE)).toBeNull();
    expect(diaFuturo("2027-06-01", HOJE)).toBeNull();
    expect(diaFuturo("quinta", HOJE)).toBeNull();
  });
});

describe("mensagem depois da reunião", () => {
  const passo = (texto: string, documentos = false) => ({ texto, documentos });
  it("sai no formato que o owner pediu, com o link junto do passo dos documentos", () => {
    const t = mensagemDaReuniao(
      "Marina",
      {
        segue: true,
        retorno: null,
        passos: [
          passo("Você conversa com o seu marido sobre a parcela"),
          passo("Você me manda os documentos por aqui.", true),
          passo("Na quinta eu te escrevo com o andamento"),
        ],
      },
      LINK,
    );
    expect(t).toBe(
      `Marina, foi um prazer conversar com você! Deixo aqui o que combinamos:\n\n1. Você conversa com o seu marido sobre a parcela.\n2. Você me manda os documentos por aqui:\n${LINK}\n3. Na quinta eu te escrevo com o andamento.\n\nQualquer dúvida, é só me chamar.`,
    );
  });
  it("documentos não citados entram no fim; um passo só não vira lista", () => {
    const l = { segue: true, retorno: null, passos: [passo("Eu te escrevo na quinta")] };
    expect(mensagemDaReuniao("Ana", l, LINK)).toContain("2. Os documentos você me manda por este link");
    expect(mensagemDaReuniao("Ana", l, null)).not.toContain("1.");
  });
  it("quem não vai seguir recebe só o agradecimento, sem documentos", () => {
    const t = mensagemDaReuniao("Ana", { segue: false, retorno: null, passos: [] }, LINK);
    expect(t).not.toContain("http");
    expect(t).toContain("vai ser um prazer te ajudar");
  });
});

describe("mensagem quando a reunião não aconteceu", () => {
  const p = { primeiroNome: "Ana", quando: "hoje às 10h", linkAgenda: "https://crm/agendar/x" };
  it("falta do cliente: sem cobrança; falta nossa: desculpas", () => {
    expect(mensagemSemReuniao("no_show", p)).toContain("Te esperei na nossa conversa hoje às 10h");
    expect(mensagemSemReuniao("no_show", p)).not.toMatch(/faltou|não compareceu/i);
    expect(mensagemSemReuniao("consultor_ausente", p)).toContain("Te peço desculpas");
    expect(mensagemSemReuniao("no_show", { ...p, linkAgenda: null })).toContain("Me diga um dia");
  });
  it.each(["no_show", "consultor_ausente"] as const)("%s com outro horário já marcado: confirma, não oferece a agenda", (r) => {
    const t = mensagemSemReuniao(r, { ...p, novaData: "hoje às 15h" });
    expect(t).toContain("Vi que já temos um novo horário: hoje às 15h.");
    expect(t).not.toContain("escolha o melhor horário");
  });
  it("remarcada: diz a data nova e o link da sala", () => {
    const t = mensagemSemReuniao("remarcada", { ...p, novaData: "amanhã às 15h", meetLink: "https://meet.google.com/a" });
    expect(t).toContain("nossa conversa ficou para amanhã às 15h.");
    expect(t).toContain("https://meet.google.com/a");
  });
});
