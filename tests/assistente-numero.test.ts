import { describe, expect, it } from "vitest";

import { msgDocumentosDoConsultor, statusEssenciais } from "@/lib/documentos/essenciais";
import { PROMPT_ASSISTENTE, SCHEMA_ASSISTENTE } from "@/lib/whatsapp/assistente/prompt";
import {
  idDaResposta,
  limparEscrita,
  MOTIVOS_DA_IA,
  percentuais,
  perguntaSeEhRobo,
  problemaNoTexto,
  semResposta,
  valoresEmReais,
} from "@/lib/whatsapp/assistente/regras";

const LIVRE = { reais: [250_000, 420_000, 3_136, 4_298], percentuais: [1.09, 1.59, 60, 100] };

describe("perguntaSeEhRobo", () => {
  it.each([
    "Você é um robô?",
    "vc é robo",
    "estou falando com uma máquina?",
    "Isso é uma mensagem automática?",
    "É o Gabriel mesmo?? ou um bot",
    "Tô falando com uma pessoa de verdade?",
    "é IA que responde?",
    "vocês usam chatgpt né",
    "é uma pessoa?",
    "parece um robô falando",
    "Isso aqui é automático?",
    "é gente ou máquina?",
    "Gabriel, é você?",
    "é você, Gabriel?",
    "É você mesmo?",
  ])("para em: %s", (t) => expect(perguntaSeEhRobo(t, "Gabriel Meirelles")).toBe(true));

  it.each([
    "Eu ia perguntar da taxa",
    "e ia ser para capital de giro",
    "Quero comprar uma máquina para a empresa, dá?",
    "A casa é minha",
    "é uma casa em condomínio?",
    "a parcela é por débito automático ou boleto?",
    "é você que cuida do cadastro?",
    "é pessoa física ou jurídica?",
    "Sim, por favor!",
    "o débito é automático?",
    "240 ou 180!",
    "Preciso falar com minha esposa",
    "É o banco mesmo?",
    "é isso mesmo?",
  ])("segue em: %s", (t) => expect(perguntaSeEhRobo(t, "Gabriel Meirelles")).toBe(false));
});

describe("valores no texto", () => {
  it("lê reais escritos de vários jeitos", () => {
    expect(valoresEmReais("R$ 250 mil, 3.136,50 e 1,5 milhão")).toEqual([250_000, 3_136.5, 1_500_000]);
    expect(valoresEmReais("em 240 meses, de 20 a 40 dias, 7 documentos")).toEqual([]);
    expect(valoresEmReais("R$ 900")).toEqual([900]);
    expect(percentuais("1,09% a 1.59 %")).toEqual([1.09, 1.59]);
  });
});

describe("problemaNoTexto", () => {
  it.each([
    "Em 240 meses a parcela fica de R$ 3.136 a R$ 4.298, corrigida pelo IPCA.",
    "A taxa parte de 1,09% ao mês mais IPCA. A sua sai depois da análise.",
    "O serviço é 100% gratuito para você, quem paga a Credios é o banco.",
    "O imóvel fica em garantia e você continua morando nele. A matrícula está no seu nome?",
    "Com a documentação completa, a aprovação sai em cerca de 7 dias corridos.",
    "Certo, a garantia é o seu imóvel.",
    "Dá para quitar antes, com desconto dos juros. Quer ver outro prazo?",
  ])("deixa passar: %s", (t) => expect(problemaNoTexto(t, LIVRE)).toBeNull());

  it.each([
    ["Este é o link: https://credios.com.br/x", "link"],
    ["Em 240 meses fica R$ 2.500.", "2.500"],
    ["Consigo 0,89% ao mês.", "0,89"],
    ["Te ligo amanhã para explicar.", "prometeu"],
    ["Vou conferir com o banco.", "prometeu"],
    ["Assim que eu tiver a resposta, mando aqui.", "prometeu"],
    ["Seu crédito está pré-aprovado.", "aprovado"],
    ["O crédito já foi aprovado.", "aprovado"],
    ["Não sou um robô, sou o Gabriel.", "robô"],
    ["Aqui é o Gabriel mesmo.", "robô"],
  ])("barra: %s", (t, trecho) => expect(problemaNoTexto(t, LIVRE)).toContain(trecho));
});

