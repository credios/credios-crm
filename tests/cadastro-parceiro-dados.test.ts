import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  camposParaCompletar,
  decidirCadastro,
  faixaDoIp,
  travarCadastro,
  type CadastroEncontrado,
} from "@/lib/parceiros/cadastro";
import {
  cadastroParceiroSchema,
  chaveDoTelefone,
  conferirCadastro,
  type DadosCadastro,
} from "@/lib/validators/cadastro-parceiro";

const PF = {
  produtos: ["CGI"],
  documento: "529.982.247-25",
  nome: "Maria da Silva",
  email: " Maria@Exemplo.com.br ",
  whatsapp: "(47) 99999-0000",
};
const PJ = {
  produtos: ["CONDOMINIO", "CGI"],
  documento: "11.222.333/0001-81",
  empresa: "Imobiliária Exemplo Ltda",
  representanteNome: "João Carlos Souza",
  representanteCpf: "529.982.247-25",
  atividadeIntermediacao: "nao_sei",
  email: "joao@exemplo.com.br",
  whatsapp: "47999990000",
};
const erros = (v: object) => conferirCadastro(v).erros ?? {};

describe("dados do cadastro de parceiro", () => {
  it("pessoa física: normaliza e deixa os campos de empresa vazios", () => {
    const { dados } = conferirCadastro({ ...PF, empresa: "Ignorada", atividadeIntermediacao: "sim" });
    expect(dados).toMatchObject({
      nome: "Maria da Silva",
      email: "maria@exemplo.com.br",
      whatsapp: "+5547999990000",
      documento: "52998224725",
      empresa: null,
      representanteNome: null,
      representanteCpf: null,
      atividadeIntermediacao: null,
    });
  });

  it("empresa: quem assina vira o contato e a atividade nunca barra", () => {
    const { dados } = conferirCadastro(PJ);
    expect(dados).toMatchObject({
      documento: "11222333000181",
      nome: "João Carlos Souza",
      representanteCpf: "52998224725",
      atividadeIntermediacao: "nao_sei",
      produtos: ["CGI", "CONDOMINIO"],
    });
    for (const a of ["nao", "", null, "outra coisa"]) {
      expect(conferirCadastro({ ...PJ, atividadeIntermediacao: a }).erros).toBeNull();
    }
  });

  it("aceita CNPJ com letras e recusa dígito errado", () => {
    expect(conferirCadastro({ ...PJ, documento: "12.ABC.345/01DE-35" }).dados?.documento).toBe("12ABC34501DE35");
    expect(erros({ ...PJ, documento: "12.ABC.345/01DE-36" }).documento).toMatch(/CNPJ/);
    expect(erros({ ...PJ, documento: "11.222.333/0001-82" }).documento).toMatch(/CNPJ/);
  });

  it("recusa CPF inválido, repetido ou vazio", () => {
    for (const documento of ["529.982.247-26", "111.111.111-11", ""]) {
      expect(erros({ ...PF, documento }).documento).toBeTruthy();
    }
    expect(erros({ ...PJ, representanteCpf: "529.982.247-26" }).representanteCpf).toBeTruthy();
    expect(erros({ ...PJ, representanteCpf: PJ.documento }).representanteCpf).toBeTruthy();
  });

  it("confere e-mail e telefone", () => {
    for (const email of ["", "maria", "maria@", "maria@exemplo", "a b@c.com"]) {
      expect(erros({ ...PF, email }).email).toBeTruthy();
    }
    for (const whatsapp of ["", "99999-0000", "(00) 99999-0000", "(47) 19999-0000", "123"]) {
      expect(erros({ ...PF, whatsapp }).whatsapp).toBeTruthy();
    }
    // DDD 55 não se confunde com o código do país; sem o nono dígito, ele entra.
    expect(conferirCadastro({ ...PF, whatsapp: "(55) 99999-0000" }).dados?.whatsapp).toBe("+5555999990000");
    expect(conferirCadastro({ ...PF, whatsapp: "554799990000" }).dados?.whatsapp).toBe("+5547999990000");
  });

  it("DDD + 8 dígitos: mesma pessoa com ou sem 55 e nono dígito", () => {
    const formas = ["+5547999990000", "47999990000", "4799990000", "554799990000", "(47) 9999-0000"];
    expect(new Set(formas.map(chaveDoTelefone))).toEqual(new Set(["4799990000"]));
    expect(chaveDoTelefone("48999990000")).toBe("4899990000");
    expect(chaveDoTelefone("123")).toBeNull();
  });

  it("devolve todos os erros de uma vez, por campo", () => {
    expect(Object.keys(erros({})).sort()).toEqual(["documento", "email", "nome", "produtos", "whatsapp"]);
    const r = cadastroParceiroSchema.safeParse({ ...PF, email: "x", whatsapp: "1" });
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["email", "whatsapp"]);
    expect(cadastroParceiroSchema.safeParse({ ...PF, produtos: ["FINANCIAMENTO"] }).success).toBe(false);
  });

  it("nome não leva link nem telefone para o e-mail", () => {
    for (const nome of ["Maria", "Ganhe http://x.com agora", "Ligue 47 99999-0000", "Maria <b>Silva</b>", "www.premio-pix.com resgate"]) {
      expect(erros({ ...PF, nome }).nome).toBeTruthy();
    }
    for (const nome of ["Ana D'Ávila Sá-Neves", "J.P. Souza", "Dr. João Souza"]) {
      expect(erros({ ...PF, nome }).nome).toBeUndefined();
    }
  });
});

