import { describe, expect, it } from "vitest";

import { decidirEntrada, EQUIPE_ASSUMIU, humanoVenceu, type FatosDaEntrada } from "@/lib/whatsapp/parceiros/entrada";
import { escolheuParceria, intencaoDeParceria, pediuParaRetomar } from "@/lib/whatsapp/parceiros/intencao";

describe("intenção de parceria", () => {
  it.each([
    "Quero ser parceiro",
    "Olá, gostaria de ser parceiro da Credios",
    "oi, como faço para virar parceira?",
    "Quero me tornar um parceiro de vocês",
    "Sou parceiro da Credios e esqueci a senha",
    "já sou parceira, como indico um cliente?",
    "Vocês têm programa de parceiros?",
    "Quero fazer o cadastro de parceiro",
    "não consigo entrar no portal de parceiros",
    "Tenho interesse na parceria",
    "Vi o vídeo e quero saber mais sobre a parceria",
    "Queria propor uma parceria com vocês",
    "Sou corretor e quero indicar clientes",
    "Tenho uma imobiliária, vocês pagam comissão por indicação?",
    "Quero ser parceiro nos dois produtos",
    "Oi! Quero continuar o meu cadastro de parceiro.",
    "Oi, Heloísa! Quero ser parceiro da Credios.",
  ])("reconhece: %s", (t) => expect(intencaoDeParceria(t)).toBe(true));

  it.each([
    "meu parceiro também assina?",
    "minha parceira também assina o contrato",
    "sou casado, meu parceiro tem renda",
    "Moro com meu parceiro, precisa do documento dele?",
    "sou parceira dele há 10 anos",
    "vocês têm parceria com o banco Inter?",
    "tem parceria com bancos?",
    "quero saber da parceria com o Itaú",
    "a construtora tem parceria com a Caixa",
    "quero indicar o apartamento como garantia",
    "posso indicar outro imóvel?",
    "um amigo indicou vocês",
    "fui indicado por um parceiro",
    "sou parceiro numa construtora e preciso de crédito",
    "sou sócio e parceiro de uma empresa",
    "não quero ser parceiro, quero crédito",
    "quero uma parceria para financiar a minha obra",
    "Quero simular um crédito com garantia de imóvel",
    "quanto de comissão vocês cobram?",
    "blz parceiro",
    "valeu parceiro!",
    "oi",
    "",
  ])("não confunde: %s", (t) => expect(intencaoDeParceria(t)).toBe(false));

  it("na pergunta de assunto, só quem diz parceria vira parceiro", () => {
    for (const t of ["ser parceiro", "Sobre a parceria", "os dois", "quero indicar clientes"]) {
      expect(escolheuParceria(t), t).toBe(true);
    }
    for (const t of ["do meu crédito", "crédito", "não é parceria, é o meu crédito", "sim", "oi?", ""]) {
      expect(escolheuParceria(t), t).toBe(false);
    }
  });

  it("depois do pare, só pedido claro reabre", () => {
    for (const t of ["Quero continuar o cadastro", "podemos retomar?", "pode voltar a me mandar mensagem", "quero ser parceiro"]) {
      expect(pediuParaRetomar(t), t).toBe(true);
    }
    for (const t of ["oi", "por que vocês me mandaram isso?", "não quero continuar", "obrigado"]) {
      expect(pediuParaRetomar(t), t).toBe(false);
    }
  });
});

const AGORA = new Date("2027-01-12T15:00:00Z");
const ha = (dias: number) => new Date(AGORA.getTime() - dias * 24 * 60 * 60 * 1000);
const fatos = (f: Partial<FatosDaEntrada>): FatosDaEntrada => ({
  texto: "oi",
  conversa: null,
  leadAtivo: null,
  temCadastro: false,
  bloqueado: false,
  agora: AGORA,
  ...f,
});
type Conversa = NonNullable<FatosDaEntrada["conversa"]>;
const conversa = (c: Partial<Conversa> = {}): Conversa => ({
  etapa: "coleta",
  situacao: "ativa",
  controle: { apresentou: true },
  humanoDesde: null,
  humanoMotivo: null,
  ultimaAtividadeEm: ha(1),
  ...c,
});
const cliente = { tipo: "nao_e_parceiro" };

