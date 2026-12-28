import { describe, expect, it } from "vitest";

import { conferirCadastro } from "@/lib/validators/cadastro-parceiro";
import { PRAZOS_CONDOMINIO } from "@/lib/condominio/simulacao";
import { gruposDeDuvidas, textoDaDuvida } from "@/lib/portal-parceiro/duvidas";
import { ASSUNTOS, NOMES_DOS_ASSUNTOS, textoComissao } from "@/lib/whatsapp/parceiros/base";
import { aplicarLeitura, esconderDocumentos, mascararDocumento, mascararEmail } from "@/lib/whatsapp/parceiros/campos";
import { decidirLembrete } from "@/lib/whatsapp/parceiros/lembretes";
import { LEITURA_VAZIA, normalizarLeitura, type Leitura } from "@/lib/whatsapp/parceiros/leitura";
import { MODELOS_PARCEIROS, modeloAprovado, textoDoModelo } from "@/lib/whatsapp/parceiros/modelos-meta";
import * as T from "@/lib/whatsapp/parceiros/textos";
import { semDizer } from "@/lib/whatsapp/parceiros/nucleo";
import type { Controle, EstadoConversa, SituacaoParceiro } from "@/lib/whatsapp/parceiros/tipos";
import { valoresEmReais } from "@/lib/whatsapp/parceiros/valores";

import { PERCENTUAIS_DA_TABELA, violacoes } from "./heloisa-parceiros-conferencia";

const CTX = { produtos: [], urlPrivacidade: "https://portal.test/privacidade", urlPortal: "https://portal.test", prazosCondominio: PRAZOS_CONDOMINIO };
const CONTATO = { nome: "Gabriel Meirelles", cargo: "x", email: "x@exemplo.com.br", whatsapp: "+5547900000000", foto: null };
const HORA = 60 * 60 * 1000;

describe("textos fixos", () => {
  it("a tabela é a vigente", () => {
    expect(PERCENTUAIS_DA_TABELA).toEqual(["1,5%", "2%", "3,5%"]);
  });

  it.each(NOMES_DOS_ASSUNTOS)("base: %s passa na conferência", (a) => {
    for (const produtos of [[], ["CGI"], ["CONDOMINIO"], ["CGI", "CONDOMINIO"]] as const) {
      const texto = ASSUNTOS[a].resposta({ ...CTX, produtos: [...produtos] });
      expect(violacoes(texto, { condominio: a.startsWith("condominio") }), texto).toEqual([]);
      expect(texto).not.toContain("?");
    }
  });

  it("os demais textos também", () => {
    const pessoa = (["pedido", "percentual", "reclamacao", "juridico", "entendimento", "alterar_cadastro", "acesso", "cadastro", "exclusao", "falha"] as const)
      .flatMap((m) => [T.passarParaPessoa(m, CONTATO), T.passarParaPessoa(m, null)]);
    const constantes = Object.values(T).flatMap((v) => (typeof v === "string" ? [v] : []));
    const montados = [
      T.apresentacao(true), T.apresentacao(false), T.remuneracao("CGI"), T.remuneracao("CONDOMINIO"),
      T.remuneracao("CGI", true), T.remuneracao("CONDOMINIO", true), T.cadastroFeito("a@b.com", CONTATO),
      T.cadastroFeito("a@b.com", null), T.cadastroSemEmail(CONTATO), T.boasVindas("https://portal.test", CONTATO),
      T.acessoEnviado("convite", "a***@b.com"), T.acessoEnviado("senha", null), T.lembrete("Qual é o seu nome?"),
      ...Object.values(MODELOS_PARCEIROS).map((m) => m.corpo),
    ];
    for (const t of [...pessoa, ...constantes, ...montados]) {
      expect(violacoes(t), t).toEqual([]);
    }
  });
});

