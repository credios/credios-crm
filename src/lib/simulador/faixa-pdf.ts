import fs from "fs";
import path from "path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, PDFName, type PDFPage, PDFString, StandardFonts } from "pdf-lib";

import type { PropostaFaixaResult } from "./faixa";
import { pctTaxa, taxaAPartirDe } from "./faixa-config";
import {
  dataBr,
  entreReais,
  faixaPct,
  faixaReais,
  linhaDestaque,
  maisIpca,
  oQueAParcelaInclui,
  prazoEmAnos,
  reais,
  rotuloParcela,
  segurosAParte,
} from "./faixa-texto";
import {
  ansi,
  C,
  caixa,
  carregarLogo,
  type Ctx,
  hex,
  largura,
  linha,
  paragrafo,
  quebra,
  text,
} from "./pdf-credios";

// ═══════════════════════════════════════════════════════════
// SIMULAÇÃO INDICATIVA (CGI) em PDF, gerada no servidor para a Heloísa
// enviar pelo WhatsApp. Números do mesmo motor (faixa.ts) e das faixas do
// admin (/configuracoes/simulacao): os mesmos da proposta do consultor.
//
// Uma página só, feita para o celular (decisão do owner, 25/12/2026): quase
// todo cliente abre pelo WhatsApp do telefone, onde o PDF é encaixado na
// largura da tela. A página tem 480 pt de largura (o A4 tem 595), então o
// mesmo corpo de letra aparece 24% maior; a altura acompanha o conteúdo e
// nunca fica abaixo da proporção do A4, para também imprimir bem.
//
// A ordem é a das perguntas do cliente: quanto pedi, quanto fica por mês, a
// que taxa, e se eu mudar o prazo. Nenhum texto abaixo de 10,5 pt.
// ═══════════════════════════════════════════════════════════

const W = 480;
const M = 34;
const LARGURA = W - M * 2;
const ALTURA_MINIMA = Math.round(W * Math.SQRT2);
/** Altura da folha de rascunho: o conteúdo é desenhado e depois a sobra sai. */
const ALTURA_RASCUNHO = 1600;

const TINTA = C.black;
const APOIO = hex("#374151");
const SOBRE_AZUL = hex("#E3EBFD");

/** Contato público da Credios: o número da conversa e o site. */
const CONTATO = {
  whatsapp: { texto: "(47) 2017-1026", url: "https://wa.me/554720171026" },
  site: { texto: "credios.com.br", url: "https://credios.com.br" },
};

type Link = { x: number; yTop: number; w: number; h: number; url: string };

/** Maior corpo (até `max`) em que o texto cabe na largura. */
function corpoQueCabe(ctx: Ctx, s: string, max: number, min: number, w: number, bold = true): number {
  let size = max;
  while (size > min && largura(ctx, s, size, bold) > w) size -= 0.5;
  return size;
}

/** Nome do cliente em até 2 linhas; nome muito longo encolhe e, no limite, é cortado. */
function nomeCliente(ctx: Ctx, nome: string, yTop: number): number {
  let size = 24;
  let linhas = quebra(ctx, nome, size, LARGURA, true);
  const estoura = () => linhas.length > 2 || linhas.some((l) => largura(ctx, l, size, true) > LARGURA);
  while (size > 15 && estoura()) {
    size -= 0.5;
    linhas = quebra(ctx, nome, size, LARGURA, true);
  }
  if (estoura()) {
    linhas = linhas.slice(0, 2).map((l, i, todas) => {
      let t = l;
      const cortou = i === todas.length - 1 && todas.length === 2;
      while (t.length > 1 && largura(ctx, `${t}…`, size, true) > LARGURA) t = t.slice(0, -1);
      return cortou || t !== l ? `${t.trimEnd()}…` : t;
    });
  }
  linhas.forEach((l, i) => text(ctx, l, M, yTop + i * size * 1.2, { size, bold: true, color: TINTA }));
  return yTop + linhas.length * size * 1.2;
}

/** Dois fatos lado a lado: rótulo pequeno em cima, valor embaixo. */
function doisFatos(
  ctx: Ctx,
  itens: { rotulo: string; valor: string; apoio?: string }[],
  corpo: number,
  yTop: number,
): number {
  const vao = 20;
  const col = (LARGURA - vao) / 2;
  const size = Math.min(...itens.map((f) => corpoQueCabe(ctx, f.valor, corpo, 10.5, col)));
  itens.forEach((f, i) => {
    const x = M + i * (col + vao);
    text(ctx, f.rotulo, x, yTop, { size: 11, color: APOIO });
    text(ctx, f.valor, x, yTop + 17, { size, bold: true, color: TINTA });
    if (f.apoio) text(ctx, f.apoio, x, yTop + 17 + size * 1.3 + 2, { size: 11, color: APOIO });
  });
  return yTop + 17 + size * 1.3 + (itens.some((f) => f.apoio) ? 16 : 0);
}