describe("quem entra na conversa de parceiros", () => {
  it("número desconhecido só entra com pedido explícito", () => {
    expect(decidirEntrada(fatos({}))).toEqual(cliente);
    expect(decidirEntrada(fatos({ texto: "quero um crédito" }))).toEqual(cliente);
    expect(decidirEntrada(fatos({ texto: "quero ser parceiro" }))).toEqual({ tipo: "responder" });
  });

  it("quem está em parceiros entra com qualquer mensagem, se não for cliente em andamento", () => {
    expect(decidirEntrada(fatos({ temCadastro: true }))).toEqual({ tipo: "responder" });
    // Há parceiros que também têm pedido de crédito aberto: seguem como cliente.
    expect(decidirEntrada(fatos({ temCadastro: true, leadAtivo: { criadoEm: ha(3) } }))).toEqual(cliente);
  });

  it("cliente em andamento que fala em parceria recebe a pergunta uma vez só", () => {
    const leadAtivo = { criadoEm: ha(3) };
    const t = "quero ser parceiro";
    expect(decidirEntrada(fatos({ leadAtivo, texto: t }))).toEqual({ tipo: "responder", etapa: "identificacao" });

    const perguntada = conversa({ etapa: "identificacao", controle: { perguntouAssunto: true } });
    expect(decidirEntrada(fatos({ leadAtivo, conversa: perguntada, texto: "é do meu crédito" }))).toEqual({
      ...cliente,
      escolheuCredito: true,
    });
    expect(decidirEntrada(fatos({ leadAtivo, conversa: perguntada, texto: "ser parceiro" }))).toEqual({
      tipo: "responder",
      etapa: "apresentacao",
      escolheuParceria: true,
    });

    const escolheuCredito = conversa({ etapa: "identificacao", controle: { perguntouAssunto: true, assunto: "credito" } });
    expect(decidirEntrada(fatos({ leadAtivo, conversa: escolheuCredito, texto: "e a minha proposta?" }))).toEqual(cliente);
    // Pediu de novo, com todas as letras: entra sem repetir a pergunta.
    expect(decidirEntrada(fatos({ leadAtivo, conversa: escolheuCredito, texto: t }))).toEqual({
      tipo: "responder",
      etapa: "apresentacao",
      escolheuParceria: true,
    });
  });

  it("escolheu parceria e continua; simulou depois disso, volta a ser cliente", () => {
    const c = conversa({ controle: { apresentou: true, assunto: "parceiro" } });
    expect(decidirEntrada(fatos({ conversa: c, leadAtivo: { criadoEm: ha(20) } }))).toEqual({ tipo: "responder" });
    expect(decidirEntrada(fatos({ conversa: c, leadAtivo: { criadoEm: ha(0.5) } }))).toEqual(cliente);
    const antiga = conversa({ controle: c.controle, ultimaAtividadeEm: ha(10) });
    expect(decidirEntrada(fatos({ conversa: antiga, leadAtivo: { criadoEm: ha(20) } }))).toEqual(cliente);
  });

  it("conversa de parceiro antiga não segura quem fez uma simulação", () => {
    expect(decidirEntrada(fatos({ conversa: conversa(), leadAtivo: { criadoEm: ha(0.1) }, texto: "oi, simulei" }))).toEqual(cliente);
  });

  it("com a equipe, guarda sem responder; vencido o prazo, volta", () => {
    const com = (dias: number, motivo: string) => conversa({ situacao: "humano", humanoDesde: ha(dias), humanoMotivo: motivo });
    expect(decidirEntrada(fatos({ conversa: com(1, "x") }))).toEqual({ tipo: "guardar" });
    expect(decidirEntrada(fatos({ conversa: com(3.1, "x") }))).toEqual({ tipo: "responder", reabrir: true });
    expect(decidirEntrada(fatos({ conversa: com(3.1, EQUIPE_ASSUMIU) }))).toEqual({ tipo: "guardar" });
    expect(decidirEntrada(fatos({ conversa: com(7.1, EQUIPE_ASSUMIU) }))).toEqual({ tipo: "responder", reabrir: true });
    // O "pare" vale mesmo com a equipe na conversa.
    expect(decidirEntrada(fatos({ conversa: com(1, EQUIPE_ASSUMIU), texto: "pare" }))).toEqual({ tipo: "responder" });
    expect(humanoVenceu({ desde: null, motivo: null, agora: AGORA })).toBe(true);
  });

  it("depois do pare, silêncio; só o pedido claro da própria pessoa reabre", () => {
    const parou = conversa({ situacao: "parou", controle: { apresentou: true, parouAqui: true } });
    const f = (texto: string) => decidirEntrada(fatos({ conversa: parou, bloqueado: true, texto }));
    expect(f("oi, tem alguém aí?")).toEqual({ tipo: "guardar", avisarVolta: true });
    expect(f("ok")).toEqual({ tipo: "guardar" });
    expect(f("quero continuar o cadastro")).toEqual({ tipo: "responder", reabrir: true, desbloquear: true });
  });

  it("bloqueio que veio do atendimento de cliente não se desfaz por aqui", () => {
    expect(decidirEntrada(fatos({ bloqueado: true, texto: "quero ser parceiro" }))).toEqual(cliente);
  });

  it("encerrada há pouco: agradecimento não reabre, mensagem de verdade sim", () => {
    const c = conversa({ situacao: "concluida" });
    expect(decidirEntrada(fatos({ conversa: c, texto: "obrigado" }))).toEqual({ tipo: "guardar" });
    expect(decidirEntrada(fatos({ conversa: c, texto: "mudei de ideia" }))).toEqual({ tipo: "responder", reabrir: true });
  });
});
