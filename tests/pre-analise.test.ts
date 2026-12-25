import { describe, expect, it } from "vitest";

import {
  avaliarPreAnalise,
  idadeEm,
  mesmoNome,
  parseData,
  prazoMaximoPelaIdade,
  type DadosExtraidos,
  type EntradaPolitica,
} from "@/lib/pre-analise/politica";

const hoje = new Date(2026, 10, 26, 12);

function dados(over: Partial<DadosExtraidos> = {}): DadosExtraidos {
  return {
    matricula: {
      lida: true,
      numero: "12.345",
      cartorio: "1º RI de Blumenau",
      data_certidao: "2026-11-20",
      proprietarios: [{ nome: "Ana Maria Souza", documento: "123.456.789-09" }],
      onus: [],
    },
    iptu: { lido: true, endereco: "Rua X, 10", area_construida_m2: 180, valor_venal: 500_000 },
    titular: { nome: "Ana Maria Souza", cpf: "123.456.789-09", data_nascimento: "1975-05-10" },
    conjuge: { nome: "", cpf: "", data_nascimento: "" },
    ir_titular: {
      lido: true,
      renda_tributavel_anual: 360_000,
      rendimentos_isentos_anual: 0,
      imovel_declarado: true,
      dividas_declaradas: 0,
    },
    extratos_titular: { lidos: true, meses: 3, media_entradas_mensal: 28_000, sinais_aperto: [] },
    renda_conjuge: { renda_tributavel_anual: 0, media_entradas_mensal: 0 },
    inconsistencias: [],
    ...over,
  };
}

function entrada(over: Partial<EntradaPolitica> = {}, d: DadosExtraidos = dados()): EntradaPolitica {
  return {
    dados: d,
    lead: {
      nome: "Ana Souza",
      conjugeNome: null,
      conjugeCompoeRenda: false,
      rendaDeclaradaMensal: 30_000,
      valorCredito: 400_000,
      valorImovel: 1_200_000,
      ocupacao: "CLT",
      tipoPessoa: "Pessoa Física",
      nascimentoBureau: null,
    },
    score: 780,
    // Parcela fixa de teste: 5.000 a 7.000 em qualquer prazo.
    parcela: () => ({ min: 5_000, max: 7_000 }),
    prazoPadraoMeses: 240,
    prazoMinimoMeses: 60,
    hoje,
    ...over,
  };
}

describe("pré-análise — caso limpo", () => {
  it("sem ônus, renda ok, idade ok → verde", () => {
    const r = avaliarPreAnalise(entrada());
    expect(r.semaforo).toBe("verde");
    expect(r.impeditivos).toEqual([]);
    expect(r.alertas).toEqual([]);
  });
});

describe("ônus na matrícula (owner: penhora e indisponibilidade são impeditivos)", () => {
  it("penhora ativa → vermelho", () => {
    const d = dados();
    d.matricula.onus = [{ tipo: "penhora", ativo: true, descricao: "processo 123" }];
    expect(avaliarPreAnalise(entrada({}, d)).semaforo).toBe("vermelho");
  });
  it("indisponibilidade ativa → vermelho", () => {
    const d = dados();
    d.matricula.onus = [{ tipo: "indisponibilidade", ativo: true, descricao: "" }];
    expect(avaliarPreAnalise(entrada({}, d)).semaforo).toBe("vermelho");
  });
  it("penhora CANCELADA não pesa", () => {
    const d = dados();
    d.matricula.onus = [{ tipo: "penhora", ativo: false, descricao: "cancelada Av.5" }];
    expect(avaliarPreAnalise(entrada({}, d)).semaforo).toBe("verde");
  });
  it("alienação fiduciária ativa → alerta (quitar com o crédito)", () => {
    const d = dados();
    d.matricula.onus = [{ tipo: "alienacao_fiduciaria", ativo: true, descricao: "Caixa" }];
    const r = avaliarPreAnalise(entrada({}, d));
    expect(r.semaforo).toBe("amarelo");
    expect(r.alertas.join(" ")).toMatch(/quitado com o crédito/);
  });
});

