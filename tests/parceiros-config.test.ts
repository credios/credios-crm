import { describe, expect, it } from "vitest";

import { chaveLigadaPara } from "@/lib/whatsapp/chaves";
import { normalizarChaveHeloisa, parceirosConfigSchema } from "@/lib/validators/parceiros-config";

describe("chave da Heloísa para parceiros", () => {
  it("aceita desligada e ligada como estão", () => {
    expect(normalizarChaveHeloisa("off")).toEqual({ ok: true, valor: "off" });
    expect(normalizarChaveHeloisa(" on ")).toEqual({ ok: true, valor: "on" });
  });

  it("normaliza os telefones e tira repetidos", () => {
    const r = normalizarChaveHeloisa("(47) 99999-0001\n+55 47 99999-0001; 4730001234,");
    expect(r).toEqual({ ok: true, valor: "5547999990001,554730001234" });
    // E a chave gravada liga só para eles.
    const valor = r.ok ? r.valor : "";
    expect(chaveLigadaPara(valor, "5547999990001")).toBe(true);
    expect(chaveLigadaPara(valor, "5547988887777")).toBe(false);
  });

  it("recusa lista vazia, telefone sem DDD, dígito a mais, letra e número de fora", () => {
    for (const v of ["", " \n ", "99999-0001", "47 99999-00011", "ligada", "47 99999-0001 ana", "+1 415 555 0100"]) {
      expect(normalizarChaveHeloisa(v).ok, v).toBe(false);
    }
    // Um errado no meio da lista não passa despercebido.
    expect(normalizarChaveHeloisa("47999990001, 999")).toMatchObject({
      ok: false,
      erro: expect.stringContaining('"999"'),
    });
  });
});

describe("validação das configurações", () => {
  it("as opções de sempre seguem iguais", () => {
    expect(parceirosConfigSchema.parse({ distribuirTriagem: true })).toEqual({ distribuirTriagem: true });
    expect(parceirosConfigSchema.safeParse({ distribuirTriagem: "sim" }).success).toBe(false);
  });

  it("cargo em branco vira null; limite aceita null e recusa zero e centavo quebrado", () => {
    expect(parceirosConfigSchema.parse({ relacionamentoCargo: "  " })).toEqual({ relacionamentoCargo: null });
    expect(parceirosConfigSchema.parse({ limiteVolumeCpfCentavos: null })).toEqual({
      limiteVolumeCpfCentavos: null,
    });
    for (const v of [0, -1, 10.5]) {
      expect(parceirosConfigSchema.safeParse({ limiteVolumeCpfCentavos: v }).success).toBe(false);
    }
  });

  it("devolve o erro do telefone em português", () => {
    const r = parceirosConfigSchema.safeParse({ heloisaParceiros: "123" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]).toMatchObject({
      code: "custom",
      message: 'Confira o telefone "123". Use DDD e número.',
    });
  });
});
