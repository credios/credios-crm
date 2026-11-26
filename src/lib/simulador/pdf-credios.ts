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
// simulação de condomínio (portal do parceiro) e simulação indicativa de CGI
// (enviada pela Heloísa). Mesma linguagem visual da proposta em faixa:
// azul + grafite, filete azul sob o cabeçalho, grade de fatos em caixas
// finas, faixa azul de destaque, página 2 educativa.
//
// Helvetica (StandardFonts) só codifica WinAnsi: o texto passa por
// `ansi()` — nada de "≈", "→" ou emoji.
// ═══════════════════════════════════════════════════════════

export const PAGE_W = 595.28;
export const PAGE_H = 841.89;
export const MX = 42; // margem lateral
export const MT = 40; // margem superior
export const CW = PAGE_W - MX * 2;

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

// ───────────────────────── formatação ─────────────────────────

export const brl = (v: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(v)
    .replace(/ /g, " ");

export const pct = (v: number, dec = 2) => v.toFixed(dec).replace(".", ",") + "%";

export const dataBr = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

export const inteiro = (n: number) => n.toLocaleString("pt-BR");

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
    y: PAGE_H - yTop - o.size * 0.8,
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
    y: PAGE_H - yTop,
    color: o.fill,
    borderColor: o.border,
    borderWidth: o.border ? (o.borderWidth ?? 0.5) : undefined,
  });
}

export function linha(ctx: Ctx, x1: number, x2: number, yTop: number, cor: RGB, esp = 0.5) {
  ctx.page.drawLine({
    start: { x: x1, y: PAGE_H - yTop },
    end: { x: x2, y: PAGE_H - yTop },
    thickness: esp,
    color: cor,
  });
}

/** Micro-rótulo em caixa alta com espaçamento, como no PDF do CGI. */
export function rotulo(ctx: Ctx, s: string, x: number, yTop: number, o: { color?: RGB; size?: number; align?: "left" | "right"; width?: number } = {}) {
  return text(ctx, s.toUpperCase(), x, yTop, {
    size: o.size ?? 6.3,
    color: o.color ?? C.grayMid,
    spacing: 0.55,
    align: o.align,
    width: o.width,
  });
}

export type Fato = { label: string; valor: string; forte?: boolean; span?: number };

/** Linha da grade de fatos: caixa fina, 4 colunas (span opcional). */
export function gradeFatos(ctx: Ctx, fatos: Fato[], yTop: number): number {
  const col = CW / 4;
  const pad = 9;
  const larguras = fatos.map((f) => col * (f.span ?? 1));
  const linhasPorFato = fatos.map((f, i) => quebra(ctx, f.valor, 9.6, larguras[i]! - pad * 2, f.forte).slice(0, 2));
  const maxLinhas = Math.max(...linhasPorFato.map((l) => l.length));
  const h = 8 + 9 + 3 + maxLinhas * 12 + 6;
  caixa(ctx, MX, yTop, CW, h, { r: 7, border: C.grayBorder, borderWidth: 0.6 });
  let x = MX;
  fatos.forEach((f, i) => {
    rotulo(ctx, f.label, x + pad, yTop + 9);
    linhasPorFato[i]!.forEach((l, j) =>
      text(ctx, l, x + pad, yTop + 20 + j * 12, {
        size: 9.6,
        bold: f.forte,
        color: f.forte ? C.primary : C.black,
      }),
    );
    x += larguras[i]!;
    if (i < fatos.length - 1) {
      ctx.page.drawLine({
        start: { x, y: PAGE_H - yTop - 8 },
        end: { x, y: PAGE_H - yTop - h + 8 },
        thickness: 0.4,
        color: C.grayBorder,
      });
    }
  });
  return yTop + h;
}

export function itemInfo(ctx: Ctx, n: number, titulo: string, corpo: string, yTop: number): number {
  text(ctx, `${n}.`, MX, yTop, { size: 8.8, bold: true, color: C.primary });
  text(ctx, titulo, MX + 14, yTop, { size: 9.6, bold: true });
  const h = paragrafo(ctx, corpo, MX + 14, yTop + 14, CW - 14, { size: 8.3, color: C.grayDark, lh: 12.4 });
  return yTop + 14 + h + 9;
}

export function carregarLogo(): Buffer | null {
  try {
    return fs.readFileSync(path.join(process.cwd(), "public", "credios-logo.png"));
  } catch {
    return null;
  }
}


/** Cabeçalho padrão: logo à esquerda, linhas à direita, filete azul. Devolve o y seguinte. */
export function cabecalhoCredios(ctx: Ctx, direita: string[]): number {
  let y = MT;
  if (ctx.logo) {
    const h = 24;
    const w = (ctx.logo.width / ctx.logo.height) * h;
    ctx.page.drawImage(ctx.logo, { x: MX, y: PAGE_H - y - h, width: w, height: h });
  } else {
    text(ctx, "Credios", MX, y + 4, { size: 16, bold: true, color: C.primary });
  }
  direita.forEach((l, i) =>
    text(ctx, l, MX, y + 2 + i * 10.5, { size: 7.6, color: C.grayMid, align: "right", width: CW }),
  );
  y += 32;
  linha(ctx, MX, MX + CW, y, C.primary, 2);
  return y + 16;
}

/** Caixa de aviso com filete azul à esquerda; "Aviso." em negrito. Devolve o y seguinte. */
export function caixaAviso(ctx: Ctx, textoAviso: string, yTop: number): number {
  const linhas = quebra(ctx, textoAviso, 7.4, CW - 26);
  const h = linhas.length * 11 + 14;
  caixa(ctx, MX, yTop, CW, h, { r: 6, border: C.grayBorder });
  ctx.page.drawRectangle({ x: MX, y: PAGE_H - yTop - h, width: 3, height: h, color: C.primary });
  linhas.forEach((l, i) => {
    if (i === 0 && l.startsWith("Aviso.")) {
      const w = text(ctx, "Aviso.", MX + 13, yTop + 7, { size: 7.4, bold: true });
      text(ctx, l.slice("Aviso.".length), MX + 13 + w, yTop + 7, { size: 7.4, color: C.grayDark });
    } else {
      text(ctx, l, MX + 13, yTop + 7 + i * 11, { size: 7.4, color: C.grayDark });
    }
  });
  return yTop + h;
}
