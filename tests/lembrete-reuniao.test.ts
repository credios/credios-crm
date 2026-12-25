import { describe, expect, it } from "vitest";

import { quemFala } from "@/lib/leads/numero-consultor";
import {
  codigoDaSala,
  horaFalada,
  marcadaEmCimaDaHora,
  mensagemAoConsultor,
  textoLembrete,
  variaveisLembrete,
} from "@/lib/sdr/lembrete-texto";

const inicio = new Date("2026-12-28T15:00:00-03:00");
const rodrigo = quemFala({ nome: "Rodrigo Audi", email: "rodrigo@credios.com.br" });

describe("lembrete de 1 hora", () => {
  it("texto igual ao do modelo aprovado no Meta", () => {
    expect(textoLembrete(variaveisLembrete({ leadNome: "Marina Souza", inicio, quem: rodrigo }))).toBe(
      "Oi, Marina! Passando para lembrar da nossa reunião de hoje, às 15h, com o Rodrigo, da Credios.\n\n" +
        "Se quiser tirar alguma dúvida antes, é só chamar o Rodrigo no WhatsApp: a conversa já começa por lá e a reunião rende mais.\n\n" +
        "Precisa mudar o horário? É só responder esta mensagem.",
    );
  });

  it("hora falada", () => {
    expect(horaFalada(inicio)).toBe("15h");
    expect(horaFalada(new Date("2026-12-28T09:30:00-03:00"))).toBe("9h30");
  });

  it("código da sala", () => {
    expect(codigoDaSala("https://meet.google.com/abc-defg-hij")).toBe("abc-defg-hij");
    expect(codigoDaSala(null)).toBeNull();
    expect(codigoDaSala("https://zoom.us/j/1")).toBeNull();
  });

  it("marcada em cima da hora não recebe lembrete", () => {
    const antes = (min: number) => new Date(inicio.getTime() - min * 60_000);
    expect(marcadaEmCimaDaHora(antes(45), inicio)).toBe(true);
    expect(marcadaEmCimaDaHora(antes(120), inicio)).toBe(false);
  });

  it("mensagem que o cliente encontra pronta para o consultor", () => {
    const antes = new Date("2026-12-28T14:05:00-03:00");
    expect(mensagemAoConsultor({ leadNome: "Marina Souza", quem: rodrigo, inicio, agora: antes })).toBe(
      "Oi, Rodrigo! Aqui é Marina. Temos reunião às 15h e eu queria adiantar uma dúvida:",
    );
    const depois = new Date("2026-12-28T16:00:00-03:00");
    expect(mensagemAoConsultor({ leadNome: "Marina Souza", quem: rodrigo, inicio, agora: depois })).toBe(
      "Oi, Rodrigo! Aqui é Marina.",
    );
  });
});
