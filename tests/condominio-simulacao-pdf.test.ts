import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, type PDFPage, PDFRawStream, PDFString } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { linhaEscolhida, simularCondominio, TAXAS_PADRAO_CONDOMINIO } from "@/lib/condominio/simulacao";
import { nomeArquivoSimulacaoCondominio, renderSimulacaoCondominioLinkPdf } from "@/lib/condominio/simulacao-pdf";
import { DEPENDE, dinheiro, DOCS_APROVACAO, DOCS_ASSINATURA, porcento, SEM_IOF, textoDaAta } from "@/lib/condominio/textos";

const URL_PAGINA = "https://crm.credios.com.br/condominio/TESTEvalido0000000000a?v=500000&c=60&p=24&u=84";
const pagina = {
  condominio: { nome: "Condomínio Residencial Jardim das Flores", cnpj: "11222333000181", finalidade: "Fachada e pintura" },
  condicoes: { prazos: TAXAS_PADRAO_CONDOMINIO },
  validaAte: "2027-02-26",
  contato: { nome: "Rodrigo", numero: "5547933852630" },
};
const escolha = { valor: 500_000, carencia: 60 as const, meses: 24, unidades: 84 };

const conteudo = (s: unknown) => Buffer.from(decodePDFRawStream(s as PDFRawStream).decode()).toString("latin1");

/** Texto da página: cada `<hex> Tj` traduzido pela tabela ToUnicode da fonte em uso. */
function textoDaPagina(page: PDFPage): string {
  const { context } = page.doc;
  const fontes = page.node.Resources()!.lookup(PDFName.of("Font"), PDFDict);
  const tabelas = new Map<string, Map<string, string>>();
  for (const [nome] of fontes.entries()) {
    const cmap = conteudo(fontes.lookup(nome, PDFDict).lookup(PDFName.of("ToUnicode")));
    const tabela = new Map<string, string>();
    for (const [, glifo, letra] of cmap.matchAll(/<([0-9A-F]{4})> <([0-9A-F]+)>/gi)) {
      tabela.set(glifo!.toUpperCase(), Buffer.from(letra!, "hex").swap16().toString("utf16le"));
    }
    tabelas.set(nome.toString(), tabela);
  }
  const partes = page.node.Contents() as PDFArray;
  const comandos = partes.asArray().map((ref) => conteudo(context.lookup(ref))).join("\n");
  let tabela = new Map<string, string>();
  let texto = "";
  for (const [, fonte, hex] of comandos.matchAll(/(\/\S+) [\d.]+ Tf|<([0-9A-F]+)> Tj/gi)) {
    if (fonte) tabela = tabelas.get(fonte)!;
    else texto += `${hex!.match(/.{4}/g)!.map((g) => tabela.get(g.toUpperCase()) ?? "?").join("")} `;
  }
  return texto.replace(/\s+/g, " ");
}

const links = (page: PDFPage) =>
  (page.node.Annots()?.asArray() ?? []).map((ref) =>
    page.doc.context.lookup(ref, PDFDict).lookup(PDFName.of("A"), PDFDict).lookup(PDFName.of("URI"), PDFString).asString(),
  );

async function abrir(d: Parameters<typeof renderSimulacaoCondominioLinkPdf>[0]) {
  const paginas = (await PDFDocument.load(await renderSimulacaoCondominioLinkPdf(d))).getPages();
  return { paginas, textos: paginas.map(textoDaPagina) };
}