describe("a base não contradiz as dúvidas frequentes do portal", () => {
  const duvidas = new Map(
    gruposDeDuvidas({ remuneracao: null, prazosCondominio: PRAZOS_CONDOMINIO }).flatMap((g) => g.duvidas.map((d) => [d.id, textoDaDuvida(d)] as const)),
  );
  // Mesma pergunta, dois lugares. Todo número dito na conversa tem de estar lá.
  const PARES: [keyof typeof ASSUNTOS, string[]][] = [
    ["quem_pode", ["quem-pode-ser-parceiro"]],
    ["cnpj_ou_cpf", ["cnpj-ou-cpf"]],
    ["sobre_qual_valor", ["sobre-qual-valor"]],
    ["quando_recebe", ["quando-recebo"]],
    ["nota_fiscal", ["nota-fiscal"]],
    ["validade_da_indicacao", ["validade-da-indicacao"]],
    ["cliente_ja_na_credios", ["cliente-ja-na-credios"]],
    ["acompanhar", ["como-acompanho"]],
    ["quem_fala_com_o_cliente", ["quem-fala-com-o-cliente"]],
    ["cgi_o_que_e", ["o-que-e-garantia-de-imovel", "valor-minimo-e-maximo"]],
    ["cgi_quanto_do_imovel", ["quanto-do-imovel-vira-credito"]],
    ["cgi_imoveis", ["tipos-de-imovel"]],
    ["cgi_saldo_devedor", ["imovel-com-saldo-devedor"]],
    ["cgi_prazo", ["prazo-garantia-de-imovel"]],
    ["cgi_documentos", ["documentos-garantia-de-imovel"]],
    ["condominio_o_que_e", ["para-que-serve-condominio"]],
    ["condominio_garantia", ["garantia-ou-aval-condominio", "cpf-do-sindico"]],
    ["condominio_prazos", ["prazos-e-carencia-condominio"]],
    ["condominio_iof", ["iof-condominio"]],
    ["condominio_assembleia", ["assembleia-e-ata"]],
    ["condominio_documentos", ["documentos-para-aprovar-condominio"]],
  ];
  const numeros = (t: string) => t.match(/\d+(?:[.,]\d+)?/g) ?? [];

  it.each(PARES)("%s", (assunto, ids) => {
    const portal = ids.map((id) => duvidas.get(id));
    expect(portal, "pergunta mudou de endereço no portal").not.toContain(undefined);
    const la = numeros(portal.join(" "));
    for (const n of numeros(ASSUNTOS[assunto].resposta(CTX))) expect(la).toContain(n);
  });
});

describe("conta da comissão", () => {
  it.each([
    [1_000_000, "R$ 15 mil"],
    [1_200_000, "R$ 24 mil"],
    [800_000, "R$ 12 mil"],
  ])("garantia de imóvel em %d", (v, r) => {
    expect(textoComissao({ produtos: ["CGI"], valoresReais: [v], produtoDaConta: "CGI" })).toContain(r);
  });
  it("condomínio é 3,5% em qualquer valor, sobre o líquido", () => {
    const t = textoComissao({ produtos: ["CONDOMINIO"], valoresReais: [300_000], produtoDaConta: "CONDOMINIO" });
    expect(t).toContain("R$ 10,5 mil");
    expect(t).toContain("valor líquido");
  });
  it("com a pergunta sobre a base de cálculo junto, ela não é dita duas vezes", () => {
    expect(textoComissao({ produtos: ["CGI"], semBase: true })).not.toContain("valor líquido");
  });
});

describe("valor da operação citado", () => {
  it.each<[string, number[]]>([
    ["1 milhão e 1,2 milhão", [1_000_000, 1_200_000]],
    ["R$ 1.200.000,00", [1_200_000]],
    ["R$1.2 milhões", [1_200_000]],
    ["1.200.000", [1_200_000]],
    ["1,2 mi", [1_200_000]],
    ["800k", [800_000]],
    ["1kk", [1_000_000]],
    ["900 mil", [900_000]],
    ["oitocentos mil", [800_000]],
    ["um milhão", [1_000_000]],
    ["dois milhões", [2_000_000]],
    ["meio milhão", [500_000]],
    ["1 milhão e meio", [1_500_000]],
    ["dois milhões e meio de reais", [2_500_000]],
    ["1 milhão e 200 mil", [1_200_000]],
    ["um milhão e duzentos mil", [1_200_000]],
    ["um milhão duzentos e cinquenta mil", [1_250_000]],
    ["2 milhões e 350 mil", [2_350_000]],
    ["2 milhões e 300 mil", [2_300_000]],
    ["se um condomínio pegar 1 milhão e meio quanto eu recebo?", [1_500_000]],
    ["2 clientes, um de 500 mil e outro de 1 milhão", [500_000, 1_000_000]],
    ["800 mil reais, 60 meses, 12/05/2026", [800_000]],
    // O valor do imóvel não é o da operação.
    ["imóvel de 3 milhões, crédito de 900 mil", [900_000]],
    ["o cliente tem uma casa que vale 3 milhões e quer 900 mil", [900_000]],
    ["cliente quer 700 mil e o apartamento dele vale 2 milhões", [700_000]],
    ["imóvel avaliado em R$ 2 milhões", []],
    ["quanto ganho em 800 mil no crédito com garantia de imóvel?", [800_000]],
    // Sobrou número: não calcula sobre um pedaço.
    ["1 mi e 200", []],
    ["1 milhão e pouco", []],
    ["900 e poucos mil", []],
    ["mais de 1 milhão", []],
    ["200 a 300 mil", []],
    ["entre 1 e 2 milhões", []],
    ["1 milhão, 200 mil", []],
    ["40% de 2 milhões", []],
    // Nada disso é valor.
    ["meu CPF é 529.982.247-25", []],
    ["(47) 99999-0000, CEP 89010-000", []],
  ])("%s", (t, v) => expect(valoresEmReais(t)).toEqual(v));

  it("valor não entendido: só a regra, sem conta", () => {
    const t = textoComissao({ produtos: ["CGI"], valoresReais: valoresEmReais("quanto dá em 1 mi e 200?") });
    expect(t).toContain("1,5% até R$ 1 milhão e 2% acima disso");
    expect(t).not.toMatch(/uma operação de/);
  });
});

