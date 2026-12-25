import { describe, expect, it } from "vitest";

import {
  conversouComHeloisa,
  MENSAGEM_JA_CONVERSOU,
  proximoPassoDaConversa,
  resumoDaConversa,
  type DadosDoResumo,
  type FatosDaConversa,
} from "@/lib/leads/conversou";
import { motivoMensagemBloqueada, ordenarMensagens } from "@/lib/leads/mensagem-pronta";
import { calcularProximoPasso } from "@/lib/leads/proximo-passo";
import { renderTemplate } from "@/lib/templates";

const nada: FatosDaConversa = {
  respondeu: true,
  confirmouValores: false,
  objetivo: null,
  titularidade: null,
  imovelRegularizado: null,
  pendencia: null,
  urgencia: null,
  avaliouSimulacao: false,
  estadoCivilInformado: false,
  mandouDocumento: false,
};

const dados: DadosDoResumo = {
  valorCreditoCentavos: 38_000_000,
  objetivo: "capital de giro da loja",
  objetivoCadastro: "Capital de Giro",
  tipoImovel: "Apartamento",
  situacaoImovel: "Quitado",
  cidade: "joinville",
  urgencia: "ate_30_dias",
};

describe("conversou com a Heloísa?", () => {
  it('"ok" e só confirmar os valores não são conversa', () => {
    expect(conversouComHeloisa(nada)).toBe(false);
    expect(conversouComHeloisa({ ...nada, confirmouValores: true })).toBe(false);
  });
  it("confirmou os valores e contou mais alguma coisa: conversou", () => {
    expect(conversouComHeloisa({ ...nada, confirmouValores: true, objetivo: "quitar dívidas" })).toBe(true);
    expect(conversouComHeloisa({ ...nada, confirmouValores: true, avaliouSimulacao: true })).toBe(true);
  });
  it("dois fatos bastam, mesmo sem confirmar os valores; um só não", () => {
    expect(conversouComHeloisa({ ...nada, objetivo: "reforma", urgencia: "sem_pressa" })).toBe(true);
    expect(conversouComHeloisa({ ...nada, objetivo: "reforma" })).toBe(false);
  });
  it("sem nenhuma resposta dele, nunca", () => {
    expect(conversouComHeloisa({ ...nada, respondeu: false, objetivo: "x", urgencia: "y" })).toBe(false);
  });
});

describe("o que a mensagem retoma", () => {
  it("valor, objetivo, imóvel e prazo", () => {
    expect(resumoDaConversa(dados).replace(/\u00a0/g, " ")).toBe(
      "crédito de R$ 380.000 para capital de giro da loja, com um apartamento quitado em Joinville como garantia, para os próximos 30 dias",
    );
  });
  it("concorda o gênero e aguenta cadastro incompleto", () => {
    expect(resumoDaConversa({ ...dados, tipoImovel: "Casa de rua", situacaoImovel: "Financiado" })).toContain(
      "uma casa financiada em Joinville",
    );
    expect(
      resumoDaConversa({
        valorCreditoCentavos: null,
        objetivo: null,
        objetivoCadastro: "Outro",
        tipoImovel: null,
        situacaoImovel: null,
        cidade: null,
        urgencia: "sem_pressa",
      }),
    ).toBe("crédito, com um imóvel como garantia");
  });
  it("assunto delicado não volta para o cliente: usa o objetivo do formulário", () => {
    for (const objetivo of ["limpar nome negativado", "pagar processo judicial", "cliente quer comprar gado", "não informou"]) {
      expect(resumoDaConversa({ ...dados, objetivo })).toContain("para capital de giro,");
    }
  });
  it("com reunião marcada, convida a falar antes; sem ela, oferece ligação", () => {
    expect(proximoPassoDaConversa({ rotulo: "segunda-feira, 28/12 às 14:00" })).toMatch(/segunda-feira, 28\/12 às 14:00.*antes/);
    expect(proximoPassoDaConversa(null)).toMatch(/eu te ligo/);
  });
  it("a mensagem padrão sai inteira, sem variável sobrando", () => {
    const t = renderTemplate(MENSAGEM_JA_CONVERSOU, {
      nome: "MARINA SOUZA",
      cidade: null,
      estado: null,
      valorCreditoCentavos: null,
      valorImovelCentavos: null,
      consultor: "Rodrigo Silva",
      resumoConversa: resumoDaConversa(dados),
      proximoPasso: proximoPassoDaConversa(null),
    });
    expect(t).toContain("Marina! Aqui é Rodrigo, da Credios. Li a sua conversa com a Heloísa");
    expect(t).not.toMatch(/\{\{|—/);
  });
});

describe("menu de mensagens da ficha", () => {
  const m = [
    { id: "a", ordem: 0, conteudo: "Li a conversa: {{resumo_conversa}}" },
    { id: "b", ordem: 1, conteudo: "Só pra confirmar os dados" },
    { id: "c", ordem: 2, conteudo: "Posso ligar?" },
  ];
  it("quem conversou vê primeiro a que retoma; para os demais ela vai para o fim e fica indisponível", () => {
    expect(ordenarMensagens(m, true).map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(ordenarMensagens(m, false).map((x) => x.id)).toEqual(["b", "c", "a"]);
    const pode = { podeGerarLinkDocs: true };
    expect(motivoMensagemBloqueada(m[0].conteudo, pode)).toMatch(/Heloísa/);
    expect(motivoMensagemBloqueada(m[0].conteudo, { ...pode, conversouComHeloisa: true })).toBeNull();
  });
});

it("cliente esperando que já conversou: o botão abre o WhatsApp com a mensagem", () => {
  const base = {
    agora: new Date("2026-12-28T13:00:00Z"),
    fimDoDia: new Date("2026-12-29T03:00:00Z"),
    usuario: { perfil: "consultor" as const, ehDono: true, podeEditar: true, podeAtribuir: false, ehAdmin: false },
    lead: {
      status: "conversa_inicial", statusRotulo: "Conversa inicial", encerrado: false, fechado: false, perfil: null,
      produto: "CGI", temDono: true, consultorNome: "Rodrigo", atribuidoEm: null, temWhatsapp: true,
    },
    heloisa: { conduzindo: false, mensagens: 9 },
    consultorFezContato: false, minutosUteisDesdeAtribuicao: null, minutosDesdeAtribuicao: null,
    reuniaoSemDesfecho: null, reuniaoFutura: null, cadencia: null, documentosNovos: 0, encerramento: null,
    promessa: { para: new Date("2026-12-28T14:00:00Z"), pedida: false, dita: true, motivo: "pediu_pessoa", assunto: null },
  };
  expect(calcularProximoPasso({ ...base, retomaConversa: true })!.acaoPrincipal!.id).toBe("whatsapp_registrar");
  expect(calcularProximoPasso(base)!.acaoPrincipal!.id).toBe("whatsapp_sem_mensagem");
});
