import { describe, expect, it } from "vitest";

import { msgDocumentosDoConsultor, statusEssenciais } from "@/lib/documentos/essenciais";
import { PROMPT_ASSISTENTE, SCHEMA_ASSISTENTE } from "@/lib/whatsapp/assistente/prompt";
import {
  abrindoConversa,
  idDaResposta,
  limparEscrita,
  MOTIVOS_DA_IA,
  percentuais,
  perguntaSeEhRobo,
  problemaNoTexto,
  aceitouOLink,
  querMandarDocumentos,
  semResposta,
  valoresEmReais,
} from "@/lib/whatsapp/assistente/regras";
import { somarDiasUteis } from "@/lib/horario-comercial";
import {
  faltaAntesDosDocumentos,
  pontosJaDitos,
  pontosPorDizer,
  POR_QUE_A_CREDIOS,
  prazoEmDatas,
  REGRAS_DE_CONVERSA,
} from "@/lib/whatsapp/base-credios";
import { buildLeadContext } from "@/lib/whatsapp/heloisa";
import { PROMPT_HELOISA } from "@/lib/whatsapp/prompt-heloisa";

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
    "Não se preocupe, seu crédito está aprovado",
    "Vou enviar o seu pedido aos bancos hoje",
    "Te mando a proposta amanhã",
    "Confiro isso e volto aqui",
    "Sim, sou eu, o Gabriel",
    "Sou eu sim!",
  ])("barra: %s", (t) => expect(problemaNoTexto(t, LIVRE)).not.toBeNull());

  it.each([
    "Vou te mandar o link dos documentos",
    "O valor é liberado depois do registro no cartório",
    "Depois que o pedido for aprovado, vem a vistoria",
    "Quando a proposta já estiver aprovada, você escolhe",
    "Parte do crédito quita a Caixa, e o imóvel passa a ser a garantia do novo contrato",
    "O caso passa pelos bancos parceiros, e quem aprova é a instituição",
    "Com a documentação completa, a equipe envia o pedido aos bancos",
    "A certidão da matrícula 12.345 sai no cartório onde o imóvel está registrado",
    "Pode me mandar os extratos dos últimos 3 meses por aqui?",
  ])("deixa passar: %s", (t) => expect(problemaNoTexto(t, { ...LIVRE, reais: [...LIVRE.reais, 12_345] })).toBeNull());
});