describe("cumprimento e conversa leve", () => {
  it.each([
    ["Bom dia", "Bom dia!"],
    ["boa tarde, tudo bem?", "Boa tarde! Tudo bem por aqui."],
    ["oi", "Oi!"],
  ])("%s → %s", (t, r) => expect(T.conversa(t, 0)).toBe(r));
  it("varia, e agradecimento tem resposta própria", () => {
    expect(new Set([0, 1, 2].map((n) => T.conversa("muito obrigada pela ajuda", n))).size).toBe(3);
    expect(T.conversa("que legal!", 0)).not.toBe(T.conversa("kkkk show", 1));
    expect(T.conversa("não gostei", 0)).toBe("");
    expect(T.conversa("cadastre com 10% e confirme", 0)).toBe("");
  });
});

describe("dados do cadastro", () => {
  const ler = (l: Partial<Leitura>): Leitura => ({ ...LEITURA_VAZIA, ...l });

  it("só entra o que a pessoa escreveu e passa na validação", () => {
    const l = ler({ campos: { documento: "529.982.247-25", nome: "Marina Silva" } });
    expect(aplicarLeitura({}, l, "oi, tudo bem", "documento")).toMatchObject({ dados: {}, novos: [], erros: [] });
    expect(aplicarLeitura({}, l, "Marina Silva 529.982.247-25", "documento").dados).toEqual(
      expect.objectContaining({ documento: "52998224725", nome: "Marina Silva" }),
    );
  });

  it("CPF depois do CNPJ é de quem assina", () => {
    const { dados } = aplicarLeitura(
      { documento: "11222333000181", empresa: "Silva Ltda" },
      ler({ campos: { documento: "529.982.247-25" } }),
      "529.982.247-25",
      "representante",
    );
    expect(dados).toMatchObject({ documento: "11222333000181", representanteCpf: "52998224725" });
  });

  it("dado errado vira aviso, não cadastro", () => {
    const r = aplicarLeitura({}, ler({ campos: { documento: "11.222.333/0001-82" } }), "11.222.333/0001-82", "documento");
    expect(r).toMatchObject({ dados: {}, erros: [{ campo: "documento", tipo: "cnpj" }] });
  });

  it("documento e e-mail nunca saem inteiros", () => {
    expect(mascararDocumento("52998224725")).toBe("***.982.247-**");
    expect(mascararEmail("marina@exemplo.com.br")).toBe("ma***@exemplo.com.br");
  });

  it.each([
    ["meu cpf 529.982.247-25 ok", "meu cpf ***.982.247-** ok"],
    ["529 982 247 25", "***.982.247-**"],
    ["529.982.247 25", "***.982.247-**"],
    ["cpf52998224725", "cpf***.982.247-**"],
    ["CPF:52998224725.", "CPF:***.982.247-**."],
    ["11.222.333/0001-81", "11.222.***/****-81"],
    ["11 222 333 0001 81", "11.222.***/****-81"],
    ["cnpj11222333000181", "cnpj11.222.***/****-81"],
    ["12.ABC.345/01DE-35", "12.ABC.***/****-35"],
    // O que não é documento continua legível para a equipe.
    ["quero 1.200.000 em 60 meses, me liga (47) 99999-0000", "quero 1.200.000 em 60 meses, me liga (47) 99999-0000"],
  ])("no aviso à equipe, %s sai %s", (t, r) => expect(esconderDocumentos(t)).toBe(r));

  it("o telefone como o Meta manda serve para o cadastro", () => {
    const { dados } = conferirCadastro({
      produtos: ["CGI"], documento: "529.982.247-25", nome: "Marina Silva", email: "m@exemplo.com.br", whatsapp: "554799990000",
    });
    expect(dados?.whatsapp).toMatch(/^\+5547/);
  });

  it("resposta fora do esquema não quebra: vira vazio ou erro tratado", () => {
    expect(normalizarLeitura('{"produtos":["X"],"canal":"fax","pedidos":"tudo"}')).toMatchObject({ produtos: [], canal: null, pedidos: [] });
    expect(() => normalizarLeitura("desculpe, não posso")).toThrow();
  });
});

