import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  dataExtenso,
  mesclarContrato,
  nomeContratual,
  percentual,
  percentualExtenso,
} from "@/lib/portal-parceiro/contrato/mescla";
import {
  CONTRATO_MODELO_V3,
  CONTRATO_MODELO_V4,
  CONTRATO_MODELO_V5,
  CONTRATO_MODELO_VIGENTE,
  modeloVigente,
  montarModeloV7,
  VERSAO_MODELO,
} from "@/lib/portal-parceiro/contrato/modelo";
import { buildSignedPdf, renderContractPdf } from "@/lib/portal-parceiro/contrato/pdf";
import {
  gerarCodigoVerificacao,
  gerarOtp,
  hashIgual,
  hashToken,
  normalizarCodigoVerificacao,
  sha256Hex,
} from "@/lib/portal-parceiro/tokens";

const PF = {
  nome: "Maria da Silva",
  empresa: null,
  cpfCnpj: "52998224725",
  email: "maria@exemplo.com.br",
  whatsapp: "+5547999990000",
  comissaoPadraoBps: null,
};

describe("mescla do contrato vigente", () => {
  const html = mesclarContrato(CONTRATO_MODELO_VIGENTE, PF, new Date("2026-10-13T15:00:00Z"));

  it("não deixa nenhum campo {{...}} sem preencher", () => {
    expect(html).not.toMatch(/\{\{/);
  });

  it("cobre os dois produtos com as comissões combinadas", () => {
    expect(html).toContain("crédito com garantia de imóvel");
    expect(html).toContain("crédito para condomínio");
    // CGI: padrão 3,00% sobre o líquido liberado, em até 10 dias úteis da liberação
    expect(html).toContain("3,00% (três vírgula zero zero por cento) sobre o valor líquido liberado ao cliente");
    expect(html).toContain("pago em até 10 dias úteis após a liberação");
    // Condomínio: 3% fixo, de uma vez, sobre o total contratado, 10 dias corridos
    // da assinatura do contrato de crédito, mesmo com liberação em parcelas
    expect(html).toContain("3,00% (três vírgula zero zero por cento) sobre o valor líquido total contratado");
    expect(html).toContain("pago de uma só vez em até 10 dias corridos após a assinatura do contrato de crédito");
    expect(html).toContain("ainda que o crédito seja liberado em parcelas");
    // devolução/compensação no condomínio (regra da v4 preservada)
    expect(html).toContain("você devolve a comissão ou ela é descontada das próximas");
    expect(html).toContain("a diferença é devolvida ou descontada");
  });

  it("usa o percentual próprio do parceiro no CGI, sem mexer no de condomínio", () => {
    const h = mesclarContrato(CONTRATO_MODELO_VIGENTE, { ...PF, comissaoPadraoBps: 250 }, new Date());
    expect(h).toContain("2,50% (dois vírgula cinco zero por cento) sobre o valor líquido liberado ao cliente");
    expect(h).toContain("3,00% (três vírgula zero zero por cento) sobre o valor líquido total contratado");
  });

  it("o resumo mostra os mesmos números das cláusulas (nunca divergem)", () => {
    // Resumo e cláusula vêm dos mesmos campos — se um dia alguém escrever um
    // número fixo no resumo, este teste pega a divergência.
    const h = mesclarContrato(CONTRATO_MODELO_VIGENTE, { ...PF, comissaoPadraoBps: 250 }, new Date());
    const resumo = h.split("<h2>Resumo</h2>")[1].split("<h2>1.")[0];
    expect(resumo).toContain("2,50% do valor líquido liberado");
    expect(resumo).toContain("3,00% do valor líquido contratado");
    expect(resumo).toContain("até 10 dias úteis após a liberação");
    expect(resumo).toContain("até 10 dias corridos após a assinatura do contrato de crédito");
    expect(resumo).toContain("sem multa");
  });

  it("qualifica as partes e data por extenso em Brasília", () => {
    expect(html).toContain("Maria da Silva, inscrito(a) no CPF/CNPJ sob nº 529.982.247-25");
    expect(html).toContain("Blumenau/SC, 13 de outubro de 2026.");
    expect(html).not.toContain("neste ato representada por Maria");
  });

  it("PJ: a empresa é a parte e a pessoa assina como representante", () => {
    const pj = { ...PF, empresa: "Imobiliária Exemplo Ltda", cpfCnpj: "11222333000181" };
    const h = mesclarContrato(CONTRATO_MODELO_VIGENTE, pj, new Date());
    expect(h).toContain("Imobiliária Exemplo Ltda, inscrito(a) no CPF/CNPJ sob nº 11.222.333/0001-81, neste ato representada por Maria da Silva");
    // representante informado, com CPF, substitui a pessoa do cadastro
    const h2 = mesclarContrato(
      CONTRATO_MODELO_VIGENTE,
      { ...pj, representanteNome: "João Souza", representanteCpf: "52998224725" },
      new Date(),
    );
    expect(h2).toContain("neste ato representada por João Souza, CPF 529.982.247-25");
    expect(h2).toContain("declara, sob as penas da lei, ser seu representante legal");
    expect(nomeContratual(pj)).toBe("Imobiliária Exemplo Ltda");
  });

  it("PJ com CNPJ alfanumérico (Receita, jul/2026) continua sendo PJ", () => {
    // Regressão: a mescla tirava "tudo que não é dígito" — o CNPJ perdia as
    // letras, virava 9 caracteres e o contrato saía em nome da PESSOA, com um
    // número de documento inexistente.
    const pj = {
      ...PF,
      empresa: "Nova Empresa Ltda",
      cpfCnpj: "12ABC34501DE35",
      representanteNome: "João Souza",
      representanteCpf: "52998224725",
    };
    const h = mesclarContrato(CONTRATO_MODELO_VIGENTE, pj, new Date());
    expect(h).toContain("Nova Empresa Ltda");
    expect(h).toContain("12.ABC.345/01DE-35");
    expect(h).toContain("representada por João Souza, CPF 529.982.247-25");
    expect(h).not.toContain("123450135");
    expect(nomeContratual(pj)).toBe("Nova Empresa Ltda");
    // aceita o documento já mascarado, como vem de alguns cadastros
    expect(nomeContratual({ ...pj, cpfCnpj: "12.ABC.345/01DE-35" })).toBe("Nova Empresa Ltda");
  });

  it("escapa HTML vindo do cadastro", () => {
    const h = mesclarContrato(CONTRATO_MODELO_VIGENTE, { ...PF, nome: "<script>x</script>" }, new Date());
    expect(h).not.toContain("<script>");
  });
});

describe("versões do modelo", () => {
  it("a vigente é a 7 (montada por produto); a 3, a 4 e a 5 continuam intactas", () => {
    expect(VERSAO_MODELO).toBe(7);
    expect(modeloVigente(["CGI", "CONDOMINIO"])).toBe(montarModeloV7(["CGI", "CONDOMINIO"]));
    expect(CONTRATO_MODELO_VIGENTE).toBe(CONTRATO_MODELO_V5);
    expect(CONTRATO_MODELO_V3).toContain("sobre o valor líquido do crédito liberado ao condomínio");
    expect(CONTRATO_MODELO_V3).not.toContain("paga de uma única vez");
    expect(CONTRATO_MODELO_V4).toContain("o PARCEIRO faz jus a comissão fixa de <strong>{{comissao.condominio}}%");
    expect(CONTRATO_MODELO_V4).toContain("paga de uma única vez");
  });

  it("a v5 é mais curta e sem frases quilométricas", () => {
    const palavras = (t: string) =>
      t.replace(/<[^>]+>/g, " ").replace(/\{\{[^}]+\}\}/g, "X").split(/\s+/).filter(Boolean).length;
    expect(palavras(CONTRATO_MODELO_V5)).toBeLessThan(palavras(CONTRATO_MODELO_V4) * 0.85);
    const frases = CONTRATO_MODELO_V5.replace(/<[^>]+>/g, " ")
      .split(/(?<=[.;:])\s/)
      .map((f) => f.trim().split(/\s+/).length);
    expect(Math.max(...frases)).toBeLessThanOrEqual(40);
  });

  it("a v5 só usa as tags que o gerador de PDF entende", () => {
    const tags = new Set([...CONTRATO_MODELO_V5.matchAll(/<\/?([a-z0-9]+)/g)].map((m) => m[1]));
    for (const t of tags) expect(["h1", "h2", "p", "strong"]).toContain(t);
  });
});

describe("helpers", () => {
  it("percentual e extenso", () => {
    expect(percentual(300)).toBe("3,00");
    expect(percentualExtenso("1,50")).toBe("um vírgula cinco zero por cento");
  });

  it("dataExtenso respeita o fuso de Brasília na virada do dia", () => {
    // 02:00 UTC do dia 14 ainda é dia 13 em Brasília
    expect(dataExtenso(new Date("2026-10-14T02:00:00Z"))).toBe("13 de outubro de 2026");
  });

  it("código de verificação, OTP e comparação de hash", () => {
    expect(gerarCodigoVerificacao()).toMatch(/^CRD-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const { otp, hash } = gerarOtp();
    expect(otp).toMatch(/^\d{6}$/);
    expect(hashIgual(hashToken(otp), hash)).toBe(true);
    expect(hashIgual(hashToken("000000x"), hash)).toBe(false);
    expect(hashIgual("abc", hash)).toBe(false);
  });
});

describe("código de verificação digitado", () => {
  it("aceita como a pessoa digita e devolve o formato impresso", () => {
    expect(normalizarCodigoVerificacao("CRD-ABCD-EF23")).toBe("CRD-ABCD-EF23");
    expect(normalizarCodigoVerificacao("crd abcd ef23")).toBe("CRD-ABCD-EF23");
    expect(normalizarCodigoVerificacao("CRDABCDEF23")).toBe("CRD-ABCD-EF23");
    expect(normalizarCodigoVerificacao(" crd-abcd-ef23 ")).toBe("CRD-ABCD-EF23");
  });
  it("recusa o que não é código de contrato", () => {
    expect(normalizarCodigoVerificacao("ABCD-EF23")).toBeNull();
    expect(normalizarCodigoVerificacao("CRD-ABC-EF23")).toBeNull();
    expect(normalizarCodigoVerificacao("")).toBeNull();
  });
  it("todo código gerado já sai no formato normalizado", () => {
    for (let i = 0; i < 50; i++) {
      const c = gerarCodigoVerificacao();
      expect(normalizarCodigoVerificacao(c)).toBe(c);
    }
  });
});

describe("PDF do contrato", () => {
  it("a v7 vigente gera PDF nos três casos", async () => {
    for (const produtos of [["CGI"], ["CONDOMINIO"], ["CGI", "CONDOMINIO"]]) {
      const html = mesclarContrato(modeloVigente(produtos), { ...PF, produtos }, new Date());
      const pdf = await PDFDocument.load(await renderContractPdf(html, { verifyCode: "CRD-TEST-0007" }));
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
    }
  });

  it("gera o original e a via final com manifesto; o hash confere", async () => {
    const html = mesclarContrato(CONTRATO_MODELO_VIGENTE, PF, new Date("2026-10-13T15:00:00Z"));
    const original = await renderContractPdf(html, { verifyCode: "CRD-TEST-0001" });
    const paginasOriginal = (await PDFDocument.load(original)).getPageCount();
    expect(paginasOriginal).toBeGreaterThanOrEqual(2);

    const assinadoEm = new Date("2026-10-13T16:00:00Z");
    const { pdf, hash } = await buildSignedPdf({
      unsignedPdf: original,
      signers: [
        { role: "PARCEIRO(A)", name: PF.nome, document: "529.982.247-25", email: PF.email, signedAt: assinadoEm, verification: "Sessão + código por e-mail" },
        { role: "CREDIOS (CONTRATADA)", name: "Gabriel Meirelles", document: "55.986.282/0001-30", email: "admin@credios.com.br", signedAt: new Date("2026-10-13T17:00:00Z"), verification: "Admin com TOTP" },
      ],
      events: [
        { event: "GENERATED", createdAt: new Date("2026-10-13T15:00:00Z") },
        { event: "OTP_VERIFIED", createdAt: assinadoEm, ip: "200.1.2.3", userAgent: "Mozilla/5.0" },
        { event: "SIGNED", createdAt: assinadoEm, ip: "200.1.2.3", userAgent: "Mozilla/5.0" },
        { event: "ADMIN_SIGNED", createdAt: new Date("2026-10-13T17:00:00Z"), ip: "200.9.9.9", userAgent: "Mozilla/5.0" },
      ],
      verifyCode: "CRD-TEST-0001",
      verifyUrl: "https://crm.credios.com.br/portal-parceiro/verificar/CRD-TEST-0001",
    });

    expect(hash).toBe(sha256Hex(pdf));
    // a via final ganha a(s) página(s) de manifesto
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(paginasOriginal);
  });
});