describe("idade (owner: máximo de 80 anos ao fim do contrato)", () => {
  it("prazo máximo pela idade", () => {
    expect(prazoMaximoPelaIdade(new Date(1960, 10, 26, 12), hoje)).toBe(14 * 12);
    expect(idadeEm(new Date(1960, 10, 27, 12), hoje)).toBe(65);
  });
  it("66 anos → prazo limitado (alerta), parcela no prazo possível", () => {
    const d = dados();
    d.titular.data_nascimento = "1960-01-01";
    const r = avaliarPreAnalise(entrada({}, d));
    expect(r.semaforo).toBe("amarelo");
    expect(r.alertas.join(" ")).toMatch(/prazo máximo de \d+ meses/);
  });
  it("76 anos → nenhum prazo mínimo cabe → impeditivo", () => {
    const d = dados();
    d.titular.data_nascimento = "1950-01-01";
    expect(avaliarPreAnalise(entrada({}, d)).semaforo).toBe("vermelho");
  });
  it("sem data no documento usa o nascimento do bureau (dd/mm/aaaa)", () => {
    const d = dados();
    d.titular.data_nascimento = "";
    const e = entrada({}, d);
    e.lead.nascimentoBureau = "01/01/1950";
    expect(avaliarPreAnalise(e).semaforo).toBe("vermelho");
    expect(parseData("10/03/1965")?.getFullYear()).toBe(1965);
  });
});

describe("comprometimento (owner: teto de 30%, com flexibilidade)", () => {
  it("acima de 30% é ALERTA (nunca impeditivo) e cita a flexibilidade", () => {
    const e = entrada({ parcela: () => ({ min: 12_000, max: 15_000 }) });
    e.lead.ocupacao = "Empresário";
    const r = avaliarPreAnalise(e);
    expect(r.semaforo).toBe("amarelo");
    expect(r.impeditivos).toEqual([]);
    expect(r.alertas.join(" ")).toMatch(/acima do teto de 30%.*empresário/);
  });
  it("renda comprovada = maior entre IR/12 e entradas dos extratos (+ cônjuge se compõe)", () => {
    const d = dados();
    d.renda_conjuge = { renda_tributavel_anual: 120_000, media_entradas_mensal: 0 };
    const e = entrada({}, d);
    e.lead.conjugeCompoeRenda = true;
    const ind = avaliarPreAnalise(e).indicadores.find((i) => i.chave === "renda")!;
    expect(ind.valor).toMatch(/40\.000/); // 30k (IR) + 10k (cônjuge)
  });
  it("renda comprovada bem abaixo da declarada → alerta", () => {
    const d = dados();
    d.ir_titular.renda_tributavel_anual = 120_000;
    d.extratos_titular.media_entradas_mensal = 9_000;
    expect(avaliarPreAnalise(entrada({}, d)).alertas.join(" ")).toMatch(/abaixo da declarada/);
  });
  it("sem documento de renda → vai pra 'conferir', não inventa", () => {
    const d = dados();
    d.ir_titular.lido = false;
    d.extratos_titular.lidos = false;
    const r = avaliarPreAnalise(entrada({}, d));
    expect(r.conferir.join(" ")).toMatch(/Renda não comprovada/);
  });
});

describe("proprietário, LTV e venal", () => {
  it("imóvel em nome de terceiro → alerta de garantidor", () => {
    const d = dados();
    d.matricula.proprietarios = [{ nome: "José Pereira", documento: "111.222.333-44" }];
    expect(avaliarPreAnalise(entrada({}, d)).alertas.join(" ")).toMatch(/garantidor/);
  });
  it("nome do meio diferente ainda é a mesma pessoa", () => {
    expect(mesmoNome("Ana Souza", "ANA MARIA DE SOUZA")).toBe(true);
    expect(mesmoNome("Ana Souza", "Ana Pereira")).toBe(false);
  });
  it("LTV acima de 60% → impeditivo", () => {
    const e = entrada();
    e.lead.valorCredito = 800_000;
    expect(avaliarPreAnalise(e).semaforo).toBe("vermelho");
  });
  it("valor informado muito acima do venal → alerta", () => {
    const d = dados();
    d.iptu.valor_venal = 200_000;
    expect(avaliarPreAnalise(entrada({}, d)).alertas.join(" ")).toMatch(/venal/);
  });
});

