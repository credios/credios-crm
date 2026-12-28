import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { idDaResposta, perguntaSeEhRobo, respostaNaoSaiu, semResposta } from "@/lib/whatsapp/assistente/regras";
import {
  audioACobrar,
  audiosDisponiveis,
  blocoAudios,
  cabeProximosPassos,
  MAX_AUDIOS,
  partesComAudio,
  prefereTexto,
  problemaComAudio,
  rodadasDoCliente,
  type SituacaoAudio,
} from "@/lib/whatsapp/audios/regras";
import { arquivoDoAudio, AUDIO_IDS, AUDIOS, conteudoDoAudio, vozDoDono, type VersaoAudio } from "@/lib/whatsapp/audios/roteiros";
import { pontosJaDitos } from "@/lib/whatsapp/base-credios";
import { normalizarTurno } from "@/lib/whatsapp/heloisa";

const TARDE = new Date("2026-12-28T17:00:00Z"); // 14h em Brasília
const base: SituacaoAudio = {
  momento: "conhecendo",
  enviados: [],
  rodadas: 1,
  doCliente: "",
  tudoDele: "",
  nossas: [],
  acabouDeOuvir: false,
  agora: TARDE,
};
const s = (o: Partial<SituacaoAudio>): SituacaoAudio => ({ ...base, tudoDele: o.doCliente ?? "", ...o });
const VERSOES: VersaoAudio[] = ["consultor", "heloisa"];

describe("os arquivos", () => {
  it.each(AUDIO_IDS.flatMap((id) => VERSOES.map((v) => [id, v] as const)))("%s (%s)", (id, v) => {
    const p = path.join(process.cwd(), "assets/audios", arquivoDoAudio(id, v));
    expect(existsSync(p)).toBe(true);
    // Acima de 512 KB o WhatsApp não mostra como mensagem de voz.
    expect(statSync(p).size).toBeLessThan(512 * 1024);
    const cabeca = readFileSync(p).subarray(0, 64).toString("latin1");
    expect(cabeca.startsWith("OggS")).toBe(true);
    expect(cabeca).toContain("OpusHead");
    // Mono: o 10º byte depois de "OpusHead" é o número de canais.
    expect(readFileSync(p)[cabeca.indexOf("OpusHead") + 9]).toBe(1);
  });

  it("a voz é a do Gabriel: em outro número ela não sai", () => {
    expect(vozDoDono("Gabriel Marinho Meirelles")).toBe(true);
    expect(vozDoDono("Rodrigo")).toBe(false);
    expect(vozDoDono("Gabriela")).toBe(false);
  });

  it("o que os áudios contam vale como já dito na conversa", () => {
    for (const v of VERSOES) {
      const como = pontosJaDitos([conteudoDoAudio("como_funciona", v)]);
      expect(["parceiros", "sem_compromisso", "caminho"].every((p) => como.has(p as never))).toBe(true);
      const porque = pontosJaDitos([conteudoDoAudio("por_que_credios", v)]);
      expect(["sem_custo", "sem_compromisso", "custos"].every((p) => porque.has(p as never))).toBe(true);
    }
  });
});