/** O número principal: a faixa da 1ª parcela no prazo em destaque. */
function parcelaPrincipal(ctx: Ctx, sim: PropostaFaixaResult, yTop: number): number {
  const pad = 20;
  const h = 112;
  const anos = prazoEmAnos(sim.prazoDestaque);
  const valor = faixaReais(sim.parcelaDestaque);
  const size = corpoQueCabe(ctx, valor, 33, 16, LARGURA - pad * 2);
  caixa(ctx, M, yTop, LARGURA, h, { r: 12, fill: C.primary });
  text(ctx, rotuloParcela(sim), M + pad, yTop + 19, { size: 12.5, color: SOBRE_AZUL });
  text(ctx, valor, M + pad, yTop + 41 + (33 - size) / 2, { size, bold: true, color: C.white });
  text(ctx, `para pagar em ${sim.prazoDestaque} meses${anos ? ` (${anos})` : ""}`, M + pad, yTop + 83, {
    size: 12.5,
    color: SOBRE_AZUL,
  });
  return yTop + h;
}

/** Uma linha por prazo, com o prazo em destaque marcado. */
function tabelaPrazos(ctx: Ctx, sim: PropostaFaixaResult, yTop: number): number {
  text(ctx, "Se você mudar o prazo", M, yTop, { size: 14, bold: true, color: TINTA });
  text(ctx, "1ª parcela estimada", M, yTop + 2.5, { size: 11, color: APOIO, align: "right", width: LARGURA - 10 });
  let y = yTop + 25;
  linha(ctx, M, M + LARGURA, y, hex("#D1D5DB"), 0.8);
  // Com mais de 5 prazos configurados as linhas ficam um pouco mais juntas.
  const alturaLinha = sim.linhas.length > 5 ? 25 : 30;
  for (const l of sim.linhas) {
    if (l.destaque) caixa(ctx, M, y, LARGURA, alturaLinha, { fill: C.lightBlue });
    const yTexto = y + (alturaLinha - 13) / 2 + 1.5;
    const w = text(ctx, `${l.prazo} meses`, M + 10, yTexto, { size: 13, bold: l.destaque, color: TINTA });
    const anos = prazoEmAnos(l.prazo);
    if (anos) text(ctx, anos, M + 10 + w + 8, yTexto + 1.6, { size: 11, color: APOIO });
    text(ctx, faixaReais(l.price), M, yTexto, {
      size: 13,
      bold: l.destaque,
      color: TINTA,
      align: "right",
      width: LARGURA - 10,
    });
    y += alturaLinha;
    linha(ctx, M, M + LARGURA, y, C.grayBorder, 0.6);
  }
  return y;
}

/** Como falar com a Credios. Telefone e site abrem com um toque. */
function contato(ctx: Ctx, yTop: number, links: Link[]): number {
  const pad = 18;
  const h = 65;
  caixa(ctx, M, yTop, LARGURA, h, { r: 10, fill: C.lightBlue });
  text(ctx, "Ficou com alguma dúvida? É só responder no WhatsApp.", M + pad, yTop + 16, {
    size: 12,
    bold: true,
    color: TINTA,
  });
  let x = M + pad;
  const y = yTop + 38;
  const item = (rotulo: string, alvo: { texto: string; url: string }) => {
    x += text(ctx, rotulo, x, y, { size: 12, color: APOIO });
    const w = text(ctx, alvo.texto, x, y, { size: 12, bold: true, color: C.primary });
    links.push({ x, yTop: y - 6, w, h: 24, url: alvo.url });
    x += w;
  };
  item("Credios: ", CONTATO.whatsapp);
  item("  ·  ", CONTATO.site);
  return yTop + h;
}