describe("links confiáveis podem sair (owner, 28/12/2026)", () => {
  it.each([
    "Falta a autorização assinada pelo gov.br.",
    "Pode assinar pelo gov.br, ou à mão, igual ao seu documento",
    "Dá para assinar em https://assinador.iti.br, com a conta gov.br.",
    "A matrícula sai pela internet em https://ridigital.org.br.",
    "O comprovante está em https://meu.inss.gov.br.",
  ])("deixa passar: %s", (t) => expect(problemaNoTexto(t, LIVRE)).toBeNull());

  it.each([
    "Assine em https://assinador-iti.com.br",
    "Entre em gov.br.golpe.com",
    "Entre em https://gov.br@golpe.com",
    "Baixe em bit.ly/3xYz",
    "O seu link é https://crm.credios.com.br/portal/inventado",
  ])("barra: %s", (t) => expect(problemaNoTexto(t, LIVRE)).toContain("não está entre os confiáveis"));

  it("e-mail continua fora", () => expect(problemaNoTexto("Escreva para x@gov.br", LIVRE)).toContain("e-mail"));

  it("o link que nós já mandamos pode ser repetido; o que o cliente mandou, não", () => {
    const portal = "https://crm.credios.com.br/portal/aB3-xyz";
    expect(problemaNoTexto(`É este aqui: ${portal}`, { ...LIVRE, nossos: [`Mande por aqui: ${portal}`] })).toBeNull();
    expect(problemaNoTexto(`É este aqui: ${portal.replace("xyz", "xyw")}`, { ...LIVRE, nossos: [portal] })).not.toBeNull();
    expect(problemaNoTexto("Vi o anúncio em casa-do-cliente.com.br", LIVRE)).not.toBeNull();
  });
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
  it("tem as regras de conversa e os fatos da Credios e explica cada motivo de parada", () => {
    expect(PROMPT_ASSISTENTE).toContain(REGRAS_DE_CONVERSA);
    expect(PROMPT_ASSISTENTE).toContain(POR_QUE_A_CREDIOS);
    expect(PROMPT_ASSISTENTE).toContain("alienação fiduciária");
    expect(PROMPT_ASSISTENTE).not.toMatch(/undefined|\$\{/);
    for (const m of MOTIVOS_DA_IA) expect(PROMPT_ASSISTENTE).toMatch(new RegExp(`^- .*\\b${m}\\b`, "m"));
    expect(SCHEMA_ASSISTENTE.properties.parar.enum).toEqual(["nao", ...MOTIVOS_DA_IA]);
  });
});

describe("o jeito de conversar (owner, 29/12/2026)", () => {
  const lead = { nome: "Ana Souza" } as Parameters<typeof buildLeadContext>[0];

  it("vale para os dois: o assistente do número e a Heloísa", () => {
    expect(REGRAS_DE_CONVERSA).toMatch(/NUNCA pergunte de nota fiscal, clientes fixos.*rede social/);
    expect(REGRAS_DE_CONVERSA).toMatch(/Nenhum aviso que ele não pediu/);
    expect(REGRAS_DE_CONVERSA).toMatch(/Não narre a conversa/);
    expect(PROMPT_ASSISTENTE).toContain(REGRAS_DE_CONVERSA);
    expect(PROMPT_HELOISA).toContain(REGRAS_DE_CONVERSA);
    expect(PROMPT_HELOISA).toContain(POR_QUE_A_CREDIOS);
    expect(PROMPT_HELOISA).not.toMatch(/undefined|\$\{/);
  });

  it("um roteiro só: contas e o que contar vão para todo cliente (owner, 29/12/2026)", () => {
    for (const piloto of [true, false]) {
      const c = buildLeadContext(lead, { piloto, porDizer: ["quem paga a Credios"], parcelas: "240 meses: de R$ 1 a R$ 2" });
      expect(c).toContain("# O que ele ainda não ouviu sobre a Credios\n- quem paga a Credios");
      expect(c).toContain("# Contas prontas\n240 meses");
      expect(c).not.toContain("Áudio nesta resposta");
    }
  });
});

describe("a conversa antes dos documentos (owner, 28/12/2026)", () => {
  const PARCEIROS = "A gente trabalha com mais de 30 instituições, entre bancos, fundos e fintechs.";
  const CUSTO = "Quem remunera a gente é a instituição que fecha a operação.";
  const LIVRE_DE = "Você não assina contrato com a Credios e pode continuar vendo com o Bradesco.";

  it("reconhece o que ele já ouviu, e nada mais", () => {
    expect([...pontosJaDitos([PARCEIROS])]).toEqual(["parceiros"]);
    expect([...pontosJaDitos([CUSTO])]).toEqual(["sem_custo"]);
    expect([...pontosJaDitos([LIVRE_DE])]).toEqual(["sem_compromisso"]);
    expect([...pontosJaDitos(["Depois vem a vistoria do imóvel."])]).toEqual(["caminho"]);
    for (const t of [
      "Recebemos o seu pedido. É gratuito e sem compromisso.",
      "Em 240 meses a parcela vai de R$ 3.136 a R$ 4.298.",
      "O contrato é assinado em cartório.",
      "Este é o link para enviar os documentos",
    ]) {
      expect(pontosJaDitos([t]).size, t).toBe(0);
    }
  });

  it("sem parceiros, custo e compromisso ainda é cedo; o caminho pode vir depois", () => {
    expect(faltaAntesDosDocumentos([])).toHaveLength(3);
    expect(faltaAntesDosDocumentos([PARCEIROS, CUSTO])).toHaveLength(1);
    expect(faltaAntesDosDocumentos([PARCEIROS, CUSTO, LIVRE_DE])).toEqual([]);
    // Correção, custos de terceiros e caminho continuam na lista, sem segurar o link.
    const falta = pontosPorDizer(pontosJaDitos([PARCEIROS, CUSTO, LIVRE_DE]));
    expect(falta).toHaveLength(3);
    expect(falta.join(" ")).not.toMatch(/garantia|retomad/);
  });

  it.each([
    "Pode mandar o link",
    "O que vocês precisam de mim?",
    "o que preciso mandar",
    "Quero seguir",
    "vamos seguir então",
    "Tenho os documentos aqui",
    "bora!",
  ])("ele quer seguir: %s", (t) => expect(querMandarDocumentos(t)).toBe(true));

  it.each(["É para investir em um negócio", "Primeiro quero ver propostas", "sim", "Quanto fica a parcela?", "Vou pensar", "quero continuar morando na casa"])(
    "ainda não pediu: %s",
    (t) => expect(querMandarDocumentos(t)).toBe(false),
  );

  it.each([
    PARCEIROS,
    `Nada. ${CUSTO} ${LIVRE_DE}`,
    "Se vierem 30 simulações e você não gostar de nenhuma, não deve nada à Credios.",
    "Com a documentação completa, a aprovação sai em cerca de 7 dias corridos, em média. Depois vêm a vistoria e a conferência, e o contrato já pode ser assinado.",
    "Com os documentos, a gente leva o seu pedido às instituições e as propostas deixam de ser estimativa.",
  ])("a trava de texto deixa passar: %s", (t) => expect(problemaNoTexto(t, LIVRE)).toBeNull());
});

it("aceitar a oferta do link vale como pedido", () => {
  expect(aceitouOLink("Quer que eu te mande o link dos documentos?", "Pode ser")).toBe(true);
  expect(aceitouOLink("Quer que eu te mande o link dos documentos?", "Antes me diz a taxa")).toBe(false);
  expect(aceitouOLink("A casa está no seu nome?", "Sim")).toBe(false);
});

describe("dúvidas de quem desconfia", () => {
  const semNumeros = { reais: [150_000_000], percentuais: [60] };
  it("pode dar o CNPJ, o endereço e o site de conferência, e nenhuma página inventada", () => {
    const texto =
      "A empresa é a Credios Serviços Ltda, CNPJ 55.986.282/0001-30, na Rua Ingo Hering, 20, sala 803, em Blumenau. São mais de R$ 150 milhões em crédito liberado. Confira em credios.com.br/e-a-credios.";
    expect(problemaNoTexto(texto, semNumeros)).toBeNull();
    expect(problemaNoTexto("Veja em credios.com.br/pagina-inventada", semNumeros)).toMatch(/confiáveis/);
  });
  it("reconhece os pontos como as pessoas escrevem", () => {
    expect(pontosJaDitos(["Você não paga nada à Credios nem assina contrato com a gente."]).has("sem_compromisso")).toBe(true);
    expect(pontosJaDitos(["A avaliação do imóvel e o cartório ficam à parte."]).has("custos")).toBe(true);
  });
  it("o prazo em datas pula fim de semana, feriado e recesso", () => {
    // 28/12/2026 (segunda): 31/12 é recesso e 1º/1 é feriado.
    const hoje = new Date("2026-12-28T15:00:00Z");
    expect(somarDiasUteis(hoje, 2).toISOString().slice(0, 10)).toBe("2026-12-30");
    expect(somarDiasUteis(hoje, 3).toISOString().slice(0, 10)).toBe("2027-01-04");
    expect(prazoEmDatas(hoje)).toMatch(/20 a 40 dias úteis vão de \d{2}\/01 a \d{2}\/0[23]/);
  });
});

describe("taxa que o cliente trouxe de outro lugar", () => {
  const nums = { reais: [], percentuais: [1.09, 1.59], percentuaisDeFora: [1.49] };
  it("pode ser citada como sendo de lá", () => {
    expect(problemaNoTexto("O 1,49% que o Bradesco te passou tem alguma correção junto?", nums)).toBeNull();
  });
  it("não vira taxa nossa", () => {
    expect(problemaNoTexto("A nossa taxa fica em 1,49% ao mês.", nums)).not.toBeNull();
    expect(problemaNoTexto("Consigo 1,49% ao mês. O Bradesco é mais caro.", nums)).not.toBeNull();
  });
  it("taxa que ninguém disse não passa", () => {
    expect(problemaNoTexto("Lá no Bradesco fica em 1,99%.", nums)).not.toBeNull();
  });
});

describe("mais de 30 instituições", () => {
  it("conta também quando a frase inverte a ordem", () => {
    expect([...pontosJaDitos(["levo às instituições que combinam com ele, entre mais de 30."])]).toContain("parceiros");
  });
});

describe("abrir a conversa com o assistente ligado", () => {
  const ligado = new Date("2026-12-29T12:00:00Z");
  const m = (min: number, entrada: boolean, doAssistente = false) => ({
    em: new Date(ligado.getTime() + min * 60_000),
    entrada,
    doAssistente,
  });
  it("a primeira mensagem do dono pelo celular não tira o assistente", () => {
    expect(abrindoConversa([m(1, false)], ligado)).toBe(true);
    expect(abrindoConversa([m(-60, false), m(1, false)], ligado)).toBe(true);
  });
  it("depois de o cliente ou o assistente falar, o dono assumiu", () => {
    expect(abrindoConversa([m(-1, true), m(1, false)], ligado)).toBe(false);
    expect(abrindoConversa([m(1, false), m(2, true), m(3, false)], ligado)).toBe(false);
    expect(abrindoConversa([m(-1, false, true), m(1, false)], ligado)).toBe(false);
    expect(abrindoConversa([m(1, false, true), m(2, false)], ligado)).toBe(false);
  });
});
