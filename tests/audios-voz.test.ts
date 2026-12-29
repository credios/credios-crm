import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { idDaResposta, perguntaSeEhRobo, respostaNaoSaiu, semResposta } from "@/lib/whatsapp/assistente/regras";
import {
  audioParaIA,
  blocoAudio,
  decidirAudio,
  partesComAudio,
  prefereTexto,
  rodadasDoCliente,
  semAnuncioDoAudio,
  type SituacaoAudio,
} from "@/lib/whatsapp/audios/regras";
import { ARQUIVO_DO_AUDIO, AUDIO, CONTEUDO_DO_AUDIO, ehAudioId, vozDoDono } from "@/lib/whatsapp/audios/roteiros";
import { pontosJaDitos } from "@/lib/whatsapp/base-credios";
import { normalizarTurno } from "@/lib/whatsapp/heloisa";

const TARDE = new Date("2026-12-28T17:00:00Z"); // 14h em Brasília
const base: SituacaoAudio = {
  momento: "conhecendo",
  jaMandou: false,
  rodadas: 3,
  aPartirDe: 3,
  doCliente: "",
  tudoDele: "",
  nossas: [],
  agora: TARDE,
};
const decidir = (o: Partial<SituacaoAudio>) => decidirAudio({ ...base, tudoDele: o.doCliente ?? "", ...o });

describe("o arquivo", () => {
  const pasta = path.join(process.cwd(), "assets/audios");
  it("é um só (owner, 29/12/2026)", () => {
    expect(readdirSync(pasta).filter((f) => f.endsWith(".ogg"))).toEqual([ARQUIVO_DO_AUDIO]);
    expect(ehAudioId("como_funciona")).toBe(true);
    expect(ehAudioId("juros")).toBe(false);
  });
  it("sai como mensagem de voz no WhatsApp", () => {
    const p = path.join(pasta, ARQUIVO_DO_AUDIO);
    expect(existsSync(p)).toBe(true);
    // Acima de 512 KB o WhatsApp não mostra como mensagem de voz.
    expect(statSync(p).size).toBeLessThan(512 * 1024);
    const cabeca = readFileSync(p).subarray(0, 64).toString("latin1");
    expect(cabeca.startsWith("OggS")).toBe(true);
    // Mono: o 10º byte depois de "OpusHead" é o número de canais.
    expect(readFileSync(p)[cabeca.indexOf("OpusHead") + 9]).toBe(1);
  });
  it("a voz é a do Gabriel: em outro número ela não sai", () => {
    expect(vozDoDono("Gabriel Marinho Meirelles")).toBe(true);
    expect(vozDoDono("Rodrigo")).toBe(false);
    expect(vozDoDono("Gabriela")).toBe(false);
  });
  it("o que o áudio conta vale como já dito na conversa", () => {
    const ditos = pontosJaDitos([CONTEUDO_DO_AUDIO]);
    expect((["parceiros", "sem_compromisso", "caminho"] as const).every((p) => ditos.has(p))).toBe(true);
    expect(audioParaIA(CONTEUDO_DO_AUDIO)).toBe(`[Áudio enviado: "${AUDIO.texto}"]`);
  });
});

