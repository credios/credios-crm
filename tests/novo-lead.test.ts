import { describe, expect, it } from "vitest";

import {
  consultorIdParaEnvio,
  mensagemDoProblema,
  montarPayloadCgi,
  montarPayloadCondominio,
  opcoesQuemAtende,
  QUEM_ATENDE_EU,
  QUEM_ATENDE_REGRAS,
  resumirProblemas,
  rotuloDoCampo,
  SEM_PARCEIRO,
} from "@/lib/leads/novo-lead";

const ADMIN = { perfil: "admin" as const, userId: "admin-1" };
const CONSULTOR = { perfil: "consultor" as const, userId: "cons-1" };

describe("quem atende o lead novo", () => {
  it("o padrão é quem está criando (CLAUDE.md §6.3)", () => {
    expect(consultorIdParaEnvio({ ...ADMIN })).toBe("admin-1");
    expect(consultorIdParaEnvio({ ...ADMIN, quemAtende: "" })).toBe("admin-1");
    expect(consultorIdParaEnvio({ ...ADMIN, quemAtende: QUEM_ATENDE_EU })).toBe("admin-1");
  });

  it("'Distribuir pelas regras' manda vazio, para o servidor rotear", () => {
    expect(consultorIdParaEnvio({ ...ADMIN, quemAtende: QUEM_ATENDE_REGRAS })).toBeNull();
  });

  it("outra pessoa manda o id dela", () => {
    expect(consultorIdParaEnvio({ ...ADMIN, quemAtende: "cons-9" })).toBe("cons-9");
    expect(
      consultorIdParaEnvio({ perfil: "gerente", userId: "ger-1", quemAtende: "cons-9" }),
    ).toBe("cons-9");
  });

  it("consultor é sempre ele mesmo, seja qual for o valor do campo", () => {
    expect(consultorIdParaEnvio({ ...CONSULTOR })).toBe("cons-1");
    expect(consultorIdParaEnvio({ ...CONSULTOR, quemAtende: QUEM_ATENDE_REGRAS })).toBe("cons-1");
    expect(consultorIdParaEnvio({ ...CONSULTOR, quemAtende: "cons-9" })).toBe("cons-1");
  });

  it("as opções começam em 'Eu (Nome)' e terminam nas regras, sem repetir o próprio usuário", () => {
    const ops = opcoesQuemAtende("admin-1", "Gabriel", [
      { id: "admin-1", nome: "Gabriel" },
      { id: "cons-1", nome: "Rodrigo" },
    ]);
    expect(ops.map((o) => o.rotulo)).toEqual([
      "Eu (Gabriel)",
      "Rodrigo",
      "Distribuir pelas regras de roteamento",
    ]);
    expect(ops.map((o) => o.valor)).toEqual([QUEM_ATENDE_EU, "cons-1", QUEM_ATENDE_REGRAS]);
  });
});

describe("pedido de lead CGI", () => {
  const base = {
    nome: "Cliente Teste",
    whatsapp: " (47) 99999-9999 ",
    valorCredito: 20_000_000,
    valorImovel: 50_000_000,
  };

  it("usa os valores em centavos como vieram do campo de dinheiro", () => {
    const p = montarPayloadCgi(base, ADMIN);
    expect(p.valorCreditoCentavos).toBe(20_000_000);
    expect(p.valorImovelCentavos).toBe(50_000_000);
    expect(p.rendaMensalCentavos).toBeNull();
  });

  it("aceita o WhatsApp como a pessoa digita (só tira as pontas)", () => {
    expect(montarPayloadCgi(base, ADMIN).whatsapp).toBe("(47) 99999-9999");
  });

  it("campos vazios viram nulo e a origem padrão é Manual", () => {
    const p = montarPayloadCgi({ ...base, cidade: "  ", estadoCivil: "", origem: "" }, ADMIN);
    expect(p.cidade).toBeNull();
    expect(p.estadoCivil).toBeNull();
    expect(p.origem).toBe("Manual");
  });

  it("o esclarecimento do imóvel só vai com Terreno ou Outro", () => {
    expect(
      montarPayloadCgi({ ...base, tipoImovel: "Terreno", tipoImovelDetalhes: "Em condomínio" }, ADMIN)
        .tipoImovelDetalhes,
    ).toBe("Em condomínio");
    expect(
      montarPayloadCgi({ ...base, tipoImovel: "Casa", tipoImovelDetalhes: "Em condomínio" }, ADMIN)
        .tipoImovelDetalhes,
    ).toBeNull();
  });

  it("o saldo devedor só vai com imóvel financiado", () => {
    expect(
      montarPayloadCgi({ ...base, situacaoImovel: "Financiado", saldoDevedor: 5_000_000 }, ADMIN)
        .saldoDevedorCentavos,
    ).toBe(5_000_000);
    expect(
      montarPayloadCgi({ ...base, situacaoImovel: "Quitado", saldoDevedor: 5_000_000 }, ADMIN)
        .saldoDevedorCentavos,
    ).toBeNull();
  });

  it("CPF vai sem pontuação e parceiro 'nenhum' vira nulo", () => {
    const p = montarPayloadCgi({ ...base, cpf: "123.456.789-09", parceiroId: SEM_PARCEIRO }, ADMIN);
    expect(p.cpf).toBe("12345678909");
    expect(p.parceiroId).toBeNull();
    expect(montarPayloadCgi({ ...base, parceiroId: "par-1" }, ADMIN).parceiroId).toBe("par-1");
  });

  it("CNPJ alfanumérico mantém as letras (não vira só dígitos)", () => {
    expect(montarPayloadCgi({ ...base, cpf: "12.ABC.345/01DE-35" }, ADMIN).cpf).toBe("12ABC34501DE35");
  });

  it("leva o consultorId pela regra do 'Quem atende'", () => {
    expect(montarPayloadCgi(base, ADMIN).consultorId).toBe("admin-1");
    expect(montarPayloadCgi({ ...base, quemAtende: QUEM_ATENDE_REGRAS }, ADMIN).consultorId).toBeNull();
    expect(montarPayloadCgi(base, CONSULTOR).consultorId).toBe("cons-1");
  });
});