describe("quando cada áudio cabe", () => {
  it("como funciona: a partir da segunda mensagem dele, ou se ele perguntar", () => {
    expect(audiosDisponiveis(s({ doCliente: "Boa tarde" }))).toEqual([]);
    expect(audiosDisponiveis(s({ doCliente: "Boa tarde, como funciona?" }))).toEqual(["como_funciona"]);
    expect(audiosDisponiveis(s({ rodadas: 2, doCliente: "É para quitar dívidas" }))).toEqual(["como_funciona"]);
  });

  it("quem paga a Credios: custo, outro banco, dúvida em seguir", () => {
    for (const t of ["Quanto vocês cobram?", "Estou vendo com o Bradesco também", "Vou pensar", "Vocês ganham comissão?"]) {
      expect(audiosDisponiveis(s({ doCliente: t })), t).toContain("por_que_credios");
    }
  });

  it("juros: só quem reclamou; quem pergunta a taxa recebe a resposta em texto", () => {
    expect(audiosDisponiveis(s({ doCliente: "Achei os juros muito altos" }))).toContain("juros");
    expect(audiosDisponiveis(s({ doCliente: "Nossa, muito caro. Vou pagar o dobro" }))).toContain("juros");
    expect(audiosDisponiveis(s({ doCliente: "Qual a taxa de juros?" }))).not.toContain("juros");
    expect(audiosDisponiveis(s({ doCliente: "Minha casa vale 900 mil", rodadas: 2 }))).not.toContain("juros");
  });

  it("documentos: receio ou trabalho; quem pergunta quais são recebe a lista", () => {
    expect(audiosDisponiveis(s({ doCliente: "Por que precisa do extrato?" }))).toContain("documentos");
    expect(audiosDisponiveis(s({ doCliente: "Tenho receio de mandar meus documentos" }))).toContain("documentos");
    expect(audiosDisponiveis(s({ doCliente: "Quais documentos eu mando?" }))).not.toContain("documentos");
    expect(audiosDisponiveis(s({ doCliente: "Segue a matrícula" }))).not.toContain("documentos");
  });

  it("confiança: medo de golpe", () => {
    for (const t of ["Isso é golpe?", "Como sei que é confiável?", "Vocês são sérios?", "A empresa existe mesmo?"]) {
      expect(audiosDisponiveis(s({ doCliente: t })), t).toContain("confianca");
    }
  });

  it("chegou tudo: só o sistema manda", () => {
    expect(audiosDisponiveis(s({ doCliente: "Mandei tudo", momento: "analise" }))).toEqual([]);
    expect(cabeProximosPassos(s({}))).toBe(true);
    expect(cabeProximosPassos(s({ enviados: ["proximos_passos"] }))).toBe(false);
  });

  it("nunca repete, nunca dois seguidos, no máximo três", () => {
    expect(audiosDisponiveis(s({ rodadas: 2, enviados: ["como_funciona"] }))).toEqual([]);
    expect(audiosDisponiveis(s({ rodadas: 2, acabouDeOuvir: true }))).toEqual([]);
    expect(MAX_AUDIOS).toBe(3);
    expect(
      audiosDisponiveis(s({ doCliente: "Isso é golpe?", enviados: ["como_funciona", "juros", "documentos"] })),
    ).toEqual([]);
  });

  it("nada de madrugada", () => {
    for (const [iso, cabe] of [
      ["2026-12-29T03:30:00Z", false], // 0h30
      ["2026-12-29T09:59:00Z", false], // 6h59
      ["2026-12-29T10:00:00Z", true], // 7h
      ["2026-12-29T00:59:00Z", true], // 21h59
      ["2026-12-29T01:00:00Z", false], // 22h
    ] as const) {
      expect(audiosDisponiveis(s({ rodadas: 2, agora: new Date(iso) })).length > 0, iso).toBe(cabe);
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
    expect(audiosDisponiveis(s({ rodadas: 3, doCliente: "Ok", tudoDele: "Não posso ouvir áudio\nOk" }))).toEqual([]);
  });

  it("a orientação do consultor manda", () => {
    expect(audiosDisponiveis(s({ rodadas: 2, orientacao: "Peça os documentos. Sem áudio." }))).toEqual([]);
    expect(audiosDisponiveis(s({ rodadas: 2, orientacao: "não mande áudios para ele" }))).toEqual([]);
  });

  it("mensagens seguidas dele contam uma vez", () => {
    expect(rodadasDoCliente([true, true, false, true, false, false, true])).toBe(3);
    expect(rodadasDoCliente([false, true])).toBe(1);
  });
});

describe("o áudio que vai em toda conversa que se desenvolve", () => {
  const cobrar = (o: Partial<SituacaoAudio>, na = 3) => {
    const x = s(o);
    return audioACobrar(x, audiosDisponiveis(x), na);
  };
  it("passada a hora, o código cobra", () => {
    expect(cobrar({ rodadas: 2 })).toBeNull();
    expect(cobrar({ rodadas: 3, doCliente: "Sou autônomo" })).toBe("como_funciona");
  });
  it("espera se ele reclama do preço ou desconfia, e não volta ao que ele já sabe", () => {
    expect(cobrar({ rodadas: 3, doCliente: "Achei muito caro" })).toBeNull();
    expect(cobrar({ rodadas: 3, doCliente: "Isso é golpe?" })).toBeNull();
    expect(cobrar({ rodadas: 4, enviados: ["como_funciona"] })).toBeNull();
    expect(cobrar({ rodadas: 3, nossas: [AUDIOS.como_funciona.texto.consultor] })).toBeNull();
    expect(cobrar({ rodadas: 5, momento: "documentos" })).toBeNull();
  });
});

describe("o que vai escrito junto", () => {
  const texto = "Entendi, quitar o cartão ajuda bastante. De quanto seria a parcela boa para você?";

  it("a pergunta sai depois do áudio", () => {
    const p = partesComAudio(texto, "como_funciona", { versao: "consultor" });
    expect(p.antes).toBe("Entendi, quitar o cartão ajuda bastante.");
    expect(p.depois).toBe("De quanto seria a parcela boa para você?");
  });

  it("com o link dos documentos, o texto vai inteiro antes", () => {
    const p = partesComAudio(`${texto}\n\nhttps://crm.credios.com.br/portal/x`, "como_funciona", { versao: "consultor", comLink: true });
    expect(p.antes).toContain("/portal/x");
    expect(p.depois).toBe("");
  });

  it("áudio que já pergunta não leva outra pergunta", () => {
    expect(partesComAudio(texto, "juros", { versao: "consultor" }).depois).toBe("");
  });

  it("o endereço prometido no áudio vai por escrito, uma vez", () => {
    expect(partesComAudio("", "confianca", { versao: "consultor" }).depois).toContain("https://credios.com.br/e-a-credios");
    expect(partesComAudio("Está em credios.com.br/e-a-credios.", "confianca", { versao: "consultor" }).depois).toBe("");
  });

  it("a Heloísa apresenta a voz do Gabriel; no número dele, não", () => {
    expect(partesComAudio(texto, "como_funciona", { versao: "heloisa" }).antes).toContain("áudio curto do Gabriel");
    expect(partesComAudio(texto, "como_funciona", { versao: "consultor" }).antes).not.toMatch(/áudio/);
  });

  it("não anuncia nem repete o áudio", () => {
    expect(problemaComAudio("Vou te mandar um áudio.", "como_funciona", "consultor")).toMatch(/Não fale do áudio/);
    expect(
      problemaComAudio("A gente trabalha com mais de 30 instituições. Qual é o seu prazo?", "como_funciona", "consultor"),
    ).toMatch(/já conta isso/);
    expect(problemaComAudio(texto, "como_funciona", "consultor")).toBeNull();
    expect(problemaComAudio("", "como_funciona", "consultor")).toBeNull();
  });

  it("a IA só vê os que cabem agora", () => {
    const b = blocoAudios(["juros"], "consultor");
    expect(b).toContain("- juros (40 segundos)");
    expect(b).not.toContain("como_funciona");
    expect(blocoAudios([], "heloisa")).toContain("nenhum");
  });
});

describe("na conversa", () => {
  const m = (id: string, entrada: boolean, clientId: string | null = null, naoSaiu = false) => ({ id, entrada, clientId, naoSaiu });

  it("cada parte da resposta tem o seu id e todas respondem à mesma mensagem", () => {
    const ids = [idDaResposta("a"), idDaResposta("a", "audio"), idDaResposta("a", "depois")];
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(semResposta([m("a", true), m("1", false, id)])).toEqual([]);
    // Ele escreveu enquanto o áudio "gravava": a mensagem nova continua esperando.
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

  it("a Heloísa comum não recebe áudio; a do atendimento por IA pode responder só com ele", () => {
    expect(normalizarTurno('{"resposta":"Oi"}').audio).toBeNull();
    expect(normalizarTurno('{"resposta":"Oi","audio":"nao"}').audio).toBeNull();
    const t = normalizarTurno('{"resposta":"","audio":"juros"}');
    expect(t.audio).toBe("juros");
    expect(t.silenciar).toBe(false);
  });
});