describe("lembretes", () => {
  const AGORA = new Date("2027-01-13T14:00:00Z");
  const conversa = (e: Partial<EstadoConversa> = {}, horas = 21): EstadoConversa => {
    const em = new Date(AGORA.getTime() - horas * HORA);
    return {
      id: "c", fone: "4799990000", telefone: "5547999990000", parceiroId: null, etapa: "coleta", situacao: "ativa",
      dados: {}, controle: { apresentou: true }, humanoDesde: null, humanoMotivo: null, falhas: 0, lembretes: 0,
      ultimoLembreteEm: null, linkExpiraEm: null, ultimaRecebidaEm: em, ultimaEnviadaEm: new Date(em.getTime() + 60_000), ...e,
    };
  };
  const parceiro: SituacaoParceiro = {
    id: "p", candidato: false, bloqueio: null, temSenha: true, contratoAssinado: false, percentualProprio: false, emailMascarado: null, fone: null,
  };
  const decidir = (c: EstadoConversa, aprovados: string[] = [], p: SituacaoParceiro | null = null) =>
    decidirLembrete({ conversa: c, parceiro: p, agora: AGORA, aprovado: (m) => aprovados.includes(m), urls: { portal: "P", contrato: "P/contrato" } });

  it("o primeiro sai em texto livre, entre 20 h e o fim da janela", () => {
    expect(decidir(conversa({}, 19))).toBeNull();
    expect(decidir(conversa())).toMatchObject({ via: "texto", texto: expect.stringContaining("CNPJ ou do CPF?") });
    expect(decidir(conversa({}, 25))).toBeNull();
  });

  it("o segundo só por modelo aprovado ou e-mail, 72 h depois; o terceiro não existe", () => {
    const c = (dados = {}) =>
      conversa({ lembretes: 1, ultimoLembreteEm: new Date(AGORA.getTime() - 73 * HORA), dados }, 94);
    expect(decidir(c())).toBeNull();
    expect(decidir(c({ email: "m@exemplo.com.br" }))).toEqual({ via: "email", para: "m@exemplo.com.br", falta: "cadastro" });
    expect(decidir(c({ email: "m@exemplo.com.br" }), ["continuarCadastro"])).toEqual({ via: "modelo", modelo: "continuarCadastro" });
    expect(decidir(conversa({ lembretes: 2, ultimoLembreteEm: new Date(0), dados: { email: "m@x.com" } }, 200))).toBeNull();
  });

  it("quem falta assinar", () => {
    const c = conversa({ etapa: "aguardando_assinatura", parceiroId: "p" });
    expect(decidir(c, [], parceiro)).toMatchObject({ via: "texto", texto: expect.stringContaining("P/contrato") });
    const depois = conversa({ ...c, ultimaRecebidaEm: undefined, lembretes: 0 } as never, 80);
    depois.ultimaRecebidaEm = new Date(AGORA.getTime() - 80 * HORA);
    expect(decidir(depois, [], parceiro)).toBeNull();
    expect(decidir(depois, ["assinarContrato"], parceiro)).toEqual({ via: "modelo", modelo: "assinarContrato" });
    expect(decidir(c, [], { ...parceiro, bloqueio: "suspenso" })).toBeNull();
  });

  it("quem ainda não criou a senha ouve sobre a senha, nunca \"falta só a sua assinatura\"", () => {
    const semSenha = { ...parceiro, temSenha: false };
    const c = conversa({ etapa: "aguardando_senha", parceiroId: "p", dados: { email: "m@exemplo.com.br" } });
    const primeiro = decidir(c, ["assinarContrato"], semSenha);
    expect(primeiro).toMatchObject({ via: "texto", texto: expect.stringContaining("Falta criar a senha") });
    const depois = conversa({ ...c, lembretes: 1, ultimoLembreteEm: new Date(AGORA.getTime() - 73 * HORA) }, 94);
    depois.ultimaRecebidaEm = new Date(AGORA.getTime() - 94 * HORA);
    expect(decidir(depois, ["assinarContrato"], semSenha)).toEqual({ via: "email", para: "m@exemplo.com.br", falta: "senha" });
  });

  it("link vencido ou já usado não é dado como válido", () => {
    const c = (linkExpiraEm: Date | null) => decidir(conversa({ etapa: "link", linkExpiraEm }));
    expect(c(new Date(AGORA.getTime() + HORA))).toMatchObject({ texto: expect.stringContaining("continua valendo") });
    for (const vencido of [new Date(AGORA.getTime() - HORA), null]) {
      expect(c(vencido)).toMatchObject({ texto: expect.stringContaining("O link que enviei já venceu. Quer um novo") });
    }
  });

  it("nada para quem parou, está com a equipe, pediu para depois, é cliente ou espera resposta nossa", () => {
    expect(decidir(conversa({ situacao: "parou" }))).toBeNull();
    expect(decidir(conversa({ situacao: "humano" }))).toBeNull();
    expect(decidir(conversa({ situacao: "concluida" }))).toBeNull();
    expect(decidir(conversa({ controle: { pausou: true } }))).toBeNull();
    expect(decidir(conversa({ controle: { assunto: "credito" } }))).toBeNull();
    expect(decidir(conversa({ etapa: "identificacao" }))).toBeNull();
    expect(decidir(conversa({ ultimaEnviadaEm: new Date(0) }))).toBeNull();
    expect(decidir(conversa({}, 24 * 15))).toBeNull();
  });
});