describe("quando o áudio cabe", () => {
  it("com a conversa engatada, ou se ele perguntar como funciona", () => {
    expect(decidir({ rodadas: 1, doCliente: "Boa tarde" })).toBe("nao");
    expect(decidir({ rodadas: 1, doCliente: "Boa tarde, como funciona?" })).toBe("vai");
    expect(decidir({ doCliente: "É para reformar a casa" })).toBe("vai");
  });
  it("ele perguntou outra coisa: quem escreve decide", () => {
    expect(decidir({ doCliente: "e quanto tempo leva" })).toBe("pode");
    expect(decidir({ doCliente: "Aceita apartamento?" })).toBe("pode");
  });
  it("quer saber quem é a Credios: sai na hora, mesmo que pergunte dos juros junto", () => {
    expect(decidir({ rodadas: 1, doCliente: "é banco isso? vcs q emprestam? e qto cobra de juros" })).toBe("vai");
    expect(decidir({ doCliente: "como funciona se o apto ainda tá financiado?" })).not.toBe("vai");
  });
  it("no meio de uma conta, não: a resposta é o número", () => {
    for (const t of ["em 120 qto fica com 80 mil?", "e a parcela sobe com a inflação?", "se eu quitar em 5 anos?"]) {
      expect(decidir({ doCliente: t }), t).toBe("nao");
    }
  });
  it("na passagem para os documentos ele conta como funciona daqui para a frente", () => {
    expect(decidir({ passagem: true, doCliente: "o que eu preciso mandar?" })).toBe("vai");
    // Já ouviu, está desconfiado ou prefere ler: texto.
    expect(decidir({ passagem: true, jaMandou: true })).toBe("nao");
    expect(decidir({ passagem: true, doCliente: "isso é golpe?" })).toBe("nao");
    // "Vai pelo CNPJ" é do pedido dele; "qual o CNPJ de vocês?" é desconfiança.
    for (const t of ["o que eu mando pra começar hj? é pelo cnpj mesmo", "vou de cpf, se no cnpj pode ter multa. o q precisa mandar"]) {
      expect(decidir({ passagem: true, doCliente: t }), t).toBe("vai");
    }
    for (const t of ["que papel q precisa? to na estrada", "qual o CNPJ de vocês?", "me passa o cnpj", "vcs tem cnpj?", "e o CNPJ da Credios?"]) {
      expect(decidir({ passagem: true, doCliente: t }), t).toBe("nao");
    }
    expect(decidir({ passagem: true, doCliente: "prefiro texto" })).toBe("nao");
    for (const t of ["anoite vejo com ela e mando\nto dirigindo agora", "amanhã mando tudo", "mando os documentos semana que vem"]) {
      expect(decidir({ passagem: true, doCliente: t }), t).toBe("nao");
    }
  });
  it("preço, desconfiança, proposta na mão, documentos e despedida pedem texto", () => {
    for (const t of [
      "Achei muito caro",
      "Isso é golpe?",
      "O Bradesco me passou 1,2%",
      "Pode mandar o link",
      "Vou pensar",
      "Agora estou sem tempo",
    ]) {
      expect(decidir({ doCliente: t }), t).toBe("nao");
    }
  });
  it("uma vez por cliente, e só enquanto ele conhece a Credios", () => {
    const doCliente = "É para reformar a casa";
    expect(decidir({ doCliente, jaMandou: true })).toBe("nao");
    expect(decidir({ doCliente, momento: "documentos" })).toBe("nao");
    expect(decidir({ doCliente, nossas: [AUDIO.texto] })).toBe("nao");
  });
  it("não fala em vistoria com quem já leu que o apartamento é avaliado a distância", () => {
    for (const n of [
      "Ninguém precisa ir aí: apartamento é avaliado a distância, comparando com imóveis da região.",
      "A avaliação é feita a distância.",
      "Não vai ninguém aí, pode ficar tranquila.",
    ]) {
      expect(decidir({ passagem: true, nossas: [n] })).toBe("nao");
    }
    expect(decidir({ passagem: true, nossas: ["Um avaliador vai até a casa e faz o laudo."] })).toBe("vai");
  });
  it("nada de madrugada", () => {
    for (const [iso, cabe] of [
      ["2026-12-29T03:30:00Z", false], // 0h30
      ["2026-12-29T09:59:00Z", false], // 6h59
      ["2026-12-29T10:00:00Z", true], // 7h
      ["2026-12-29T00:59:00Z", true], // 21h59
      ["2026-12-29T01:00:00Z", false], // 22h
    ] as const) {
      expect(decidir({ doCliente: "É para reformar", agora: new Date(iso) }) !== "nao", iso).toBe(cabe);
    }
  });
  it("quem não pode ouvir recebe só texto, daí em diante", () => {
    for (const t of [
      "Não consigo ouvir agora",
      "não posso escutar áudio",
      "Prefiro por escrito",
      "manda por texto por favor",
      "Sou surdo",
      "não gosto de áudio",
    ]) {
      expect(prefereTexto(t), t).toBe(true);
    }
    for (const t of ["Ouvi o áudio, obrigado", "Não ouvi falar da Credios", "Pode mandar", "Vou mandar um áudio"]) {
      expect(prefereTexto(t), t).toBe(false);
    }
    expect(decidir({ doCliente: "Ok", tudoDele: "Não posso ouvir áudio\nOk" })).toBe("nao");
  });
  it("a orientação do consultor manda", () => {
    expect(decidir({ doCliente: "É para reformar", orientacao: "Peça os documentos. Sem áudio." })).toBe("nao");
    expect(decidir({ doCliente: "É para reformar", orientacao: "não mande áudios para ele" })).toBe("nao");
  });
  it("mensagens seguidas dele contam uma vez", () => {
    expect(rodadasDoCliente([true, true, false, true, false, false, true])).toBe(3);
    expect(rodadasDoCliente([false, true])).toBe(1);
  });
});

