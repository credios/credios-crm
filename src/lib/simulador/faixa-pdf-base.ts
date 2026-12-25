import fs from "fs";
import path from "path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, PDFName, type PDFPage, PDFString, type RGB, StandardFonts } from "pdf-lib";

import { reais } from "./faixa-texto";
import { ansi, C, caixa, carregarLogo, type Ctx, hex, largura, linha, paragrafo, quebra, text } from "./pdf-credios";

// ═══════════════════════════════════════════════════════════
// Formato e peças de desenho da simulação de CGI (faixa-pdf.ts).
//
// Feito para o celular: quase todo cliente abre pelo WhatsApp do telefone,
// onde o PDF é encaixado na largura da tela. A página tem 480 pt de largura
// (o A4 tem 595), então o mesmo corpo aparece 24% maior; a altura acompanha
// o conteúdo e nunca fica abaixo da proporção do A4, para imprimir bem.
//
// Aqui o texto é posicionado pela LINHA DE BASE (as primitivas do
// pdf-credios medem pelo topo): é o que alinha corpos diferentes na mesma
// linha. Nenhum texto abaixo de 10,5 pt.
// ═══════════════════════════════════════════════════════════

export const W = 480;
export const M = 32;
export const LARGURA = W - M * 2;
/** Bordas direitas das duas colunas de valores: menor taxa e maior taxa. */
export const COL_MENOR = M + 262;
export const COL_MAIOR = M + LARGURA;

const ALTURA_MINIMA = Math.round(W * Math.SQRT2);
/** Altura da folha de rascunho: o conteúdo é desenhado e depois a sobra sai. */
const ALTURA_RASCUNHO = 1600;
const CORPO_MINIMO = 10.5;

export const COR = {
  tinta: C.black,
  apoio: hex("#4B5563"),
  azul: C.primary,
  azulClaro: C.lightBlue,
  branco: C.white,
  sobreAzul: hex("#DCE6FD"),
  fio: hex("#E1E5EC"),
};

type Fontes = { font: PDFFont; bold: PDFFont };
type Link = { x: number; yTop: number; w: number; h: number; url: string };

export type Folha = {
  /** Algarismos proporcionais, para texto e números grandes. */
  ctx: Ctx;
  /** Algarismos de largura igual, só para as colunas de valores. */
  tab: Ctx;
  links: Link[];
};

type Estilo = {
  size: number;
  forte?: boolean;
  cor?: RGB;
  /** Aperto entre letras, para corpos grandes. */
  spacing?: number;
  tabular?: boolean;
  /** Borda direita: quando existe, o texto termina nela (e `x` é ignorado). */
  ate?: number;
};

/** Texto com a linha de base em `base`. Devolve a largura desenhada. */
export function escreve(f: Folha, s: string, x: number, base: number, o: Estilo): number {
  const ctx = o.tabular ? f.tab : f.ctx;
  const w = largura(ctx, s, o.size, o.forte, o.spacing);
  text(ctx, s, o.ate === undefined ? x : o.ate - w, base - o.size * 0.8, {
    size: o.size,
    bold: o.forte,
    color: o.cor ?? COR.tinta,
    spacing: o.spacing,
  });
  return w;
}

/** Trechos da mesma linha, alternando texto leve e número forte. */
export type Trecho = [texto: string, forte?: boolean];

export function larguraTrechos(f: Folha, trechos: Trecho[], size: number): number {
  return trechos.reduce((w, [s, forte]) => w + largura(f.tab, s, size, forte), 0);
}

/** Escreve os trechos em sequência, terminando na borda direita `ate`. */
export function escreveTrechos(f: Folha, trechos: Trecho[], base: number, o: { size: number; ate: number; cor?: RGB }) {
  let x = o.ate - larguraTrechos(f, trechos, o.size);
  for (const [s, forte] of trechos) x += escreve(f, s, x, base, { size: o.size, forte, cor: o.cor, tabular: true });
}

/** Maior corpo (até `max`) em que o texto cabe na largura. */
export function corpoQueCabe(f: Folha, s: string, max: number, w: number, forte = false): number {
  let size = max;
  while (size > CORPO_MINIMO && largura(f.ctx, s, size, forte) > w) size -= 0.5;
  return size;
}

