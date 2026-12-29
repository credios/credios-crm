import { describe, expect, it } from "vitest";

import { CHAVES_CONHECIDAS, DONO_CONJUGE, listaDocumentos, listaInicial, type PerfilDocs } from "@/lib/documentos/lista";

const pf = (o: Partial<PerfilDocs> = {}): PerfilDocs => ({
  estadoCivil: "Solteiro(a)",
  conjugeCompoeRenda: false,
  ocupacao: "Autônomo",
  tipoPessoa: "Pessoa Física",
  situacaoImovel: "Quitado",
  tipoImovel: "Casa",
  imovelTitular: "proprio",
  ...o,
});
const chaves = (p: PerfilDocs) => listaInicial(p).map((i) => i.key);
const fase = (p: PerfilDocs, k: string) => listaDocumentos(p).find((i) => i.key === k)?.fase;
const BASE = ["identidade", "irpf", "extratos_bancarios", "matricula", "iptu"];

describe("lista inicial por perfil (owner, 25/12/2026)", () => {
  it("autônomo solteiro: só a base de 5", () => {
    expect(chaves(pf())).toEqual(BASE);
  });

  it.each([
    ["CLT", "holerites"],
    ["Servidor Público", "contracheques"],
    ["Funcionário Público", "contracheques"],
    ["Aposentado", "benefício"],
  ])("%s: + 3 comprovantes de renda", (ocupacao, nome) => {
    const itens = listaInicial(pf({ ocupacao }));
    expect(itens.map((i) => i.key).sort()).toEqual([...BASE, "holerites"].sort());
    expect(itens.find((i) => i.key === "holerites")!.rotulo).toContain(nome);
  });

  it("empresário: contrato social e extratos PJ já; faturamento depois; balanço, DRE e balancete ajudam", () => {
    const p = pf({ ocupacao: "Empresário" });
    expect(chaves(p)).toEqual(expect.arrayContaining([...BASE, "contrato_social", "extrato_pj"]));
    expect(chaves(p)).toHaveLength(7);
    expect(fase(p, "declaracao_faturamento")).toBe("depois");
    expect(fase(p, "balanco_dre")).toBe("ajuda");
    expect(fase(p, "balancete")).toBe("ajuda");
  });

  it("empresa que pede o crédito: faturamento já entra no começo, sem extrato pessoal", () => {
    const p = pf({ tipoPessoa: "Pessoa Jurídica", ocupacao: "Empresário", estadoCivil: "Casado(a)" });
    expect(chaves(p)).toEqual(expect.arrayContaining(["declaracao_faturamento", "conjuge_identidade"]));
    expect(chaves(p)).not.toContain("extratos_bancarios");
  });

  it("casado: + RG do cônjuge; compõe renda: + IR, extratos e comprovante do cônjuge", () => {
    expect(chaves(pf({ estadoCivil: "Casado(a)" }))).toContain("conjuge_identidade");
    const c = chaves(pf({ estadoCivil: "União Estável", conjugeCompoeRenda: true, conjugeOcupacao: "CLT" }));
    expect(c).toEqual(expect.arrayContaining(["conjuge_irpf", "conjuge_extratos", "conjuge_holerites"]));
  });

  it("imóvel financiado, terreno, de familiar e de empresa", () => {
    expect(chaves(pf({ situacaoImovel: "Financiado" }))).toContain("saldo_devedor");
    expect(chaves(pf({ saldoDevedorCentavos: 100 }))).toContain("saldo_devedor");
    expect(chaves(pf({ tipoImovel: "Terreno" }))).toContain("quitacao_loteadora");
    expect(chaves(pf({ imovelTitular: "familiar" }))).toContain("proprietario_identidade");
    expect(chaves(pf({ imovelTitular: "empresa_holding" }))).toContain("proprietaria_contrato_social");
  });

  it("imóvel do marido ou da esposa: o RG dessa pessoa é pedido uma vez só", () => {
    const p = pf({ estadoCivil: "Casado(a)", imovelTitular: "familiar", titularidadeNaConversa: DONO_CONJUGE });
    expect(chaves(p)).toContain("conjuge_identidade");
    expect(chaves(p)).not.toContain("proprietario_identidade");
    // Dono é outro familiar: continuam os dois. Sem cônjuge na lista: o do dono fica.
    expect(chaves({ ...p, titularidadeNaConversa: "no nome de outra pessoa" })).toContain("proprietario_identidade");
    expect(chaves({ ...p, estadoCivil: null })).toContain("proprietario_identidade");
  });

  it("empresário com imóvel em empresa: avisa que o segundo contrato social só vale se for outra empresa", () => {
    const rotulo = (o: Partial<PerfilDocs>) =>
      listaInicial(pf({ imovelTitular: "empresa_holding", ...o })).find((i) => i.key === "proprietaria_contrato_social")!.rotulo;
    expect(rotulo({ ocupacao: "Empresário" })).toMatch(/\(se for outra\)$/);
    expect(rotulo({ ocupacao: "Autônomo" })).not.toMatch(/se for outra/);
  });

  it("certidões, comprovante de residência e fotos nunca estão na lista inicial", () => {
    for (const estadoCivil of ["Solteiro(a)", "Casado(a)", "União Estável", "Divorciado(a)", "Viúvo(a)", null]) {
      for (const ocupacao of ["CLT", "Empresário", null]) {
        const c = chaves(pf({ estadoCivil, ocupacao }));
        expect(c.filter((k) => /certidao|residencia|fotos/.test(k))).toEqual([]);
        expect(c.length).toBeLessThanOrEqual(9);
      }
    }
  });
});

