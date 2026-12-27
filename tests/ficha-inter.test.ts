import { describe, expect, it } from "vitest";

import { dataBr, montarFichaInter, type FichaInter, type LeadFicha } from "@/lib/piloto/ficha-inter";
import { tocouFalarComPessoa } from "@/lib/piloto/regras";
import type { DadosExtraidos } from "@/lib/pre-analise/politica";

function lead(sobre: Partial<LeadFicha> = {}): LeadFicha {
  return {
    nome: "Ana Souza",
    cpf: "123.456.789-09",
    whatsapp: "+5547999990000",
    email: "ana@exemplo.com",
    estadoCivil: "Solteiro(a)",
    ocupacao: "CLT",
    rendaMensalCentavos: 1_500_000,
    tipoImovel: "Casa",
    situacaoImovel: "Quitado",
    valorImovelCentavos: 90_000_000,
    saldoDevedorCentavos: null,
    valorCreditoCentavos: 30_000_000,
    objetivoCredito: "Reforma",
    cidade: "Blumenau",
    estado: "SC",
    imovelCep: null,
    imovelLogradouro: null,
    imovelNumero: null,
    imovelComplemento: null,
    imovelBairro: null,
    conjugeNome: null,
    conjugeCpf: null,
    conjugeEmail: null,
    conjugeNascimento: null,
    conjugeWhatsapp: null,
    conjugeOcupacao: null,
    conjugeRendaCentavos: null,
    ...sobre,
  };
}

function docs(sobre: Partial<DadosExtraidos> = {}): DadosExtraidos {
  return {
    matricula: { lida: true, numero: "1", cartorio: "", data_certidao: "", proprietarios: [], onus: [] },
    iptu: { lido: true, endereco: "Rua das Palmeiras, 10, Centro", area_construida_m2: 120, valor_venal: 0 },
    titular: { nome: "Ana Maria Souza", cpf: "12345678909", data_nascimento: "1980-03-07" },
    conjuge: { nome: "", cpf: "", data_nascimento: "" },
    ir_titular: {
      lido: true,
      renda_tributavel_anual: 120_000,
      rendimentos_isentos_anual: 0,
      imovel_declarado: true,
      dividas_declaradas: 0,
    },
    extratos_titular: { lidos: true, meses: 3, media_recorrente_mensal: 12_345.6, sinais_aperto: [] },
    renda_conjuge: { renda_tributavel_anual: 0, media_entradas_mensal: 0 },
    inconsistencias: [],
    ...sobre,
  };
}

const campo = (f: FichaInter, grupo: string, rotulo: string) =>
  f.grupos.find((g) => g.titulo === grupo)?.campos.find((c) => c.rotulo === rotulo);