describe("PDF da simulação do condomínio", () => {
  it("página 1: os números do motor, a validade e a explicação do IOF", async () => {
    const { paginas, textos } = await abrir({ pagina, escolha, url: URL_PAGINA });
    const [simulacao] = textos;
    const l = linhaEscolhida(escolha, pagina.condicoes);
    expect(paginas).toHaveLength(2);
    expect(simulacao).toContain("Condomínio Residencial Jardim das Flores");
    expect(simulacao).toContain("CNPJ 11.222.333/0001-81");
    expect(simulacao).toContain(`24 parcelas de ${dinheiro(l.parcela)}`);
    expect(simulacao).toContain(`Total das parcelas ${dinheiro(l.total)}`);
    expect(simulacao).toContain(`Total de ${dinheiro(l.total)}`);
    expect(simulacao).toContain(`Em média, ${dinheiro(Math.round(l.porUnidade!))} por unidade ao mês`);
    expect(simulacao).toContain("Proposta válida até 26/02/2027 (60 dias)");
    expect(simulacao).toContain("60 dias depois da liberação");
    expect(simulacao).toContain(SEM_IOF);
  });

  it("tabela: uma linha por prazo, com centavos, igual ao motor", async () => {
    const { textos } = await abrir({ pagina, escolha, url: URL_PAGINA });
    const numero = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
    for (const l of simularCondominio(escolha, pagina.condicoes)) {
      expect(textos[0]).toContain(
        `${l.meses} meses ${porcento(l.taxaAm)} ${numero(l.parcela)} ${numero(l.total)} ${porcento(l.taxaAa)}`,
      );
    }
  });

  it("página 2: documentos, ata com os mesmos números, contato e link da página", async () => {
    const { paginas, textos } = await abrir({ pagina, escolha, url: URL_PAGINA });
    for (const doc of [...DOCS_APROVACAO, ...DOCS_ASSINATURA]) {
      expect(textos[1]).toContain(doc.nome);
      expect(textos[1]).toContain(doc.detalhe);
    }
    const linha = linhaEscolhida(escolha, pagina.condicoes);
    for (const p of textoDaAta({ ...pagina.condominio, escolha, linha })) expect(textos[1]).toContain(p);
    expect(textos[1]).toContain(DEPENDE);
    expect(textos[1]).toContain("Fale com Rodrigo.");
    expect(textos[1]).toContain("crm.credios.com.br/condominio/TESTEvalido0000000000a");
    expect(links(paginas[1]!)).toEqual(["https://wa.me/5547933852630", URL_PAGINA]);
  });

  it("nome de 90 letras sai inteiro; sem CNPJ, unidades ou consultor nada fica vazio", async () => {
    const nome = "Condomínio Residencial e Comercial Parque das Palmeiras Imperiais do Vale do Itajaí Bloco B";
    const { paginas, textos } = await abrir({
      pagina: {
        ...pagina,
        condominio: { nome, cnpj: null, finalidade: null },
        contato: { nome: null, numero: "554720171026" },
      },
      escolha: { ...escolha, unidades: null },
      url: URL_PAGINA,
    });
    expect(paginas).toHaveLength(2);
    expect(textos[0]).toContain(nome);
    expect(textos[0]).not.toMatch(/CNPJ|unidade|null|undefined|NaN/);
    expect(textos[1]).toContain("Fale com a Credios.");
    expect(textos[1]).not.toMatch(/null|undefined|NaN/);
  });

  it("continua em 2 páginas com 10 prazos e, com 1 só, dispensa a tabela", async () => {
    const dez = [6, 10, 12, 18, 24, 30, 36, 48, 60, 90].map((meses) => ({ meses, taxaAm: 2.5 }));
    const muitos = await abrir({ pagina: { ...pagina, condicoes: { prazos: dez } }, escolha, url: URL_PAGINA });
    expect(muitos.paginas).toHaveLength(2);
    expect(muitos.textos[0]).toContain("90 meses");
    const um = await abrir({
      pagina: { ...pagina, condicoes: { prazos: [{ meses: 24, taxaAm: 2.5 }] } },
      escolha,
      url: URL_PAGINA,
    });
    expect(um.textos[0]).toContain("24 parcelas de");
    expect(um.textos[0]).not.toContain("Todos os prazos");
  });

  it("nunca cita quem financia, banco, isenção nem promete aprovação", async () => {
    const { textos } = await abrir({ pagina, escolha, url: URL_PAGINA });
    // "Extratos bancários" é o documento; nenhum outro uso de banco.
    expect(textos.join(" ").replace("Extratos bancários", "")).not.toMatch(
      /musashi|fidc|\bfundos?\b|financiador|\bbancos?\b|melhor (proposta|taxa)|garantid|isent|empr[ée]stimo/i,
    );
  });

  it("nome do arquivo legível e sem acento", () => {
    expect(nomeArquivoSimulacaoCondominio("Edifício São João II", 24)).toBe("Simulacao_Credios_Edificio_Sao_Joao_II_24_meses.pdf");
    expect(nomeArquivoSimulacaoCondominio('"; x', 6)).toBe("Simulacao_Credios_x_6_meses.pdf");
    expect(nomeArquivoSimulacaoCondominio("東京", 6)).toBe("Simulacao_Credios_Condominio_6_meses.pdf");
  });
});