describe("o que vai escrito junto", () => {
  const texto = "Quitar o cartão ajuda bastante. Quanto você paga hoje por mês?";

  it("a pergunta sai depois do áudio", () => {
    expect(partesComAudio(texto, { apresentar: false })).toEqual({
      antes: "Quitar o cartão ajuda bastante.",
      depois: "Quanto você paga hoje por mês?",
    });
  });
  it("com o link dos documentos, o texto vai inteiro antes", () => {
    const p = partesComAudio(`${texto}\n\nhttps://crm.credios.com.br/portal/x`, { apresentar: false, comLink: true });
    expect(p.antes).toContain("/portal/x");
    expect(p.depois).toBe("");
  });
  it("a pergunta que fecha a lista fica por último, e o áudio é apresentado à parte", () => {
    const lista = "https://crm.credios.com.br/portal/x\n\nA lista é esta:\n• Seu RG\n\nPode mandar aos poucos.";
    const p = partesComAudio(`${lista}\n\nO imóvel tem alguma pendência?`, { apresentar: true, comLink: true });
    expect(p.antes).toBe(lista);
    expect(p.anuncio).toContain("áudio curto");
    expect(p.depois).toBe("O imóvel tem alguma pendência?");
  });
  it("a Heloísa apresenta a voz do Gabriel; no número dele, não", () => {
    expect(partesComAudio(texto, { apresentar: true }).antes).toContain("áudio curto do Gabriel");
    expect(partesComAudio(texto, { apresentar: false }).antes).not.toMatch(/áudio/);
  });
  it("quem escreve não anuncia o áudio", () => {
    expect(semAnuncioDoAudio("Faz sentido. Vou te mandar um áudio explicando. Qual o prazo?")).toBe("Faz sentido. Qual o prazo?");
    expect(semAnuncioDoAudio("Vou te mandar um áudio.")).toBe("");
    expect(semAnuncioDoAudio(texto)).toBe(texto);
  });
  it("a IA só fica sabendo do áudio quando ele cabe", () => {
    expect(blocoAudio("nao")).toBe("");
    expect(blocoAudio("vai")).toContain("49 segundos");
    expect(blocoAudio("pode")).toContain("Marque audio = true");
    expect(blocoAudio("pode")).toMatch(/false se ele estiver aflito ou irritado/);
  });
});

describe("na conversa", () => {
  const m = (id: string, entrada: boolean, clientId: string | null = null, naoSaiu = false) => ({ id, entrada, clientId, naoSaiu });

  it("cada parte da resposta tem o seu id e todas respondem à mesma mensagem", () => {
    const ids = [idDaResposta("a"), idDaResposta("a", "link"), idDaResposta("a", "audio"), idDaResposta("a", "depois")];
    expect(new Set(ids).size).toBe(4);
    for (const id of ids) expect(semResposta([m("a", true), m("1", false, id)])).toEqual([]);
    // Ele escreveu enquanto o resto saía: a mensagem nova continua esperando.
    expect(semResposta([m("a", true), m("b", true), m("1", false, ids[1]!)]).map((x) => x.id)).toEqual(["b"]);
  });
  it("um áudio que não chegou não sai de novo sozinho", () => {
    expect(respostaNaoSaiu([m("a", true), m("1", false, idDaResposta("a", "audio"), true)], "a")).toBe(true);
    expect(respostaNaoSaiu([m("a", true), m("1", false, idDaResposta("a", "audio"))], "a")).toBe(false);
  });
  it("perguntar se o áudio é gravado ou de robô devolve a conversa a ele", () => {
    for (const t of ["Esse áudio é gravado?", "essa voz é de IA?", "É a sua voz mesmo? essa voz é de verdade?"]) {
      expect(perguntaSeEhRobo(t, "Gabriel Meirelles"), t).toBe(true);
    }
    for (const t of ["Ouvi o áudio, gostei", "Pode mandar outro áudio?", "Não consegui abrir o áudio"]) {
      expect(perguntaSeEhRobo(t, "Gabriel Meirelles"), t).toBe(false);
    }
  });
  it("a do atendimento por IA pode responder só com o áudio", () => {
    expect(normalizarTurno('{"resposta":"Oi"}').audio).toBe(false);
    const t = normalizarTurno('{"resposta":"","audio":true}');
    expect(t.audio).toBe(true);
    expect(t.silenciar).toBe(false);
  });
});
