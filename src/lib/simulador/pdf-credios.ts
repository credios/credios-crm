import fs from "fs";
import path from "path";
import {
  type PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  rgb,
  setCharacterSpacing,
  type RGB,
} from "pdf-lib";

// ═══════════════════════════════════════════════════════════
// Primitivas de desenho dos PDFs da Credios gerados no servidor (pdf-lib):
// simulações de CGI e de condomínio e o passo a passo. Azul + grafite, sem
// enfeite.
//
// O texto passa por `ansi()`, sem "≈", "→" ou emoji: é o que a Helvetica de
// reserva (StandardFonts) codifica e o que a Inter de assets/fundo cobre.
// ═══════════════════════════════════════════════════════════

export const C = {
  primary: hex("#1E4FD6"),
  darkBlue: hex("#0C2D7A"),
  lightBlue: hex("#EEF3FD"),
  blueLine: hex("#C9D7F8"),
  black: hex("#111827"),
  grayDark: hex("#4B5563"),
  grayMid: hex("#6B7280"),
  graySoft: hex("#9CA3AF"),
  grayBorder: hex("#E5E7EB"),
  zebra: hex("#F9FAFB"),
  white: rgb(1, 1, 1),
};

export function hex(h: string): RGB {
  const n = parseInt(h.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

// ───────────────────────── texto ─────────────────────────

/** Só o que o WinAnsi codifica; acento fora disso cai pra letra base. */
export function ansi(s: string): string {
  let out = "";
  for (const ch of s.replace(/[  ]/g, " ")) {
    const c = ch.codePointAt(0) ?? 0;
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || "–—‘’“”•…€".includes(ch)) {
      out += ch;
      continue;
    }
    const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
    const b = base.codePointAt(0) ?? 0;
    out += base && ((b >= 0x20 && b <= 0x7e) || (b >= 0xa0 && b <= 0xff)) ? base : "";
  }
  return out;
}

// ───────────────────────── primitivas de desenho ─────────────────────────

export type Ctx = {
  doc: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  logo: PDFImage | null;
};

/**
 * As primitivas medem o y de cima para baixo, a partir da altura da página
 * atual (cada peça tem o próprio formato).
 */
const alturaPagina = (ctx: Ctx) => ctx.page.getHeight();

/** y = topo da linha de texto (coordenada "de cima pra baixo"). */
export function text(
  ctx: Ctx,
  s: string,
  x: number,
  yTop: number,
  o: { size: number; bold?: boolean; color?: RGB; spacing?: number; align?: "left" | "right" | "center"; width?: number },
) {
  const font = o.bold ? ctx.bold : ctx.font;
  const t = ansi(s);
  const w = largura(ctx, t, o.size, o.bold, o.spacing);
  let xx = x;
  if (o.align === "right") xx = x + (o.width ?? 0) - w;
  else if (o.align === "center") xx = x + ((o.width ?? 0) - w) / 2;
  if (o.spacing) ctx.page.pushOperators(setCharacterSpacing(o.spacing));
  ctx.page.drawText(t, {
    x: xx,
    y: alturaPagina(ctx) - yTop - o.size * 0.8,
    size: o.size,
    font,
    color: o.color ?? C.black,
  });
  if (o.spacing) ctx.page.pushOperators(setCharacterSpacing(0));
  return w;
}

export function largura(ctx: Ctx, s: string, size: number, bold?: boolean, spacing = 0) {
  const t = ansi(s);
  return (bold ? ctx.bold : ctx.font).widthOfTextAtSize(t, size) + spacing * Math.max(0, t.length - 1);
}

export function quebra(ctx: Ctx, s: string, size: number, maxW: number, bold?: boolean): string[] {
  const linhas: string[] = [];
  for (const par of ansi(s).split("\n")) {
    let linha = "";
    for (const palavra of par.split(/\s+/).filter(Boolean)) {
      const cand = linha ? `${linha} ${palavra}` : palavra;
      if (largura(ctx, cand, size, bold) <= maxW || !linha) linha = cand;
      else {
        linhas.push(linha);
        linha = palavra;
      }
    }
    linhas.push(linha);
  }
  return linhas;
}

/** Parágrafo com quebra; devolve a altura usada. */
export function paragrafo(
  ctx: Ctx,
  s: string,
  x: number,
  yTop: number,
  maxW: number,
  o: { size: number; lh?: number; bold?: boolean; color?: RGB },
): number {
  const lh = o.lh ?? o.size * 1.5;
  const linhas = quebra(ctx, s, o.size, maxW, o.bold);
  linhas.forEach((l, i) => text(ctx, l, x, yTop + i * lh, o));
  return linhas.length * lh;
}

/** Retângulo (cantos arredondados) com topo em yTop. */
export function caixa(
  ctx: Ctx,
  x: number,
  yTop: number,
  w: number,
  h: number,
  o: { r?: number; fill?: RGB; border?: RGB; borderWidth?: number },
) {
  const r = Math.min(o.r ?? 0, h / 2, w / 2);
  const p = r
    ? `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`
    : `M 0 0 H ${w} V ${h} H 0 Z`;
  ctx.page.drawSvgPath(p, {
    x,
    y: alturaPagina(ctx) - yTop,
    color: o.fill,
    borderColor: o.border,
    borderWidth: o.border ? (o.borderWidth ?? 0.5) : undefined,
  });
}

export function linha(ctx: Ctx, x1: number, x2: number, yTop: number, cor: RGB, esp = 0.5) {
  ctx.page.drawLine({
    start: { x: x1, y: alturaPagina(ctx) - yTop },
    end: { x: x2, y: alturaPagina(ctx) - yTop },
    thickness: esp,
    color: cor,
  });
}

export function carregarLogo(): Buffer | null {
  try {
    return fs.readFileSync(path.join(process.cwd(), "public", "credios-logo.png"));
  } catch {
    return null;
  }
}