function conteudo(ctx: Ctx, fontesTabela: Fontes, sim: PropostaFaixaResult, links: Link[]): number {
  const idx = maisIpca(sim.indexation);
  const destaque = linhaDestaque(sim);
  let y = 30;

  if (ctx.logo) {
    const h = 23;
    const w = (ctx.logo.width / ctx.logo.height) * h;
    ctx.page.drawImage(ctx.logo, { x: M, y: ctx.page.getHeight() - y - h, width: w, height: h });
  } else {
    text(ctx, "Credios", M, y, { size: 19, bold: true, color: C.primary });
  }
  text(ctx, dataBr(sim.generatedAt), M, y + 6.5, { size: 11, color: APOIO, align: "right", width: LARGURA });
  y += 23 + 30;

  text(ctx, "Simulação de crédito com garantia de imóvel", M, y, { size: 12, color: APOIO });
  y = nomeCliente(ctx, sim.clientName, y + 19) + 5;
  y += paragrafo(
    ctx,
    "Valores indicativos, para você ter uma noção e ver se faz sentido.",
    M,
    y,
    LARGURA,
    { size: 12.5, color: APOIO, lh: 18 },
  );
  y += 20;

  y = doisFatos(
    ctx,
    [
      { rotulo: "Valor do crédito", valor: reais(sim.creditAmount) },
      { rotulo: "Valor do imóvel", valor: sim.propertyValue > 0 ? reais(sim.propertyValue) : "Não informado" },
    ],
    21,
    y,
  );
  y = parcelaPrincipal(ctx, sim, y + 16) + 22;
  y = doisFatos(
    ctx,
    [
      {
        rotulo: "Taxa de juros",
        valor: taxaAPartirDe(sim.taxaAm.min, sim.indexation),
        apoio:
          sim.taxaAm.max > sim.taxaAm.min
            ? `até ${pctTaxa(sim.taxaAm.max)}, conforme a análise`
            : "conforme a análise",
      },
      {
        rotulo: `CET estimado em ${sim.prazoDestaque} meses`,
        valor: `${faixaPct(sim.cetAm)} a.m.${idx}`,
        apoio: `${faixaPct(sim.cetAa)} a.a.${idx}`,
      },
    ],
    13,
    y,
  );

  y = tabelaPrazos({ ...ctx, ...fontesTabela }, sim, y + 26) + 14;
  const p = { size: 11, color: APOIO, lh: 16.5 };
  y += paragrafo(
    ctx,
    `As faixas vão da menor à maior taxa. As parcelas já contam ${oQueAParcelaInclui(sim)}${sim.indexation === "pos" ? ", e são corrigidas pelo IPCA" : ""}.`,
    M,
    y,
    LARGURA,
    p,
  );
  y += 8;
  y += paragrafo(
    ctx,
    `Prefere parcelas que diminuem com o tempo? Na tabela SAC, em ${sim.prazoDestaque} meses, a 1ª parcela fica ${entreReais(destaque.sacPrimeira)}.`,
    M,
    y,
    LARGURA,
    p,
  );

  y = contato(ctx, y + 22, links) + 18;

  const fora = segurosAParte(sim)?.replace(/ \(.*\)$/, "").toLowerCase();

  y += paragrafo(
    ctx,
    `Os valores finais dependem da análise de crédito e da avaliação do imóvel. Custos de avaliação e de cartório${fora ? `, além de ${fora},` : ""} não estão incluídos. Simulação ${sim.simulationId}, válida até ${dataBr(sim.validUntil)}.`,
    M,
    y,
    LARGURA,
    { size: 10.5, color: C.grayDark, lh: 15.5 },
  );
  return y + 26;
}

/** Área clicável (telefone e site) por cima do texto já desenhado. */
function adicionarLinks(doc: PDFDocument, page: PDFPage, links: Link[]) {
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

type Fontes = { font: PDFFont; bold: PDFFont };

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
    // Algarismos de largura igual só na tabela: no texto eles abrem o hífen
    // do telefone e do número da simulação.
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

export function nomeArquivoSimulacaoIndicativa(sim: Pick<PropostaFaixaResult, "simulationId" | "clientName">): string {
  const primeiro = (sim.clientName.trim().split(/\s+/)[0] ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "")
    .slice(0, 30);
  return `Simulacao_Credios_${primeiro || "Cliente"}_${sim.simulationId}.pdf`;
}

export async function renderSimulacaoIndicativaPdf(sim: PropostaFaixaResult): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(ansi(`Simulação indicativa ${sim.simulationId} — ${sim.clientName}`));
  doc.setAuthor("Credios");
  doc.setSubject("Simulação indicativa de crédito com garantia de imóvel");
  doc.setCreator("Credios");
  doc.setProducer("Credios");
  doc.setCreationDate(new Date());
  doc.setLanguage("pt-BR");

  const { texto, tabela } = await carregarFontes(doc);
  const logoBytes = carregarLogo();
  const logo = logoBytes ? await doc.embedPng(logoBytes) : null;

  // Desenha numa folha alta e corta a sobra: uma página sempre, qualquer que
  // seja o tamanho do nome ou o número de prazos configurados.
  const page = doc.addPage([W, ALTURA_RASCUNHO]);
  // Fundo branco explícito: sem ele, alguns visualizadores (prévia de
  // anexo, conversores) mostram a página transparente como preta.
  page.drawRectangle({ x: 0, y: 0, width: W, height: ALTURA_RASCUNHO, color: C.white });
  const links: Link[] = [];
  const fim = conteudo({ doc, page, ...texto, logo }, tabela, sim, links);

  const altura = Math.max(ALTURA_MINIMA, Math.ceil(fim));
  page.translateContent(0, altura - ALTURA_RASCUNHO);
  page.setSize(W, altura);
  adicionarLinks(doc, page, links);
  return doc.save();
}