describe("problemaNoTexto: o que a revisão de 28/12/2026 achou passando", () => {
  it.each([
    "A parcela fica em 2500 reais",
    "libero 700k para você",
    "A taxa é 0,79 por cento ao mês",
    "Me chama em wa.me/5547999990001",
    "Meu número é 47 99999-8888",
    "Meu número é (47) 3322-1100",
    "Escreve para contato@credios.com",
    "O banco aprovou o seu crédito",
    "Seu crédito está liberado",
    "Seu perfil passa na política",
    "Vou enviar o seu pedido aos bancos hoje",
    "Te mando a proposta amanhã",
    "Confiro isso e volto aqui",
    "Sim, sou eu, o Gabriel",
    "Sou eu sim!",
  ])("barra: %s", (t) => expect(problemaNoTexto(t, LIVRE)).not.toBeNull());

  it.each([
    "Vou te mandar o link dos documentos",
    "O valor é liberado depois do registro no cartório",
    "O caso passa pelos bancos parceiros, e quem aprova é a instituição",
    "Com a documentação completa, a equipe envia o pedido aos bancos",
    "A certidão da matrícula 29.922 sai no cartório onde o imóvel está registrado",
    "Pode me mandar os extratos dos últimos 3 meses por aqui?",
  ])("deixa passar: %s", (t) => expect(problemaNoTexto(t, { ...LIVRE, reais: [...LIVRE.reais, 29_922] })).toBeNull());
});

describe("semResposta", () => {
  const c = (id: string) => ({ id, entrada: true, clientId: null, naoSaiu: false });
  const nossa = (id: string, clientId: string | null = null, naoSaiu = false) => ({ id, entrada: false, clientId, naoSaiu });
  const ids = (ms: { id: string }[]) => ms.map((m) => m.id);

  it("é o que veio depois da última mensagem que saiu", () => {
    expect(ids(semResposta([c("a"), nossa("1"), c("b"), c("c")]))).toEqual(["b", "c"]);
    expect(semResposta([c("a"), nossa("1")])).toEqual([]);
  });
  it("não perde o que chegou enquanto a resposta saía", () => {
    expect(ids(semResposta([c("a"), c("b"), nossa("1", idDaResposta("a"))]))).toEqual(["b"]);
    expect(semResposta([c("a"), c("b"), nossa("1", idDaResposta("b"))])).toEqual([]);
  });
  it("resposta escrita pelo consultor cobre tudo que veio antes", () => {
    expect(semResposta([c("a"), c("b"), nossa("1", crypto.randomUUID())])).toEqual([]);
  });
  it("mensagem que não chegou ao cliente não conta como resposta", () => {
    expect(ids(semResposta([c("a"), nossa("1", idDaResposta("a"), true)]))).toEqual(["a"]);
  });
});

describe("texto que sai", () => {
  it("troca travessão e negrito, sem mexer em faixa de valores", () => {
    expect(limparEscrita("Certo — a garantia é a **sua** casa.\n\n\nPode mandar?")).toBe(
      "Certo, a garantia é a sua casa.\n\nPode mandar?",
    );
  });

  it("o id do envio é sempre o mesmo para a mesma mensagem e é um uuid", () => {
    const a = idDaResposta("m1");
    expect(a).toBe(idDaResposta("m1"));
    expect(a).not.toBe(idDaResposta("m2"));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("pede os documentos com o link, a lista do caso e os dois jeitos de mandar", () => {
    const itens = statusEssenciais(
      { estadoCivil: "Solteiro(a)", ocupacao: "Empresário", tipoPessoa: "Pessoa Física" } as never,
      [],
    );
    const t = msgDocumentosDoConsultor(itens, "https://x/portal/a");
    expect(t).toMatch(/^Este é o link para enviar os documentos:\nhttps:\/\/x\/portal\/a\n\nPara o seu caso, a lista é esta:\n• /);
    expect(t).toContain("Contrato social da empresa");
    expect(t).toMatch(/Pode mandar tudo junto ou aos poucos, pelo link ou aqui mesmo na conversa\.$/);
    expect(t).not.toMatch(/🙂|—/);
    expect(msgDocumentosDoConsultor(itens, "https://x/portal/a", true)).toBe(
      "Este é o link para enviar os documentos:\nhttps://x/portal/a",
    );
    expect(msgDocumentosDoConsultor(itens, null)).not.toContain("link");
  });
});

describe("prompt", () => {
  it("tem as regras de escrita e os fatos da Heloísa e explica cada motivo de parada", () => {
    expect(PROMPT_ASSISTENTE).toContain("no máximo 2 frases por mensagem");
    expect(PROMPT_ASSISTENTE).toContain("alienação fiduciária");
    expect(PROMPT_ASSISTENTE).not.toMatch(/undefined|\$\{/);
    for (const m of MOTIVOS_DA_IA) expect(PROMPT_ASSISTENTE).toContain(`- ${m}:`);
    expect(SCHEMA_ASSISTENTE.properties.parar.enum).toEqual(["nao", ...MOTIVOS_DA_IA]);
  });
});
