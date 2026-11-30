import { describe, expect, it } from "vitest";

import { formatarDinheiroCampo, lerDinheiroCampo } from "@/components/ui/money-input";

describe("campo de dinheiro", () => {
  it("formata centavos com separador de milhar", () => {
    expect(formatarDinheiroCampo(125000000, 2)).toBe("1.250.000,00");
    expect(formatarDinheiroCampo(5, 2)).toBe("0,05");
  });
  it("reais inteiros quando não há decimais", () => {
    expect(formatarDinheiroCampo(50000000, 0)).toBe("500.000");
  });
  it("digitação estilo app de banco: dígitos viram centavos", () => {
    expect(lerDinheiroCampo("1.250,00", 2)).toBe(125000);
    expect(lerDinheiroCampo("125000", 2)).toBe(125000);
    expect(lerDinheiroCampo("R$ 3", 2)).toBe(3);
  });
  it("sem decimais, digitar 500000 é R$ 500.000 (50.000.000 centavos)", () => {
    expect(lerDinheiroCampo("500.000", 0)).toBe(50000000);
  });
  it("vazio vira nulo", () => {
    expect(lerDinheiroCampo("", 2)).toBeNull();
    expect(lerDinheiroCampo("abc", 0)).toBeNull();
  });
});