const aperto = (size: number) => -size * 0.028;

/** Partes de um valor grande: "R$" menor e leve, o número em destaque. */
function partesValor(f: Folha, v: number, size: number) {
  const [cifrao, numero] = reais(v).split(" ") as [string, string];
  const corpoCifrao = Math.max(13, size * 0.42);
  const wCifrao = largura(f.ctx, cifrao, corpoCifrao);
  const wNumero = largura(f.ctx, numero, size, true, aperto(size));
  const vao = size * 0.15;
  return { cifrao, numero, corpoCifrao, avanco: wCifrao + vao, total: wCifrao + vao + wNumero };
}

/** Corpo em que todos os valores cabem na largura (os dois saem iguais). */
export function corpoDosValores(f: Folha, valores: number[], max: number, w: number): number {
  let size = max;
  while (size > 16 && valores.some((v) => partesValor(f, v, size).total > w)) size -= 0.5;
  return size;
}

/** Valor em reais em corpo grande, à esquerda em `x` ou terminando em `ate`. */
export function valorGrande(
  f: Folha,
  v: number,
  x: number,
  base: number,
  o: { size: number; cor: RGB; corCifrao: RGB; ate?: number },
) {
  const p = partesValor(f, v, o.size);
  // O algarismo tem uma folga à direita que cresce com o corpo: sem descontar,
  // o número grande termina antes do texto pequeno alinhado embaixo dele.
  const x0 = o.ate === undefined ? x : o.ate - p.total + o.size * 0.045;
  // O espaço não aparece, mas quem copia o texto recebe "R$ 3.803".
  escreve(f, `${p.cifrao} `, x0, base, { size: p.corpoCifrao, cor: o.corCifrao });
  escreve(f, p.numero, x0 + p.avanco, base, { size: o.size, forte: true, cor: o.cor, spacing: aperto(o.size) });
}

/** Parágrafo com a primeira linha de base em `base`; devolve a última. */
export function escreveParagrafo(
  f: Folha,
  s: string,
  x: number,
  base: number,
  w: number,
  o: { size: number; entrelinha: number; forte?: boolean; cor?: RGB },
): number {
  // Palavra sozinha na última linha: estreita um pouco o parágrafo, sem
  // ganhar linha, para ela descer acompanhada.
  const linhas = (max: number) => quebra(f.ctx, s, o.size, max, o.forte);
  const total = linhas(w).length;
  let util = w;
  while (
    total > 1 &&
    util > w * 0.86 &&
    largura(f.ctx, linhas(util)[total - 1]!, o.size, o.forte) < w * 0.25 &&
    linhas(util - 4).length === total
  ) {
    util -= 4;
  }
  const h = paragrafo(f.ctx, s, x, base - o.size * 0.8, util, {
    size: o.size,
    lh: o.entrelinha,
    bold: o.forte,
    color: o.cor ?? COR.apoio,
  });
  return base + h - o.entrelinha;
}

/** Texto tocável (telefone, e-mail, site). A área de toque é maior que a letra. */
export function escreveLink(f: Folha, s: string, url: string, x: number, base: number, size: number): number {
  const w = escreve(f, s, x, base, { size, forte: true, cor: COR.azul });
  f.links.push({ x: x - 4, yTop: base - size - 5, w: w + 8, h: size + 14, url });
  return w;
}

export function fio(f: Folha, y: number) {
  linha(f.ctx, M, M + LARGURA, y, COR.fio, 0.8);
}

/** Faixa de cor de borda a borda da página. */
export function faixaCor(f: Folha, y: number, h: number, cor: RGB) {
  caixa(f.ctx, 0, y, W, h, { fill: cor });
}

/** Cor daqui até o fim da página, qualquer que seja a altura final. */
export const fundoAteOFim = (f: Folha, y: number, cor: RGB) => faixaCor(f, y, ALTURA_RASCUNHO - y, cor);