// ── Decisão ──

const dadosPf = conferirCadastro(PF).dados as DadosCadastro;
const dadosPj = conferirCadastro(PJ).dados as DadosCadastro;

function cadastro(p: Partial<CadastroEncontrado> = {}): CadastroEncontrado {
  return {
    id: "a",
    nome: "Maria da Silva",
    empresa: null,
    email: "maria@exemplo.com.br",
    whatsapp: "+5547999990000",
    cpfCnpj: null,
    segmento: null,
    cidade: null,
    estado: null,
    status: "novo",
    consultorId: null,
    produtosHabilitados: ["CGI"],
    produtosContratados: [],
    representanteNome: null,
    representanteCpf: null,
    atividadeIntermediacao: null,
    portalAcesso: "sem_acesso",
    portalPartnerId: null,
    createdAt: new Date("2026-12-01"),
    loginEmail: null,
    temContrato: false,
    ...p,
  };
}

describe("trava do cadastro", () => {
  it("uma chave por comando, normalizada e sempre na mesma ordem", async () => {
    const chaves = async (c: Parameters<typeof travarCadastro>[1]) => {
      const out: unknown[] = [];
      const tx = { execute: async (q: SQL) => void out.push(new PgDialect().sqlToQuery(q).params[0]) };
      await travarCadastro(tx as unknown as Parameters<typeof travarCadastro>[0], c);
      return out;
    };
    const esperado = [
      "parceiro:documento:52998224725",
      "parceiro:email:maria@exemplo.com.br",
      "parceiro:fone:4799990000",
    ];
    expect(await chaves(PF)).toEqual(esperado);
    expect(await chaves({ whatsapp: "554799990000", email: "MARIA@exemplo.com.br", documento: "52998224725" })).toEqual(
      esperado,
    );
    expect(await chaves({ email: null, whatsapp: "+351 912 345 678" })).toEqual(["parceiro:fone:+351912345678"]);
  });
});

