import { describe, expect, it } from "vitest";

import { CATALOGO, porCodigo } from "@/lib/mensagens/catalogo";
import { TEXTOS } from "@/lib/mensagens/catalogo-textos";
import { textoEnviosDoDia } from "@/lib/whatsapp/inbox/regras";
import { reconhecerMensagem, type ModeloConhecido } from "@/lib/whatsapp/inbox/reconhecer";

const modelos = CATALOGO.map((c) => ({
  id: c.id,
  nome: c.nome,
  conteudo: TEXTOS[c.codigo],
  ativa: true,
  produto: c.produto,
}));
const doProduto = (produto: string) => modelos.filter((m) => m.produto === produto);

/** O texto como sai do celular: variáveis e colchetes preenchidos. */
const preenchido = (t: string) =>
  t
    .replaceAll("{{saudacao}}", "Bom dia")
    .replaceAll("{{link_docs}}", "https://crm.credios.com.br/portal/abc")
    .replaceAll("{{link_agenda}}", "https://crm.credios.com.br/agendar/abc")
    .replace(/\{\{[^{}]*\}\}/g, "Marina")
    .replace(/\[[^[\]\n]*\]/g, "300 mil");

describe("mensagem pronta que sai do celular", () => {
  it.each(modelos.map((m) => [m.nome, m] as const))("%s: reconhece a própria", (_, m) => {
    expect(reconhecerMensagem(preenchido(m.conteudo), doProduto(m.produto))).toMatchObject({
      id: m.id,
      como: "igual",
    });
  });

  it("cortada, em duas partes ou com um parágrafo a mais: nunca confunde com outra", () => {
    for (const m of modelos) {
      const cheio = preenchido(m.conteudo);
      const w = cheio.split(" ");
      const meio = Math.floor(w.length / 2);
      const frases = cheio.split(/(?<=[.!?:])\s+/);
      for (const texto of [
        w.slice(0, meio).join(" "),
        w.slice(meio).join(" "),
        frases.slice(1).join(" "),
        frases.slice(0, -1).join(" "),
        `${cheio} Ah, e conversei agora com o nosso time e já deixei o seu pedido encaminhado para amanhã cedo.`,
      ]) {
        const r = reconhecerMensagem(texto, doProduto(m.produto));
        if (r) expect(r.id, `${m.nome}: ${texto}`).toBe(m.id);
      }
    }
  });

  it("mensagem de link sem o link não conta como enviada", () => {
    for (const codigo of ["7", "9"] as const) {
      const texto = preenchido(TEXTOS[codigo]);
      expect(reconhecerMensagem(texto, doProduto("CGI"))?.id).toBe(porCodigo(codigo).id);
      expect(reconhecerMensagem(texto.replace(/https:\S+/, ""), doProduto("CGI"))).toBeNull();
    }
    expect(
      reconhecerMensagem(
        "Marina, pode mandar por aqui mesmo. Você já tem a matrícula do imóvel em mãos?",
        doProduto("CGI"),
      ),
    ).toBeNull();
  });

  it("texto livre do consultor não vira mensagem pronta", () => {
    for (const texto of [
      "Bom dia, Marina! Tudo bem?",
      "ok",
      "Tive retorno do banco e eles pediram a matrícula atualizada, você consegue me mandar ainda hoje?",
      "Aqui é o Rodrigo da Credios. Vi que agendou uma reunião hoje às 15:00 e estou entrando em contato para me apresentar.",
      "",
      null,
    ]) {
      expect(reconhecerMensagem(texto, doProduto("CGI"))).toBeNull();
    }
  });

  it("duas versões do mesmo texto: vale a que está em uso; duas em uso, nenhuma", () => {
    const atual = modelos.find((m) => m.id === porCodigo("4").id)!;
    const antiga: ModeloConhecido = { ...atual, id: "antiga", ativa: false };
    const texto = preenchido(atual.conteudo);
    expect(reconhecerMensagem(texto, [antiga, atual])?.id).toBe(atual.id);
    expect(reconhecerMensagem(texto, [{ ...antiga, ativa: true }, atual])).toBeNull();
  });
});

describe("registro do dia", () => {
  const de = new Date("2027-01-05T11:09:00Z");
  const ate = new Date("2027-01-05T18:30:00Z");
  it("diz qual mensagem pronta saiu, sem repetir", () => {
    expect(textoEnviosDoDia(1, de, de, ["Retomar a conversa"])).toBe(
      "1 mensagem enviada pelo número corporativo, às 08:09. Mensagem pronta: “Retomar a conversa”.",
    );
    expect(textoEnviosDoDia(3, de, ate, ["A", "B", "A"])).toBe(
      "3 mensagens enviadas pelo número corporativo, das 08:09 às 15:30. Mensagens prontas: “A”, “B”.",
    );
    expect(textoEnviosDoDia(1, de, de)).toBe("1 mensagem enviada pelo número corporativo, às 08:09.");
  });
});
