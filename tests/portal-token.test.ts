import { describe, expect, it } from "vitest";

import { tokenDoLink } from "@/lib/portal/token";

describe("tokenDoLink (o segundo link vinha com outro endereço)", () => {
  const token = "KRrD7JJX6xt_0MzErPh7pzfqTgBbctbjs5IQ_9PnNqo";
  it("acha o link em qualquer uma das duas mensagens", () => {
    expect(tokenDoLink(`Este é o seu link para enviar os documentos:\nhttps://crm.credios.com.br/portal/${token}\n\nPara o seu caso`)).toBe(token);
    expect(tokenDoLink(`aqui mesmo na conversa ou pelo seu link:\nhttps://crm.credios.com.br/portal/${token}`)).toBe(token);
  });
  it("sem link, ou de outro portal: nada", () => {
    expect(tokenDoLink("https://crm.credios.com.br/portal-parceiro/entrar")).toBeNull();
    expect(tokenDoLink(null)).toBeNull();
  });
});