describe("o que fazer com o cadastro encontrado", () => {
  it("ninguém: cria", () => {
    expect(decidirCadastro([], dadosPf)).toEqual({ tipo: "criar" });
  });

  it("candidato do site sem documento: completa", () => {
    expect(decidirCadastro([cadastro()], dadosPf)).toMatchObject({ tipo: "completar", alvo: { id: "a" }, outros: [] });
  });

  it("com contrato, acesso ou parceria: não mexe", () => {
    for (const p of [
      { portalAcesso: "convidado" },
      { portalAcesso: "suspenso" },
      { temContrato: true },
      { status: "ativo" },
      { status: "encerrado" },
      { produtosContratados: ["CGI"] },
    ]) {
      expect(decidirCadastro([cadastro(p)], dadosPf).tipo).toBe("existente");
    }
  });

  it("documento ou e-mail diferente: conflito, mesmo em quem já é parceiro", () => {
    for (const vinculo of [{}, { portalAcesso: "ativo" }]) {
      expect(decidirCadastro([cadastro({ ...vinculo, cpfCnpj: "11144477735" })], dadosPf)).toMatchObject({
        tipo: "conflito",
        diferencas: ["documento"],
      });
      expect(decidirCadastro([cadastro({ ...vinculo, email: "outra@exemplo.com.br" })], dadosPf)).toMatchObject({
        tipo: "conflito",
        diferencas: ["email"],
      });
    }
    // O e-mail de login também é da pessoa.
    expect(
      decidirCadastro(
        [cadastro({ portalAcesso: "ativo", email: "antigo@x.com", loginEmail: "maria@exemplo.com.br" })],
        dadosPf,
      ).tipo,
    ).toBe("existente");
  });

  it("vários candidatos: completa o mais recente e guarda os outros", () => {
    const novo = cadastro({ id: "novo" });
    const velho = cadastro({ id: "velho", createdAt: new Date("2026-11-01") });
    expect(decidirCadastro([novo, velho], dadosPf)).toMatchObject({
      tipo: "completar",
      alvo: { id: "novo" },
      outros: [{ id: "velho" }],
    });
    // O que já tem este documento ganha do mais recente.
    expect(decidirCadastro([novo, { ...velho, cpfCnpj: "529.982.247-25" }], dadosPf)).toMatchObject({
      tipo: "completar",
      alvo: { id: "velho" },
    });
  });

  it("candidato junto de um parceiro: vale o parceiro; dois parceiros: conflito", () => {
    const parceiro = cadastro({ id: "p", portalAcesso: "ativo" });
    expect(decidirCadastro([cadastro(), parceiro], dadosPf)).toMatchObject({ tipo: "existente", alvo: { id: "p" } });
    expect(decidirCadastro([parceiro, cadastro({ id: "q", temContrato: true })], dadosPf).tipo).toBe("conflito");
  });

  it("só o telefone ou o documento bater não prova quem é: vai para a equipe", () => {
    expect(decidirCadastro([cadastro({ email: null })], dadosPf)).toMatchObject({
      tipo: "conflito",
      diferencas: ["semEmail"],
    });
    expect(decidirCadastro([cadastro({ email: null, cpfCnpj: "52998224725" })], dadosPf).tipo).toBe("conflito");
    expect(decidirCadastro([cadastro({ email: null, nome: "Carlos Pereira" })], dadosPj).tipo).toBe("conflito");
  });

  it("perdido não volta sozinho", () => {
    expect(decidirCadastro([cadastro({ status: "perdido" })], dadosPf)).toMatchObject({
      tipo: "conflito",
      diferencas: ["perdido"],
    });
  });

  it("limite por IP: IPv6 conta pelo bloco /64", () => {
    expect(faixaDoIp("203.0.113.7")).toBe("203.0.113.7");
    expect(faixaDoIp("::ffff:203.0.113.7")).toBe("203.0.113.7");
    const bloco = "2001:db8:1:2::/64";
    for (const ip of ["2001:db8:1:2::1", "2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd", "2001:DB8:1:2:0:0:0:9"]) {
      expect(faixaDoIp(ip)).toBe(bloco);
    }
    expect(faixaDoIp("2001:db8::9")).toBe("2001:db8:0:0::/64");
  });

  it("nome de outra pessoa com CPF novo não vira contrato errado", () => {
    expect(decidirCadastro([cadastro({ nome: "Imobiliária Centro" })], dadosPf)).toMatchObject({
      tipo: "conflito",
      diferencas: ["nome"],
    });
    for (const nome of ["Maria", "MARIA S.", "maria silva"]) {
      expect(decidirCadastro([cadastro({ nome })], dadosPf).tipo).toBe("completar");
    }
    // Na empresa o contrato sai na razão social: nome de contato diferente passa.
    expect(
      decidirCadastro([cadastro({ nome: "Imobiliária Centro", email: "joao@exemplo.com.br" })], dadosPj).tipo,
    ).toBe("completar");
  });

  it("completar nunca troca o que já estava preenchido", () => {
    const { set, diferentes } = camposParaCompletar(
      cadastro({
        nome: "Joana Lima",
        email: null,
        whatsapp: "+5548988887777",
        empresa: "Outra Razão Ltda",
        segmento: "corretor",
        cidade: "Blumenau",
        representanteNome: "Pessoa Diferente",
      }),
      { ...dadosPj, segmento: "imobiliaria", cidade: "Itajaí", estado: "SC" },
    );
    expect(Object.keys(set).sort()).toEqual(["atividadeIntermediacao", "cpfCnpj", "email"]);
    expect(diferentes).toHaveLength(4);
  });

  it("completar preenche o que falta e o sobrenome", () => {
    const { set } = camposParaCompletar(cadastro({ nome: "Maria" }), {
      ...dadosPf,
      cidade: "Blumenau",
      estado: "SC",
      segmento: "corretor",
    });
    expect(set).toEqual({
      nome: "Maria da Silva",
      cpfCnpj: "52998224725",
      cidade: "Blumenau",
      estado: "SC",
      segmento: "corretor",
    });
  });
});
