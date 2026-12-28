import { describe, expect, it } from "vitest";

// O parceiro é convidado a chamar a Heloísa (tela final do cadastro e e-mails).
// Ela só escreve primeiro depois de um dia útil sem mensagem dele.

import { ehFalaPronta, FALAS_PARA_HELOISA, linkHeloisa } from "@/lib/portal-parceiro/heloisa";
import { disseQueSeCadastrou, intencaoDeParceria } from "@/lib/whatsapp/parceiros/intencao";
import { deuTempoDeChamar, primeiroContato } from "@/lib/whatsapp/parceiros/lembretes";
import { BOTAO_NOVO_LINK, MODELOS_PARCEIROS, type ChaveModelo } from "@/lib/whatsapp/parceiros/modelos-meta";
import type { SituacaoParceiro } from "@/lib/whatsapp/parceiros/tipos";

import { confereTextos, Mundo } from "./heloisa-parceiros-mundo";

const [CADASTRO, EMAIL, DUVIDA, INTERESSE] = FALAS_PARA_HELOISA as [string, string, string, string];
const parceiro = (p: Partial<SituacaoParceiro> = {}): SituacaoParceiro => ({
  id: "p1", candidato: false, bloqueio: null, temSenha: false, contratoAssinado: false, percentualProprio: false,
  emailMascarado: "ma***@exemplo.com.br", fone: "4799990000", ...p,
});

describe("o link com a mensagem já escrita", () => {
  it("abre o número da Heloísa", () => {
    const url = new URL(linkHeloisa("cadastro"));
    expect(url.origin + url.pathname).toBe("https://wa.me/554720171026");
    expect(url.searchParams.get("text")).toBe(CADASTRO);
  });

  it.each(FALAS_PARA_HELOISA)("cai na conversa de parceiros: %s", (t) => {
    expect(intencaoDeParceria(t)).toBe("claro");
    expect(ehFalaPronta(` ${t}\n`)).toBe(true);
  });

  it("só o texto inteiro dispensa a IA", () => {
    expect(ehFalaPronta(`${CADASTRO} Quanto eu ganho?`)).toBe(false);
  });
});

describe("disse que já se cadastrou", () => {
  it.each([
    CADASTRO, EMAIL, "já fiz o cadastro", "acabei de fazer o cadastro no site", "me cadastrei ontem", "preenchi o cadastro",
    "terminei meu cadastro", "enviei o meu cadastro agora",
  ])("sim: %s", (t) => expect(disseQueSeCadastrou(t)).toBe(true));

  it.each([
    DUVIDA, INTERESSE, "quero fazer o cadastro", "ainda não fiz o cadastro", "não consegui fazer o cadastro", "como faço o cadastro?",
    "não me cadastrei ainda", "fiz o cadastro de um cliente",
  ])("não: %s", (t) => expect(disseQueSeCadastrou(t)).toBe(false));
});

