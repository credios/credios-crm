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
import type { EstadoConversa, SituacaoParceiro } from "@/lib/whatsapp/parceiros/tipos";
import {
  apararResposta,
  PERCENTUAIS_DA_TABELA,
  PERCENTUAIS_DO_IMOVEL,
  valoresEmReais,
  violacoes,
} from "@/lib/whatsapp/parceiros/verificacao";

const CTX = { produtos: [], urlPrivacidade: "https://portal.test/privacidade", urlPortal: "https://portal.test", prazosCondominio: PRAZOS_CONDOMINIO };
const CONTATO = { nome: "Gabriel Meirelles", cargo: "x", email: "x@exemplo.com.br", whatsapp: "+5547900000000", foto: null };
const HORA = 60 * 60 * 1000;

describe("textos fixos", () => {
  const percentuais = [...PERCENTUAIS_DA_TABELA, ...PERCENTUAIS_DO_IMOVEL];

  it("a tabela é a vigente", () => {
    expect(PERCENTUAIS_DA_TABELA).toEqual(["1,5%", "2%", "3,5%"]);
  });

  it.each(NOMES_DOS_ASSUNTOS)("base: %s passa na conferência", (a) => {
    for (const produtos of [[], ["CGI"], ["CONDOMINIO"], ["CGI", "CONDOMINIO"]] as const) {
      const texto = ASSUNTOS[a].resposta({ ...CTX, produtos: [...produtos] });
      expect(violacoes(texto, { condominio: a.startsWith("condominio"), percentuais, fixo: true }), texto).toEqual([]);
      expect(texto).not.toContain("?");
    }
  });

  it("os demais textos também", () => {
    const pessoa = (["pedido", "percentual", "reclamacao", "juridico", "entendimento", "alterar_cadastro", "acesso", "cadastro", "falha"] as const)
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
      expect(violacoes(t, { condominio: false, percentuais, fixo: true }), t).toEqual([]);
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
  it("lê os valores do jeito que as pessoas escrevem", () => {
    expect(valoresEmReais("1 milhão e 1,2 milhão")).toEqual([1_000_000, 1_200_000]);
    expect(valoresEmReais("R$ 1.200.000,00")).toEqual([1_200_000]);
    expect(valoresEmReais("800 mil reais, 60 meses, 12/05/2026")).toEqual([800_000]);
  });
});

describe("resposta da IA", () => {
  const livre = (t: string, condominio = false) => violacoes(t, { condominio });
  it.each([
    ["Sua comissão será de 10%.", "percentual"],
    ["Você recebe dez por cento.", "percentual"],
    ["Numa operação dessas são R$ 45 mil.", "valor"],
    ["Seu crédito será aprovado.", "promessa"],
    ["Temos a menor taxa do mercado.", "promessa"],
    ["Sou uma pessoa de verdade.", "pessoa"],
    ["Já cadastrei você.", "acao"],
    ["Acesse www.exemplo.com para ver.", "link"],
    ["Vou pedir para o consultor te ligar amanhã às 10h.", "contato"],
  ])("recusa: %s", (t, v) => expect(livre(t)).toContain(v));

  it.each(["Trabalhamos com vários bancos.", "O dinheiro vem de um FIDC.", "Buscamos a melhor proposta.", "Quem empresta é um fundo de investimento."])(
    "em condomínio, recusa: %s",
    (t) => expect(livre(t, true)).toContain("condominio"),
  );
  it("fundo de reserva é do condomínio e pode", () => {
    expect(livre("O fundo de reserva do condomínio não é exigido.", true)).toEqual([]);
  });
  it("apara: sem travessão, sem pergunta, três frases", () => {
    expect(apararResposta("Claro — é simples. Um passo. Outro passo. Mais um. Quer seguir?", "")).toBe("Claro, é simples. Um passo. Outro passo.");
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
    expect(esconderDocumentos("meu cpf 529.982.247-25 ok")).toBe("meu cpf ***.982.247-** ok");
  });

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
      ultimoLembreteEm: null, ultimaRecebidaEm: em, ultimaEnviadaEm: new Date(em.getTime() + 60_000), ...e,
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
    expect(decidir(c({ email: "m@exemplo.com.br" }))).toEqual({ via: "email", para: "m@exemplo.com.br" });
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