describe("certidão pelo estado civil", () => {
  const certidao = (estadoCivil: string | null) =>
    listaDocumentos(pf({ estadoCivil })).find((i) => i.categoria === "estado_civil");
  it.each([
    ["Solteiro(a)", "certidao_nascimento", /nascimento/],
    ["Casado(a)", "certidao_casamento", /casamento/],
    ["União Estável", "certidao_casamento", /união estável/],
    ["Divorciado(a)", "certidao_averbada", /divórcio averbado/],
    ["Viúvo(a)", "certidao_averbada", /anotação do óbito/],
  ])("%s", (estado, key, rotulo) => {
    const c = certidao(estado)!;
    expect(c).toMatchObject({ key, fase: "depois" });
    expect(c.rotulo).toMatch(rotulo);
  });
  it("sem estado civil: não adivinha", () => {
    expect(certidao(null)).toBeUndefined();
  });
});

it("toda chave usada é conhecida, sem repetição, e comprovante de residência vale para todos", () => {
  for (const estadoCivil of ["Solteiro(a)", "Casado(a)", "Viúvo(a)"]) {
    for (const ocupacao of ["CLT", "Empresário", "Aposentado", null]) {
      for (const conjugeOcupacao of ["CLT", "Empresário", "Aposentado", "Autônomo", null]) {
        for (const imovelTitular of ["proprio", "familiar", "empresa_holding", null]) {
          const itens = listaDocumentos(
            pf({ estadoCivil, ocupacao, conjugeOcupacao, conjugeCompoeRenda: true, imovelTitular, tipoImovel: "Terreno" }),
          );
          const ks = itens.map((i) => i.key);
          expect(new Set(ks).size).toBe(ks.length);
          // O telefone e o e-mail do cônjuge se escrevem: a chave não aceita arquivo.
          for (const i of itens.filter((x) => !x.dado)) for (const k of [i.key, ...(i.aceita ?? [])]) expect(CHAVES_CONHECIDAS.has(k)).toBe(true);
          expect(ks).toContain("comprovante_residencia");
          expect(itens.at(-1)).toMatchObject({ key: "fotos_imovel", maxArquivos: 10 });
        }
      }
    }
  }
});
