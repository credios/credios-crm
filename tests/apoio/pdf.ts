import { decodePDFRawStream, PDFArray, PDFDict, PDFName, type PDFPage, PDFRawStream, PDFString } from "pdf-lib";

const conteudo = (s: unknown) => Buffer.from(decodePDFRawStream(s as PDFRawStream).decode()).toString("latin1");

/** Texto da página: cada `<hex> Tj` traduzido pela tabela ToUnicode da fonte em uso. */
export function textoDaPagina(page: PDFPage): string {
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

/** Endereços clicáveis da página, na ordem. */
export const links = (page: PDFPage) =>
  (page.node.Annots()?.asArray() ?? []).map((ref) =>
    page.doc.context.lookup(ref, PDFDict).lookup(PDFName.of("A"), PDFDict).lookup(PDFName.of("URI"), PDFString).asString(),
  );