/** Nome em até 2 linhas; muito longo encolhe e, no limite, é cortado. */
export function escreveNome(f: Folha, nome: string, base: number, max: number): number {
  const { ctx } = f;
  let size = max;
  let linhas = quebra(ctx, nome, size, LARGURA, true);
  const estoura = () => linhas.length > 2 || linhas.some((l) => largura(ctx, l, size, true) > LARGURA);
  while (size > 14 && estoura()) {
    size -= 0.5;
    linhas = quebra(ctx, nome, size, LARGURA, true);
  }
  if (estoura()) {
    const sobrou = linhas.length > 2;
    linhas = linhas.slice(0, 2).map((l, i) => {
      let t = l;
      while (t.length > 1 && largura(ctx, `${t}…`, size, true) > LARGURA) t = t.slice(0, -1);
      return t !== l || (sobrou && i === 1) ? `${t.trimEnd()}…` : t;
    });
  }
  const entrelinha = size * 1.25;
  linhas.forEach((l, i) => escreve(f, l, M, base + i * entrelinha, { size, forte: true, spacing: -size * 0.008 }));
  return base + (linhas.length - 1) * entrelinha;
}

/** Inter; sem os arquivos, cai na Helvetica (o cliente recebe o PDF de todo jeito). */
async function carregarFontes(doc: PDFDocument): Promise<{ texto: Fontes; tabela: Fontes }> {
  try {
    doc.registerFontkit(fontkit);
    const embutir = async (tnum: boolean): Promise<Fontes> => {
      const [font, bold] = await Promise.all(
        ["Inter-Regular.ttf", "Inter-SemiBold.ttf"].map((nome) =>
          doc.embedFont(fs.readFileSync(path.join(process.cwd(), "assets", "fundo", nome)), {
            subset: true,
            features: { tnum },
          }),
        ),
      );
      return { font: font!, bold: bold! };
    };
    // Algarismos de largura igual só nas colunas: no texto eles abrem o
    // hífen do telefone e do número da simulação.
    return { texto: await embutir(false), tabela: await embutir(true) };
  } catch (e) {
    console.error("[simulacao] fonte Inter indisponível, usando Helvetica:", e);
    const helvetica = {
      font: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
    };
    return { texto: helvetica, tabela: helvetica };
  }
}

/** Área clicável por cima do texto já desenhado. */
function adicionarLinks(doc: PDFDocument, page: PDFPage, links: Link[]) {
  if (links.length === 0) return;
  const altura = page.getHeight();
  const refs = links.map((l) =>
    doc.context.register(
      doc.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: [l.x, altura - l.yTop - l.h, l.x + l.w, altura - l.yTop],
        Border: [0, 0, 0],
        A: { Type: "Action", S: "URI", URI: PDFString.of(l.url) },
      }),
    ),
  );
  page.node.set(PDFName.of("Annots"), doc.context.obj(refs));
}

/**
 * Monta o documento: cada função desenha uma página e devolve onde o conteúdo
 * termina. A página é desenhada numa folha alta e a sobra é cortada, então
 * nome comprido ou muitos prazos nunca criam página a mais.
 */
export async function montarPdf(
  meta: { titulo: string; assunto: string },
  paginas: ((f: Folha) => number)[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(ansi(meta.titulo));
  doc.setAuthor("Credios");
  doc.setSubject(meta.assunto);
  doc.setCreator("Credios");
  doc.setProducer("Credios");
  doc.setCreationDate(new Date());
  doc.setLanguage("pt-BR");

  const { texto, tabela } = await carregarFontes(doc);
  const logoBytes = carregarLogo();
  const logo = logoBytes ? await doc.embedPng(logoBytes) : null;

  for (const desenhar of paginas) {
    const page = doc.addPage([W, ALTURA_RASCUNHO]);
    // Fundo branco explícito: sem ele, alguns visualizadores (prévia de
    // anexo, conversores) mostram a página transparente como preta.
    page.drawRectangle({ x: 0, y: 0, width: W, height: ALTURA_RASCUNHO, color: C.white });
    const f: Folha = {
      ctx: { doc, page, ...texto, logo },
      tab: { doc, page, ...tabela, logo },
      links: [],
    };
    const altura = Math.max(ALTURA_MINIMA, Math.ceil(desenhar(f)));
    page.translateContent(0, altura - ALTURA_RASCUNHO);
    page.setSize(W, altura);
    adicionarLinks(doc, page, f.links);
  }
  return doc.save();
}
