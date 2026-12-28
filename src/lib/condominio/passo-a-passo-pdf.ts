import { linkWhatsApp } from "@/components/portal/textos";
import { formatPhoneNacional } from "@/lib/formatters/phone";
import {
  COR,
  corpoQueCabe,
  escreve,
  escreveNome,
  escreveParagrafo,
  type Folha,
  fundoAteOFim,
  LARGURA,
  M,
  montarPdf,
} from "@/lib/simulador/faixa-pdf-base";
import { C, caixa, largura, linha } from "@/lib/simulador/pdf-credios";

import { DEPENDE, doCondominio, type DocumentoCondominio, PASSOS, SOBRE_A_ASSEMBLEIA } from "./textos";

// ═══════════════════════════════════════════════════════════
// PASSO A PASSO do crédito para o condomínio: uma página, para o síndico ler
// no celular ou prender no mural.
//
// O caminho é um prédio visto de frente. Cada etapa é um trecho da torre, cada
// documento é um andar com uma janela em branco para marcar à caneta, e a
// porta, no térreo, é a liberação do dinheiro. O fecho da página é o chão.
// ═══════════════════════════════════════════════════════════

export type PassoAPasso = {
  nome: string;
  /** Quem atende, pelo número de trabalho; sem ele, o WhatsApp geral da Credios. */
  contato: { nome: string | null; numero: string };
  /** Página de simulação do condomínio, quando há link em vigor. */
  linkSimulacao: string | null;
};

const DIREITA = M + LARGURA;
const TORRE = 42;
const EIXO = M + TORRE / 2;
/** Coluna do texto, ao lado da torre. */
const X = M + TORRE + 18;
const COLUNA = DIREITA - X;
const JANELA = { w: 18, h: 21 };

type Etapa = {
  titulo: string;
  texto: string;
  /** Título da lista, quando ela não é o assunto principal da etapa. */
  lista?: string;
  documentos?: readonly DocumentoCondominio[];
  /** Parte da Credios: o síndico só espera. */
  nossa?: boolean;
};

const ETAPAS: Etapa[] = [
  { titulo: PASSOS.aprovacao.titulo, texto: PASSOS.aprovacao.apoio, documentos: PASSOS.aprovacao.documentos },
  { titulo: "A Credios analisa", texto: `Avisamos você do resultado. ${DEPENDE}`, nossa: true },
  {
    titulo: "A assembleia aprova",
    texto: SOBRE_A_ASSEMBLEIA,
    lista: PASSOS.assinatura.titulo,
    documentos: PASSOS.assinatura.documentos,
  },
  {
    titulo: "Assinatura e dinheiro liberado",
    texto: "O contrato é assinado e o condomínio recebe o dinheiro.",
  },
];

function topo(f: Folha) {
  const { ctx } = f;
  const h = 23;
  if (ctx.logo) {
    const w = (ctx.logo.width / ctx.logo.height) * h;
    ctx.page.drawImage(ctx.logo, { x: M, y: ctx.page.getHeight() - 28 - h, width: w, height: h });
  } else {
    escreve(f, "Credios", M, 46, { size: 19, forte: true, cor: COR.azul });
  }
  escreve(f, "Passo a passo do crédito", 0, 45, { size: 16, forte: true, cor: COR.azul, ate: DIREITA });
}

/** Laje no começo de cada etapa, um pouco para fora da torre. */
const laje = (f: Folha, y: number) => caixa(f.ctx, M - 4, y - 1.25, TORRE + 8, 2.5, { fill: COR.azul });

/** Casa de máquinas e antena, em cima da primeira laje. */
function telhado(f: Folha, y: number) {
  caixa(f.ctx, EIXO - 11, y - 11, 22, 11, { fill: COR.azulClaro });
  caixa(f.ctx, EIXO - 14, y - 12.5, 28, 2, { fill: COR.azul });
  caixa(f.ctx, EIXO - 0.6, y - 22, 1.2, 10, { fill: COR.azul });
}

