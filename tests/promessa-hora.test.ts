import { describe, expect, it } from "vitest";

import { quemFala } from "@/lib/leads/numero-consultor";
import { lerHorarioPedido, prometerNaSala, prometerPara, rotuloPromessa } from "@/lib/promessas/hora";
import { fraseNaSala, frasePromessa, telefoneNaFrase } from "@/lib/promessas/texto";

const br = (s: string) => new Date(`${s}:00-03:00`);
const dita = (quando: string, pedido?: string) => {
  const agora = br(quando);
  const p = prometerPara(agora, lerHorarioPedido(pedido));
  return rotuloPromessa(p.para, agora, p.pedida);
};

describe("prometerPara (tabela aprovada pelo owner em 25/12/2026)", () => {
  it.each([
    ["2026-12-28T07:15", "hoje até as 10h"],
    ["2026-12-28T09:20", "hoje até as 12h"],
    ["2026-12-29T11:50", "hoje até as 15h"],
    ["2026-12-29T12:30", "hoje até as 15h"],
    ["2026-12-30T15:40", "hoje até as 18h"],
    ["2026-12-28T16:30", "hoje até as 18h"],
    ["2026-12-28T17:50", "amanhã até as 10h"],
    // Natal: 24 e 25 sem expediente.
    ["2026-12-23T17:50", "segunda-feira, 28/12, até as 10h"],
    ["2026-12-24T09:00", "segunda-feira, 28/12, até as 10h"],
    ["2026-12-25T14:00", "segunda-feira, 28/12, até as 10h"],
    // Ano-Novo: 31/12 e 01/01.
    ["2026-12-30T21:00", "segunda-feira, 04/01, até as 10h"],
    ["2026-12-31T10:00", "segunda-feira, 04/01, até as 10h"],
    ["2027-01-08T20:00", "segunda-feira, 11/01, até as 10h"],
    ["2027-01-09T10:00", "segunda-feira, 11/01, até as 10h"],
    // Carnaval: 8 e 9 de fevereiro de 2027.
    ["2027-02-05T18:30", "quarta-feira, 10/02, até as 10h"],
  ])("%s → %s", (quando, esperado) => {
    expect(dita(quando)).toBe(esperado);
  });

  it("nunca passa das 18h nem cai em dia sem expediente", () => {
    for (let t = br("2026-12-20T00:00").getTime(); t < br("2027-02-15T00:00").getTime(); t += 37 * 60_000) {
      const { para } = prometerPara(new Date(t));
      expect(para.getTime()).toBeGreaterThan(t);
      const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit" }).format(para));
      expect(h).toBeGreaterThanOrEqual(10);
      expect(h).toBeLessThanOrEqual(18);
    }
  });
});

describe("horário pedido pelo cliente", () => {
  it("vale quando está dentro do atendimento", () => {
    expect(dita("2026-12-29T10:00", "2026-12-30T15:00")).toBe("amanhã às 15h");
    expect(dita("2026-12-29T10:00", "2026-12-29T17:30")).toBe("hoje às 17h30");
  });

  it("sábado vira segunda às 10h, com explicação", () => {
    const agora = br("2027-01-07T10:00");
    const p = prometerPara(agora, lerHorarioPedido("2027-01-09T10:00"));
    expect(p).toMatchObject({ pedida: true, ajustada: true });
    expect(rotuloPromessa(p.para, agora, true)).toBe("segunda-feira, 11/01, às 10h");
    expect(
      frasePromessa({ situacao: "nova", ...p, quem: { nome: "Rodrigo", numero: null, artigo: "o" } }, agora),
    ).toMatch(/segunda a sexta/);
  });

  it("à noite vira 18h do mesmo dia; de madrugada, 8h", () => {
    expect(dita("2026-12-29T10:00", "2026-12-29T20:00")).toBe("hoje às 18h");
    expect(dita("2026-12-29T10:00", "2026-12-30T06:00")).toBe("amanhã às 8h");
  });

  it("pedido no passado, em cima da hora ou longe demais → régua normal", () => {
    for (const p of ["2026-12-28T09:00", "2026-12-29T10:05", "2027-12-29T10:00"]) {
      expect(dita("2026-12-29T10:00", p)).toBe("hoje até as 12h");
    }
  });

  it("depois das férias também vale: não vira \"hoje\"", () => {
    expect(dita("2026-12-29T10:00", "2027-01-20T10:00")).toBe("quarta-feira, 20/01, às 10h");
  });

  it("texto que não é horário é ignorado", () => {
    for (const v of ["", "amanhã", "2026-13-40T10:00", "2026-12-29", null, undefined]) {
      expect(lerHorarioPedido(v)).toBeNull();
    }
  });
});

describe("frase da promessa", () => {
  const agora = br("2026-12-29T12:30");
  const rodrigo = quemFala({ nome: "Rodrigo Souza", email: "rodrigo@credios.com.br" });

  it("nova: quem, quando e por qual número", () => {
    expect(frasePromessa({ situacao: "nova", ...prometerPara(agora), quem: rodrigo }, agora)).toBe(
      "Quem vai falar com você é o Rodrigo, da equipe da Credios, hoje até as 15h, por este número: (47) 93385-2630. Se outro horário for melhor, é só me dizer 🙂",
    );
  });

  it("consultor sem número conhecido: sem número e sem artigo", () => {
    const quem = quemFala({ nome: "Ana Lima", email: "ana@credios.com.br" });
    expect(frasePromessa({ situacao: "nova", ...prometerPara(agora), quem }, agora)).toBe(
      "Quem vai falar com você é Ana, da equipe da Credios, hoje até as 15h. Se outro horário for melhor, é só me dizer 🙂",
    );
  });

  it("atrasada: pede desculpas e não promete outra hora", () => {
    const f = frasePromessa(
      { situacao: "atrasada", para: br("2026-12-29T11:00"), pedida: false, ajustada: false, quem: rodrigo },
      agora,
    );
    expect(f).toMatch(/^Desculpe a demora!/);
    expect(f).not.toMatch(/\d{1,2}h/);
  });

  it("sozinho na sala: 10 minutos", () => {
    expect(prometerNaSala(agora).para.getTime() - agora.getTime()).toBe(600_000);
    expect(fraseNaSala(rodrigo)).toMatch(/10 minutos/);
    expect(fraseNaSala(null)).not.toMatch(/10 minutos/);
  });

  it("telefone legível", () => {
    expect(telefoneNaFrase("5547933894166")).toBe("(47) 93389-4166");
    expect(telefoneNaFrase("554720171026")).toBe("(47) 2017-1026");
  });
});
