import { describe, expect, it } from "vitest";

import {
  aparar,
  ehCortesia,
  ehPedidoDeParada,
  prometeContato,
  quaseIgual,
  semElogioInicial,
  semNomeRepetido,
  semPromessaDeContato,
  umaPergunta,
} from "@/lib/whatsapp/guardas";

describe("ehPedidoDeParada", () => {
  it.each([
    "Pare",
    "PARE!",
    "parar",
    "Pare de me mandar mensagem",
    "por favor, não me mande mais mensagens",
    "Não quero receber mais mensagens",
    "não me chame mais",
    "Bom dia, não me envie mais nada por favor",
    "me tira da lista",
    "remova meu número",
    "Pare com mensagens",
    "não me incomode mais",
    "Não me perturbe",
    "não me envie mensagem",
    "não precisa me mandar mais nada",
  ])("para: %s", (t) => expect(ehPedidoDeParada(t)).toBe(true));

  it.each([
    "Agora não",
    "pare de cobrar juros abusivos que eu fecho com vocês",
    "não quero mais esse valor, quero 300 mil",
    "Não quero parcela acima de 5 mil",
    "para quitar dívidas",
    "Para casa",
    "vou parar para pensar e te falo",
    "não precisa mandar a proposta agora, amanhã eu vejo",
    "Não consegui enviar o documento",
    "Quero cancelar a reunião",
    "o banco parou de responder",
    // Respostas a uma oferta e preferência de canal (revisão de 25/12/2026).
    "não precisa me enviar",
    "não precisa me mandar agora",
    "não me ligue",
    "Por favor não me ligue mais",
    "pode ser por aqui mesmo, não me ligue",
  ])("não para: %s", (t) => expect(ehPedidoDeParada(t)).toBe(false));
});

describe("ehCortesia", () => {
  it.each(["ok", "Ok, obrigado!", "Muito obrigada pela atenção", "👍", "Tá bom, valeu! 🙏", "Entendi. Obrigado, boa noite"])(
    "sim: %s",
    (t) => expect(ehCortesia(t)).toBe(true),
  );
  it.each(["ok, e agora?", "obrigado, mas tenho outro imóvel", "Tenho outro imóvel", "300", "?", "não obrigado, já fechei"])(
    "não: %s",
    (t) => expect(ehCortesia(t)).toBe(false),
  );
});

describe("promessa de contato escrita pela IA", () => {
  it.each([
    "O consultor vai entrar em contato com você em breve.",
    "Já avisei o Rodrigo.",
    "Ele te chama ainda hoje.",
    "Vou passar para o consultor.",
    "O Gabriel vai falar com você por aqui.",
  ])("pega: %s", (t) => expect(prometeContato(t)).toBe(true));
  it.each([
    "Esse ponto o consultor avalia com você.",
    "A taxa final depende da análise.",
    "Você consegue falar agora?",
    "Vamos falar do imóvel?",
    "A matrícula já está registrada em cartório?",
  ])("deixa: %s", (t) => expect(prometeContato(t)).toBe(false));
  it("tira só a frase", () => {
    expect(semPromessaDeContato("A taxa parte de 1,09% a.m. + IPCA. O consultor vai falar com você em breve.")).toBe(
      "A taxa parte de 1,09% a.m. + IPCA.",
    );
  });
});

describe("aparas de estilo", () => {
  it("elogio automático", () => {
    expect(semElogioInicial("Perfeito, Marina! Esse imóvel está no seu nome?")).toBe("Esse imóvel está no seu nome?");
    expect(semElogioInicial("Ótimo! 🙂 qual o valor?")).toBe("Qual o valor?");
    expect(semElogioInicial("Perfeito!")).toBe("Perfeito!");
    expect(semElogioInicial("Legalmente, o dono precisa assinar.")).toBe("Legalmente, o dono precisa assinar.");
  });

  it("nome só quando a mensagem anterior não usou", () => {
    expect(semNomeRepetido("Obrigada, Marina! Vamos lá.", "Marina", "Oi, Marina! Tudo bem?")).toBe("Obrigada! Vamos lá.");
    expect(semNomeRepetido("Marina, qual o saldo?", "Marina", "Certo, Marina.")).toBe("Qual o saldo?");
    expect(semNomeRepetido("Obrigada, Marina!", "Marina", "Qual o saldo?")).toBe("Obrigada, Marina!");
    expect(semNomeRepetido("O imóvel é da Marina?", "Marina", "Oi, Marina")).toBe("O imóvel é da Marina?");
  });

  it("uma pergunta por mensagem", () => {
    expect(umaPergunta("Anotei. O imóvel está no seu nome? Ele tem matrícula em dia? Obrigada.")).toBe(
      "Anotei. O imóvel está no seu nome? Obrigada.",
    );
    expect(umaPergunta("Oi, tudo certo. Tudo bem com você? Você simulou R$ 250.000, certo?")).toContain("certo?");
    expect(umaPergunta("Está no seu nome? Se não, de quem é?")).toBe("Está no seu nome? Se não, de quem é?");
    expect(umaPergunta("Custa R$ 1.200 por mês. Faz sentido?")).toBe("Custa R$ 1.200 por mês. Faz sentido?");
  });

  it("repetição quase igual", () => {
    const m = "Para seguir, preciso saber se o imóvel tem matrícula registrada em cartório, em dia.";
    expect(quaseIgual(m, `${m} Pode me dizer?`)).toBe(true);
    expect(quaseIgual(m, "Qual o saldo devedor aproximado do financiamento do seu apartamento hoje?")).toBe(false);
    expect(quaseIgual("Tudo certo!", "Tudo certo!")).toBe(false);
  });

  it("nunca apaga a mensagem inteira", () => {
    const so = "O consultor vai falar com você em breve.";
    expect(aparar(so, { primeiroNome: "Marina", anterior: null })).toBe(so);
  });
});