/** Um trecho da torre com o texto ao lado. Devolve onde ele termina. */
function etapa(f: Folha, n: number, e: Etapa, inicio: number): number {
  const baseTitulo = inicio + 24;
  escreve(f, e.titulo, X, baseTitulo, { size: 16, forte: true, spacing: -0.2 });
  let y = escreveParagrafo(f, e.texto, X, baseTitulo + 17, COLUNA, { size: 11, entrelinha: 14.5 });
  if (e.lista) {
    y += 19;
    escreve(f, e.lista, X, y, { size: 12.5, forte: true, cor: COR.azul });
  }
  const andares: { topo: number; fim: number }[] = [];
  for (const d of e.documentos ?? []) {
    y += 19;
    const inicioAndar = y - 15.5;
    escreve(f, d.nome, X, y, { size: 12.5, forte: true });
    y = escreveParagrafo(f, d.detalhe, X, y + 14.5, COLUNA, { size: 11, entrelinha: 14 });
    andares.push({ topo: inicioAndar, fim: y + 3.5 });
  }
  // O térreo é mais alto: tem a porta embaixo do número.
  const fim = y + (n === ETAPAS.length ? 21 : 13);

  caixa(f.ctx, M, inicio, TORRE, fim - inicio, { fill: e.nossa ? COR.azul : COR.azulClaro });
  if (!e.nossa) {
    for (const x of [M, M + TORRE - 0.8]) caixa(f.ctx, x, inicio, 0.8, fim - inicio, { fill: C.blueLine });
  }
  laje(f, inicio);
  const w = largura(f.ctx, String(n), 18, true);
  escreve(f, String(n), EIXO - w / 2, baseTitulo, { size: 18, forte: true, cor: e.nossa ? COR.branco : COR.azul });
  for (const a of andares) {
    linha(f.ctx, M, M + TORRE, a.topo, COR.branco, 1.5);
    caixa(f.ctx, EIXO - JANELA.w / 2, (a.topo + a.fim - JANELA.h) / 2, JANELA.w, JANELA.h, {
      fill: COR.branco,
      border: COR.azul,
      borderWidth: 1.2,
    });
  }
  return fim;
}

/** Porta do prédio, no térreo. */
function porta(f: Folha, chao: number) {
  caixa(f.ctx, EIXO - 8, chao - 23, 16, 23, { fill: COR.azul });
  caixa(f.ctx, EIXO + 3.5, chao - 12, 2, 2, { fill: COR.branco });
}

type Botao = { titulo: string; apoio: string; texto: string; url: string; cheio?: boolean };

/** Texto à esquerda e botão tocável à direita. Devolve onde termina. */
function chamada(f: Folha, y: number, b: Botao): number {
  const w = 186;
  const h = 34;
  const x = DIREITA - w;
  const cabe = LARGURA - w - 14;
  escreve(f, b.titulo, M, y + 14, { size: corpoQueCabe(f, b.titulo, 14, cabe, true), forte: true });
  escreve(f, b.apoio, M, y + 29.5, { size: corpoQueCabe(f, b.apoio, 11, cabe), cor: COR.apoio });
  caixa(f.ctx, x, y, w, h, { r: 6, fill: b.cheio ? COR.azul : COR.branco, border: COR.azul, borderWidth: 1.2 });
  const size = corpoQueCabe(f, b.texto, 12.5, w - 20, true);
  escreve(f, b.texto, x + (w - largura(f.ctx, b.texto, size, true)) / 2, y + h / 2 + size * 0.36, {
    size,
    forte: true,
    cor: b.cheio ? COR.branco : COR.azul,
  });
  f.links.push({ x, yTop: y, w, h, url: b.url });
  return y + h;
}

function pagina(f: Folha, p: PassoAPasso): number {
  topo(f);
  let y = escreveNome(f, p.nome.trim(), 92, 26);
  y += 23;
  const { aprovacao, assinatura } = PASSOS;
  escreve(
    f,
    `Até ${aprovacao.documentos.length} documentos para aprovar e ${assinatura.documentos.length} para assinar`,
    M,
    y,
    { size: 12, cor: COR.apoio },
  );

  y += 33;
  telhado(f, y);
  ETAPAS.forEach((e, i) => {
    y = etapa(f, i + 1, e, y);
  });
  porta(f, y);

  fundoAteOFim(f, y, COR.azulClaro);
  y = chamada(f, y + 16, {
    titulo: `Fale com ${p.contato.nome ? `${p.contato.nome}, da Credios` : "a Credios"}`,
    apoio: "Mande as fotos ou os arquivos por aqui.",
    texto: `WhatsApp ${formatPhoneNacional(p.contato.numero)}`,
    url: linkWhatsApp(p.contato.numero, `Olá! Quero enviar os documentos ${doCondominio(p.nome)}.`),
    cheio: true,
  });
  if (p.linkSimulacao) {
    y = chamada(f, y + 11, {
      titulo: "Veja quanto fica",
      apoio: "Escolha o valor e o prazo na hora.",
      texto: "Simule o valor e as parcelas",
      url: p.linkSimulacao,
    });
  }
  return y + 17;
}

/** "Passo_a_passo_Credios_Edificio_Aurora.pdf" */
export function nomeArquivoPassoAPasso(nome: string): string {
  const limpo = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  // Nome comprido termina numa palavra inteira.
  const curto = limpo.match(/^.{1,60}(?=_|$)/)?.[0] ?? "Condominio";
  return `Passo_a_passo_Credios_${curto}.pdf`;
}

export async function renderPassoAPassoPdf(p: PassoAPasso): Promise<Uint8Array> {
  return montarPdf(
    { titulo: `Passo a passo do crédito: ${p.nome}`, assunto: "Documentos e etapas do crédito para o condomínio" },
    [(f) => pagina(f, p)],
  );
}