describe("pedido de lead de condomínio", () => {
  const base = { nome: "Condomínio Teste", whatsapp: "(47) 98888-7777", valorCredito: 30_000_000 };

  it("monta o produto, a pessoa jurídica e o bloco do condomínio", () => {
    const p = montarPayloadCondominio(
      {
        ...base,
        cnpj: "11.222.333/0001-81",
        numUnidades: "48",
        sindicoProfissional: "true",
        inadimplenciaPct: "12,5",
        arrecadacaoMensal: 4_500_000,
        prazoDesejadoMeses: "36",
        finalidade: "Obra / Reforma",
      },
      ADMIN,
    );
    expect(p.produto).toBe("CONDOMINIO");
    expect(p.tipoPessoa).toBe("Pessoa Jurídica");
    expect(p.valorCreditoCentavos).toBe(30_000_000);
    expect(p.objetivoCredito).toBe("Obra / Reforma");
    expect(p.condominio.numUnidades).toBe(48);
    expect(p.condominio.sindicoProfissional).toBe(true);
    expect(p.condominio.inadimplenciaBps).toBe(1250);
    expect(p.condominio.arrecadacaoMensalCentavos).toBe(4_500_000);
    expect(p.condominio.prazoDesejadoMeses).toBe(36);
  });

  it("campos em branco viram nulo e o síndico profissional fica indefinido", () => {
    const p = montarPayloadCondominio(base, ADMIN);
    expect(p.condominio.cnpj).toBeNull();
    expect(p.condominio.sindicoProfissional).toBeNull();
    expect(p.condominio.inadimplenciaBps).toBeNull();
    expect(p.condominio.prazoDesejadoMeses).toBeNull();
    expect(p.origem).toBe("Manual");
  });

  it("segue a mesma regra de 'Quem atende'", () => {
    expect(montarPayloadCondominio(base, ADMIN).consultorId).toBe("admin-1");
    expect(montarPayloadCondominio({ ...base, quemAtende: QUEM_ATENDE_REGRAS }, ADMIN).consultorId).toBeNull();
    expect(montarPayloadCondominio({ ...base, quemAtende: "x" }, CONSULTOR).consultorId).toBe("cons-1");
  });
});

describe("erros de validação com o nome do campo da tela", () => {
  it("troca o nome interno pelo que aparece na tela", () => {
    expect(rotuloDoCampo(["valorCreditoCentavos"])).toBe("Valor buscado");
    expect(rotuloDoCampo(["valorImovelCentavos"])).toBe("Valor do imóvel");
    expect(rotuloDoCampo(["rendaMensalCentavos"])).toBe("Renda mensal");
    expect(rotuloDoCampo(["consultorId"])).toBe("Quem atende");
    expect(rotuloDoCampo(["condominio", "cnpj"])).toBe("CNPJ");
    expect(rotuloDoCampo(["campoQueNaoExiste"])).toBe("Dado informado");
  });

  it("traduz as mensagens padrão do zod e mantém as nossas", () => {
    expect(mensagemDoProblema({ code: "too_small", path: ["nome"], minimum: 2, origin: "string" })).toBe(
      "precisa ter pelo menos 2 caracteres",
    );
    expect(mensagemDoProblema({ code: "invalid_format", path: ["email"], format: "email" })).toBe(
      "e-mail inválido",
    );
    expect(
      mensagemDoProblema({ code: "invalid_type", path: ["x"], message: "Invalid input: expected number" }),
    ).toBe("valor inválido");
    expect(mensagemDoProblema({ code: "custom", path: ["condominio", "cnpj"], message: "CNPJ inválido" })).toBe(
      "CNPJ inválido",
    );
  });

  it("resume até três problemas com 'Campo: motivo'", () => {
    const texto = resumirProblemas([
      { code: "invalid_type", path: ["valorCreditoCentavos"], message: "Invalid input" },
      { code: "too_small", path: ["whatsapp"], minimum: 8, origin: "string" },
      { code: "custom", path: ["condominio", "cnpj"], message: "CNPJ inválido" },
      { code: "invalid_type", path: ["nome"], message: "Invalid input" },
    ]);
    expect(texto).toBe(
      "Valor buscado: valor inválido · WhatsApp: precisa ter pelo menos 8 caracteres · CNPJ: CNPJ inválido",
    );
    expect(texto).not.toMatch(/Centavos|condominio\./);
  });
});
