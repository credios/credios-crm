import { describe, expect, it } from "vitest";

import { formatPhoneNacional } from "@/lib/formatters/phone";

describe("formatPhoneNacional", () => {
  it("celular com DDI 55 (formato gravado)", () => {
    expect(formatPhoneNacional("+5547999990001")).toBe("(47) 99999-0001");
  });
  it("celular sem DDI", () => {
    expect(formatPhoneNacional("47999990001")).toBe("(47) 99999-0001");
  });
  it("fixo", () => {
    expect(formatPhoneNacional("+554733334444")).toBe("(47) 3333-4444");
  });
  it("vazio devolve texto vazio, não traço", () => {
    expect(formatPhoneNacional(null)).toBe("");
    expect(formatPhoneNacional("")).toBe("");
  });
  it("número de outro país mantém o formato internacional", () => {
    expect(formatPhoneNacional("+351912345678")).toBe("+351912345678");
  });
});