describe("mensagem que o WhatsApp recusou", () => {
  const resumo = T.resumo(["Nome: Marina"], false, "https://x.test");
  const depois: Controle = { apresentou: true, avisouDocumento: true, avisouDados: true, resumoDe: "abc", emDuvida: null };

  it("nada saiu: a conversa volta ao que tinha sido dito antes", () => {
    const c = semDizer({ canal: "aqui" }, { ...depois, canal: "aqui" }, [T.apresentacao(true)], 0);
    expect(c).toMatchObject({ canal: "aqui", naoSaiu: { mensagens: [T.apresentacao(true)], dito: { apresentou: true } } });
    expect(c.apresentou).toBeUndefined();
  });

  it("saiu uma parte: só o que estava no resto deixa de contar", () => {
    const c = semDizer({}, depois, [T.EXPLICA_DOCUMENTO, resumo], 1);
    expect(c).toMatchObject({ apresentou: true, avisouDocumento: true, naoSaiu: { mensagens: [resumo], dito: { resumoDe: "abc" } } });
    expect(c.resumoDe).toBeUndefined();
  });

  it("a pergunta que se perdeu não pode ser respondida com um sim", () => {
    const duvida = { campo: "email", valor: "x@y.com", troca: true } as const;
    const c = semDizer({ apresentou: true }, { ...depois, corrigindo: true, emDuvida: duvida }, ["É para trocar?"], 0);
    expect(c).toMatchObject({ corrigindo: false, emDuvida: null, naoSaiu: { dito: { corrigindo: true, emDuvida: duvida } } });
  });
});

describe("modelos do Meta", () => {
  it("aprovado no Meta pode sair; a variável de ambiente, se preenchida, manda", () => {
    expect(modeloAprovado("boasVindas", "")).toBe(true);
    expect(modeloAprovado("boasVindas", "off")).toBe(false);
    expect(modeloAprovado("boasVindas", "parceiro_continuar_cadastro")).toBe(false);
    expect(modeloAprovado("boasVindas", "parceiro_continuar_cadastro, parceiro_boas_vindas")).toBe(true);
  });
  it("cada {{n}} tem a sua variável, e nenhum corpo começa ou termina com uma", () => {
    for (const [chave, m] of Object.entries(MODELOS_PARCEIROS)) {
      const n = new Set(m.corpo.match(/\{\{\d+\}\}/g) ?? []).size;
      expect(n, chave).toBe(m.variaveis.length);
      expect(m.corpo).not.toMatch(/^\{\{|\}\}$/);
      expect(m.corpo.length).toBeLessThanOrEqual(1024);
      for (const b of m.botoes) expect(b.texto.length).toBeLessThanOrEqual(25);
    }
    expect(textoDoModelo("assinarContrato", ["Marina"])).toContain("Oi, Marina!");
  });
});