describe("revisão de 29/11/2026 (caso real)", () => {
  const casoReal = () => {
    const d = dados();
    d.ir_titular.renda_tributavel_anual = 0;
    d.extratos_titular = {
      lidos: true,
      meses: 3,
      media_recorrente_mensal: 2_000,
      entradas_pontuais: [{ data: "2026-10-02", valor: 50_000, descricao: "depósito" }],
      sinais_aperto: [],
    };
    return d;
  };

  it("depósito isolado não vira renda mensal: a parcela passa da renda", () => {
    const r = avaliarPreAnalise(entrada({}, casoReal()));
    expect(r.indicadores.find((i) => i.chave === "renda")!.valor).toMatch(/2\.000/);
    expect(r.alertas.join(" ")).toMatch(/MAIOR que a renda/);
    expect(r.alertas.join(" ")).toMatch(/IR sem renda declarada/);
    expect(r.conferir.join(" ")).toMatch(/50\.000/);
  });

  it("empresário: entradas grandes aparecem também como média do período", () => {
    const e = entrada({}, casoReal());
    e.lead.ocupacao = "Empresário";
    expect(avaliarPreAnalise(e).conferir.join(" ")).toMatch(/18\.667/);
  });

  it("débito na Receita/PGFN é impeditivo", () => {
    const d = dados();
    d.debitos_receita_pgfn = { encontrado: true, descricao: "pendência no recibo de 2026" };
    const r = avaliarPreAnalise(entrada({}, d));
    expect(r.semaforo).toBe("vermelho");
    expect(r.impeditivos.join(" ")).toMatch(/PGFN/);
  });

  it("compra recente é só observação", () => {
    const d = dados();
    d.matricula.data_aquisicao = "2026-08-01";
    const r = avaliarPreAnalise(entrada({}, d));
    expect(r.semaforo).toBe("verde");
    expect(r.observacoes?.join(" ")).toMatch(/2026/);
  });

  it("matrícula antiga ou sem data serve: vira observação e não muda o semáforo", () => {
    for (const data of ["2024-03-10", ""]) {
      const d = dados();
      d.matricula.data_certidao = data;
      const r = avaliarPreAnalise(entrada({}, d));
      expect(r.semaforo).toBe("verde");
      expect(r.observacoes?.join(" ")).toMatch(/certidão atualizada antes da contratação/);
    }
  });

  it("sem a matrícula lida nunca sai verde: é nela que aparece a penhora", () => {
    const d = dados();
    d.matricula.lida = false;
    const r = avaliarPreAnalise(entrada({}, d));
    expect(r.semaforo).toBe("amarelo");
    expect(r.alertas.join(" ")).toMatch(/matrícula não foi lida/i);
  });

  it("matrícula sem todas as páginas nunca sai verde", () => {
    const d = dados();
    d.matricula.completa = false;
    d.matricula.paginas_faltando = "verso não enviado";
    const r = avaliarPreAnalise(entrada({}, d));
    expect(r.semaforo).toBe("amarelo");
    expect(r.conferir.join(" ")).toMatch(/verso não enviado/);
  });

  it("divergência importante é alerta; detalhe cadastral é observação", () => {
    const d = dados();
    d.inconsistencias = [
      { texto: "CPF diferente na matrícula", importante: true },
      { texto: "bairro diferente no IPTU", importante: false },
    ];
    const r = avaliarPreAnalise(entrada({}, d));
    expect(r.alertas.join(" ")).toMatch(/CPF diferente/);
    expect(r.alertas.join(" ")).not.toMatch(/bairro/);
    expect(r.observacoes?.join(" ")).toMatch(/bairro/);
  });

  it("companheiro citado com cadastro de solteiro → alerta", () => {
    const d = dados();
    d.companheiro_ou_conjuge_citado = "Bruna Lima";
    const e = entrada({}, d);
    e.lead.estadoCivil = "Solteiro(a)";
    expect(avaliarPreAnalise(e).alertas.join(" ")).toMatch(/Bruna Lima/);
    e.lead.estadoCivil = "União Estável";
    expect(avaliarPreAnalise(e).alertas.join(" ")).not.toMatch(/Bruna Lima/);
  });
});