describe("a conversa de quem chama pelo botão", () => {
  it("cadastro feito: diz o que falta, sem a IA, e o botão do modelo reenvia o link", async () => {
    const m = new Mundo();
    m.cadastro = parceiro();
    const [r, ...resto] = await m.diz(CADASTRO);
    expect(resto).toEqual([]);
    expect(r).toContain("Sou a Heloísa");
    expect(r).toContain("Falta criar a senha");
    expect(r).toContain("qualquer dúvida sobre a parceria");
    await m.diz(BOTAO_NOVO_LINK);
    expect(m.acessos).toBe(1);
    expect(m.chamadasIa).toBe(0);
    confereTextos(m);
  });

  it("parceiro ativo com dúvida: já pode perguntar", async () => {
    const m = new Mundo();
    m.cadastro = parceiro({ temSenha: true, contratoAssinado: true });
    expect((await m.diz(DUVIDA))[0]).toContain("Como posso ajudar?");
  });

  it("quem ainda não se cadastrou começa do começo", async () => {
    const m = new Mundo();
    expect((await m.diz(INTERESSE))[0]).toContain("Com qual dos dois você quer trabalhar");
  });

  it("número que não é o do cadastro: explica o próximo passo e não recomeça o roteiro", async () => {
    const m = new Mundo();
    const [r, ...resto] = await m.diz(CADASTRO);
    expect(resto).toEqual([]);
    expect(r).toContain("O próximo passo chega no e-mail");
    expect(r).not.toContain("Com qual");
    // Dúvida respondida, sem empurrar outro cadastro.
    const [d, ...mais] = await m.diz("preciso pagar alguma coisa?", { assuntos: ["custo_para_participar"] });
    expect(mais).toEqual([]);
    expect(d).toContain("Não há custo para participar");
    expect(d).not.toContain("Com qual");
    expect((await m.diz("não chegou o e-mail", { pedidos: ["novo_acesso"] }))[0]).toContain("/recuperar-senha");
    // Prefere fazer por aqui: o roteiro começa.
    expect((await m.diz("prefiro fazer por aqui então", { canal: "aqui" })).join()).toContain("crédito para condomínio");
    confereTextos(m);
  });

  it("cadastro em conferência com a equipe ouve o mesmo texto", async () => {
    const m = new Mundo();
    m.cadastro = parceiro({ candidato: true });
    expect((await m.diz("acabei de fazer o cadastro no portal", { canal: "link" }))[0]).toContain("O próximo passo chega no e-mail");
  });
});

describe("um dia útil para o parceiro chamar", () => {
  const brt = (d: string) => new Date(`${d}:00-03:00`);
  it.each([
    ["segunda à tarde: terça, na mesma hora", "2027-01-11T15:00", "2027-01-12T14:59", "2027-01-12T15:00"],
    ["sexta à noite: a segunda inteira", "2027-01-15T20:00", "2027-01-18T17:59", "2027-01-18T18:00"],
    ["sábado: a segunda inteira", "2027-01-16T10:00", "2027-01-18T17:00", "2027-01-19T08:00"],
    ["antes da véspera de Ano-Novo: recesso e feriado não contam", "2026-12-30T12:00", "2027-01-04T11:59", "2027-01-04T12:00"],
  ])("%s", (_, cadastro, cedo, hora) => {
    expect(deuTempoDeChamar(brt(cadastro), brt(cedo))).toBe(false);
    expect(deuTempoDeChamar(brt(cadastro), brt(hora))).toBe(true);
  });
});

describe("o que ela diz quando chama primeiro", () => {
  const todos = () => true;
  const so = (...m: ChaveModelo[]) => (x: ChaveModelo) => m.includes(x);

  it("conforme o que falta", () => {
    expect(primeiroContato(parceiro(), todos)).toEqual({ modelo: "cadastroRecebido" });
    expect(primeiroContato(parceiro({ temSenha: true }), todos)).toEqual({ modelo: "assinarContrato" });
    expect(primeiroContato(parceiro({ temSenha: true, contratoAssinado: true }), todos)).toEqual({ modelo: "boasVindas" });
  });

  it("modelo ainda não aprovado: e-mail para quem não tem senha, silêncio para os outros", () => {
    expect(primeiroContato(parceiro(), so())).toEqual({ modelo: null, falta: "senha" });
    expect(primeiroContato(parceiro({ temSenha: true }), so())).toBeNull();
  });

  it("cadastro com a equipe, suspenso ou encerrado: ela não chama", () => {
    expect(primeiroContato(parceiro({ candidato: true }), todos)).toBeNull();
    expect(primeiroContato(parceiro({ bloqueio: "suspenso" }), todos)).toBeNull();
  });

  it("o botão do modelo cabe no limite do Meta", () => {
    expect(MODELOS_PARCEIROS.cadastroRecebido.botoes[0].texto).toBe(BOTAO_NOVO_LINK);
    expect(BOTAO_NOVO_LINK.length).toBeLessThanOrEqual(25);
  });
});
