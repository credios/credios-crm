import { describe, expect, it } from "vitest";

import { etiquetaIa } from "@/lib/piloto/regras";

const agora = new Date("2027-01-10T15:00:00Z");
const base = { saiu: false, motivo: null, em: new Date("2026-12-28T15:00:00Z"), status: "novo", ligado: true, agora };

describe("etiqueta IA da lista e do kanban", () => {
  it("com a Heloísa: ativa, com o dia da escolha", () => {
    expect(etiquetaIa(base)).toEqual({ ativo: true, texto: "Escolheu a Heloísa em 28/12. Ela conduz o atendimento." });
  });
  it("passou ao consultor: continua marcado, com o motivo", () => {
    const e = etiquetaIa({ ...base, saiu: true, motivo: "marcou_reuniao" });
    expect(e.ativo).toBe(false);
    expect(e.texto).toBe(
      "Escolheu a Heloísa. O atendimento por IA terminou em 28/12: a reunião com o consultor foi marcada.",
    );
    expect(etiquetaIa({ ...base, saiu: true }).texto).toBe("Escolheu a Heloísa. O atendimento por IA terminou em 28/12.");
  });
  it("encerrado, chave desligada ou escolha com mais de 90 dias: não conduz mais", () => {
    for (const status of ["fechado", "perdido", "desqualificado"]) expect(etiquetaIa({ ...base, status }).ativo).toBe(false);
    expect(etiquetaIa({ ...base, ligado: false }).ativo).toBe(false);
    expect(etiquetaIa({ ...base, agora: new Date("2027-04-10T15:00:00Z") }).ativo).toBe(false);
  });
  it("o dia é o de Brasília", () => {
    expect(etiquetaIa({ ...base, em: new Date("2026-12-29T01:30:00Z") }).texto).toContain("28/12");
  });
});
