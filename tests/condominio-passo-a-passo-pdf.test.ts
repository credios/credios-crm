import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

import { nomeArquivoPassoAPasso, type PassoAPasso, renderPassoAPassoPdf } from "@/lib/condominio/passo-a-passo-pdf";
import { DEPENDE, DOCS_APROVACAO, DOCS_ASSINATURA, SOBRE_A_ASSEMBLEIA } from "@/lib/condominio/textos";

// Guarda o que é escrito no PDF (a fonte embutida não deixa ler o texto do arquivo).
const { escrito } = vi.hoisted(() => ({ escrito: [] as { t: string; size: number }[] }));
vi.mock("@/lib/simulador/pdf-credios", async (original) => {
  const m = await original<typeof import("@/lib/simulador/pdf-credios")>();
  return {
    ...m,
    text: (...a: Parameters<typeof m.text>) => {
      escrito.push({ t: a[1], size: a[4].size });
      return m.text(...a);
    },
    paragrafo: (...a: Parameters<typeof m.paragrafo>) => {
      escrito.push({ t: a[1], size: a[5].size });
      return m.paragrafo(...a);
    },
  };
});

const CONSULTOR = { nome: "Rodrigo", numero: "5547999990000" };
const GERAL = { nome: null, numero: "554720171026" };
const LINK = "https://exemplo.test/condominio/abc";
const NOME_LONGO = "Condomínio Residencial e Comercial Parque das Palmeiras Imperiais do Vale do Itajaí Bloco A";

const CASOS: [string, PassoAPasso][] = [
  ["nome curto, com link", { nome: "Edifício Aurora", contato: CONSULTOR, linkSimulacao: LINK }],
  ["nome curto, sem consultor nem link", { nome: "Edifício Aurora", contato: GERAL, linkSimulacao: null }],
  ["nome de 90 letras, com link", { nome: NOME_LONGO, contato: CONSULTOR, linkSimulacao: LINK }],
  ["nome de 90 letras em maiúsculas, sem consultor", { nome: NOME_LONGO.toUpperCase(), contato: GERAL, linkSimulacao: LINK }],
];

async function gerar(p: PassoAPasso) {
  escrito.length = 0;
  const doc = await PDFDocument.load(await renderPassoAPassoPdf(p));
  const annots = doc.getPage(0).node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  const urls = (annots?.asArray() ?? []).map((ref) =>
    doc.context.lookup(ref, PDFDict).lookup(PDFName.of("A"), PDFDict).lookup(PDFName.of("URI"), PDFString).asString(),
  );
  return { doc, urls, texto: escrito.map((e) => e.t.trim()).join(" ").replace(/\s+/g, " ") };
}

describe("passo a passo do condomínio em PDF", () => {
  it.each(CASOS)("%s: uma página que cabe no A4, com letra legível", async (_, p) => {
    const { doc, texto } = await gerar(p);
    expect(doc.getPageCount()).toBe(1);
    // Impressa no A4 (818 pt de altura útil), a menor letra continua com 10,5 pt.
    const escala = 818 / doc.getPage(0).getHeight();
    expect(Math.min(...escrito.map((e) => e.size)) * Math.min(escala, 1)).toBeGreaterThan(10.45);
    expect(texto).toContain(p.nome);
  });

  it.each(CASOS)("%s: os 6 documentos e os avisos, sem termo proibido", async (_, p) => {
    const { texto } = await gerar(p);
    const docs = [...DOCS_APROVACAO, ...DOCS_ASSINATURA];
    expect(docs).toHaveLength(6);
    for (const d of docs) {
      expect(texto).toContain(d.nome);
      expect(texto).toContain(d.detalhe);
    }
    expect(texto).toContain(DEPENDE);
    expect(texto).toContain(SOBRE_A_ASSEMBLEIA);
    // "Extratos bancários" é o documento; nenhum outro uso de banco.
    expect(texto.replace("Extratos bancários", "")).not.toMatch(
      /musashi|fidc|\bfundos?\b|financiador|\bbancos?\b|melhor (proposta|taxa)|garantid|sem risco|isent|\biof\b|empréstimo/i,
    );
  });

  it("WhatsApp de quem atende e simulação tocáveis", async () => {
    const { texto, urls } = await gerar(CASOS[0]![1]);
    expect(texto).toContain("Fale com Rodrigo, da Credios");
    expect(texto).toContain("(47) 99999-0000");
    expect(texto).toContain("Simule o valor e as parcelas");
    expect(urls).toHaveLength(2);
    expect(decodeURIComponent(urls[0]!)).toBe(
      "https://wa.me/5547999990000?text=Olá! Quero enviar os documentos do Edifício Aurora.",
    );
    expect(urls[1]).toBe(LINK);
  });

  it("sem consultor vale o número geral; sem link não fala em simulação", async () => {
    const { texto, urls } = await gerar(CASOS[1]![1]);
    expect(texto).toContain("Fale com a Credios");
    expect(texto).toContain("(47) 2017-1026");
    expect(texto).not.toContain("Simule");
    expect(urls).toHaveLength(1);
  });

  it("nome do arquivo legível e sem acento", () => {
    expect(nomeArquivoPassoAPasso("Edifício São João")).toBe("Passo_a_passo_Credios_Edificio_Sao_Joao.pdf");
    expect(nomeArquivoPassoAPasso("“ ”")).toBe("Passo_a_passo_Credios_Condominio.pdf");
    expect(nomeArquivoPassoAPasso(NOME_LONGO)).toBe(
      "Passo_a_passo_Credios_Condominio_Residencial_e_Comercial_Parque_das_Palmeiras.pdf",
    );
  });
});