describe("montarFichaInter", () => {
  it("segue a ordem do portal e sem cônjuge para solteiro", () => {
    expect(montarFichaInter(lead(), null).grupos.map((g) => g.titulo)).toEqual([
      "Proponente",
      "Imóvel",
      "Operação",
    ]);
  });

  it("diz o que perguntar ao cliente e o que o consultor define", () => {
    const f = montarFichaInter(lead(), null);
    expect(f.perguntar).toEqual([
      "Data de nascimento",
      "Endereço residencial",
      "Endereço do imóvel",
      "Habite-se",
      "Prazo",
    ]);
    expect(f.definir).toEqual(["Price ou SAC", "Taxa pré ou pós-fixada", "Incluir despesas"]);
  });

  it("copia CPF, telefone e valores no formato digitado", () => {
    const f = montarFichaInter(lead(), null);
    expect(campo(f, "Proponente", "CPF")).toMatchObject({ valor: "123.456.789-09", copiar: "12345678909" });
    expect(campo(f, "Proponente", "Telefone")).toMatchObject({ valor: "(47) 99999-0000", copiar: "47999990000" });
    expect(campo(f, "Operação", "Valor do crédito")?.copiar).toBe("300.000,00");
  });

  it("usa o que foi lido nos documentos e avisa de onde veio", () => {
    const f = montarFichaInter(lead(), docs());
    expect(campo(f, "Proponente", "Nome completo")).toMatchObject({ valor: "Ana Maria Souza" });
    expect(campo(f, "Proponente", "Nome completo")?.nota).toContain("Ana Souza");
    expect(campo(f, "Proponente", "Data de nascimento")).toMatchObject({
      valor: "07/03/1980",
      nota: "lida nos documentos",
    });
    expect(campo(f, "Imóvel", "Endereço do imóvel")?.nota).toBe("lido no IPTU");
    expect(campo(f, "Proponente", "Renda bruta")?.nota).toBe(
      "R$ 12.345,60 por mês nos extratos; R$ 10.000,00 por mês no IR",
    );
  });

  it("dado da consulta de CPF pede confirmação", () => {
    const f = montarFichaInter(lead(), null, {
      dataNascimento: "07/03/1980 00:00:00",
      enderecos: [{ logradouro: "Rua A", numero: "5", bairro: "Centro", cidade: "Blumenau", uf: "SC", cep: "89010000" }],
    });
    expect(campo(f, "Proponente", "Data de nascimento")?.nota).toContain("confirmar");
    expect(campo(f, "Proponente", "Endereço residencial")).toMatchObject({
      valor: "Rua A, 5, Centro, Blumenau/SC, CEP 89010-000",
    });
  });

  it("casado pede os dados do cônjuge", () => {
    const f = montarFichaInter(lead({ estadoCivil: "Casado(a)", conjugeEmail: "ANA@exemplo.com" }), null);
    expect(f.grupos.map((g) => g.titulo)).toContain("Cônjuge");
    expect(f.perguntar).toContain("CPF do cônjuge");
    expect(campo(f, "Cônjuge", "E-mail")?.nota).toContain("um e-mail por pessoa");
  });

  it("quitado com garantia ativa na matrícula pede conferência; com saldo, diz o valor", () => {
    const alienada = docs({
      matricula: {
        ...docs().matricula,
        onus: [{ tipo: "alienacao_fiduciaria", ativo: true, descricao: "Caixa, R.5" }],
      },
    });
    expect(campo(montarFichaInter(lead(), alienada), "Imóvel", "Quitado")).toMatchObject({
      valor: "Sim",
      nota: "a matrícula mostra garantia ativa; conferir",
    });
    expect(
      campo(montarFichaInter(lead({ saldoDevedorCentavos: 5_000_000 }), null), "Imóvel", "Quitado")?.valor,
    ).toBe("Não, saldo de R$ 50.000,00");
  });

  it("avisa crédito abaixo do mínimo do Inter", () => {
    const f = montarFichaInter(lead({ valorCreditoCentavos: 5_000_000 }), null);
    expect(campo(f, "Operação", "Valor do crédito")?.nota).toContain("70 mil");
  });
});

describe("dataBr", () => {
  it("aceita ISO e data brasileira com hora; o resto é vazio", () => {
    expect(dataBr("1980-03-07")).toBe("07/03/1980");
    expect(dataBr("07/03/1980 00:00:00")).toBe("07/03/1980");
    expect(dataBr("março de 1980")).toBeNull();
    expect(dataBr(null)).toBeNull();
  });
});

describe("tocouFalarComPessoa", () => {
  it("reconhece o botão do lembrete, sozinho ou no lote", () => {
    expect(tocouFalarComPessoa("Falar com uma pessoa")).toBe(true);
    expect(tocouFalarComPessoa("oi\nfalar com uma pessoa.")).toBe(true);
  });
  it("não confunde com uma frase qualquer", () => {
    expect(tocouFalarComPessoa("Já falei com uma pessoa ontem")).toBe(false);
    expect(tocouFalarComPessoa("")).toBe(false);
  });
});
