import { maskCnpj } from "@/lib/formatters/cpf-cnpj";
import { formatPhoneNacional, whatsappUrl } from "@/lib/formatters/phone";
import {
  COL_MAIOR,
  COR,
  escreve,
  escreveLink,
  escreveParagrafo,
  faixaCor,
  fio,
  type Folha,
  fundoAteOFim,
  LARGURA,
  M,
  montarPdf,
} from "@/lib/simulador/faixa-pdf-base";
import { C, caixa, largura, quebra } from "@/lib/simulador/pdf-credios";

import type { PaginaCondominio } from "./link";
import {
  type EscolhaCondominio,
  type LinhaCondominio,
  linhaEscolhida,
  simularCondominio,
  VALIDADE_LINK_DIAS,
} from "./simulacao";
import {
  APOIO_DA_ATA,
  DEPENDE,
  dinheiro,
  type DocumentoCondominio,
  oCondominio,
  parcelas,
  PASSOS,
  PAUTA_DA_ATA,
  porcento,
  porUnidade,
  primeiraParcela,
  resumo,
  SEM_IOF,
  SOBRE_A_ASSEMBLEIA,
  SOBRE_A_CESSAO,
  SOBRE_O_CET,
  SUJEITA,
  textoDaAta,
  total,
  validade,
} from "./textos";

// ═══════════════════════════════════════════════════════════
// PDF que o síndico baixa em /condominio/[token] e leva ao conselho. Mesmo
// formato da simulação de CGI (faixa-pdf-base.ts): página estreita, para ler no
// celular sem ampliar.
//   Página 1: a simulação escolhida e a tabela com todos os prazos.
//   Página 2: documentos, sugestão de texto para a ata e com quem falar.
// Os números e as frases vêm do motor e de textos.ts, os mesmos da página.
// ═══════════════════════════════════════════════════════════

type Pagina = Pick<PaginaCondominio, "condominio" | "condicoes" | "validaAte" | "contato">;
type Dados = {
  pagina: Pagina;
  escolha: EscolhaCondominio;
  /** Endereço da página do condomínio, já com a escolha. */
  url: string;
};

/** Na tabela o "R$" fica no título da coluna e os centavos aparecem sempre: as vírgulas se alinham. */
const comCentavos = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ───────────────────────── peças ─────────────────────────

function topo(f: Folha, direita: string) {
  const { ctx } = f;
  const h = 23;
  if (ctx.logo) {
    const w = (ctx.logo.width / ctx.logo.height) * h;
    ctx.page.drawImage(ctx.logo, { x: M, y: ctx.page.getHeight() - 28 - h, width: w, height: h });
  } else {
    escreve(f, "Credios", M, 46, { size: 19, forte: true, cor: COR.azul });
  }
  escreve(f, direita, 0, 43.5, { size: 11.5, cor: COR.apoio, ate: COL_MAIOR });
}

/** Título em até 2 linhas; nome muito comprido encolhe e ganha a 3ª, sem corte. */
function titulo(f: Folha, s: string, base: number): number {
  let size = 23;
  const linhas = () => quebra(f.ctx, s, size, LARGURA, true).length;
  while (size > 18 && linhas() > 2) size -= 0.5;
  return escreveParagrafo(f, s, M, base, LARGURA, { size, entrelinha: size * 1.24, forte: true, cor: COR.tinta });
}

function subtitulo(f: Folha, s: string, base: number, apoio: string): number {
  escreve(f, s, M, base, { size: 17, forte: true, spacing: -0.2 });
  return escreveParagrafo(f, apoio, M, base + 20, LARGURA, { size: 12, entrelinha: 17 });
}

/** Parágrafo que destaca os valores e não separa "R$" ou "CNPJ" do número no fim da linha. */
function paragrafoComValores(f: Folha, s: string, x: number, base: number, w: number, o: { size: number; entrelinha: number }) {
  let cursor = x;
  for (const palavra of s.match(/R\$ \S+|CNPJ \S+|\d+ parcelas|\S+/g) ?? []) {
    const forte = /^R\$|^\d+ parcelas$/.test(palavra);
    const wPalavra = largura(f.ctx, palavra, o.size, forte);
    if (cursor > x && cursor + wPalavra > x + w) {
      cursor = x;
      base += o.entrelinha;
    }
    cursor += escreve(f, `${palavra} `, cursor, base, { size: o.size, forte });
  }
  return base;
}

// ───────────────────────── página 1 ─────────────────────────

/** A frase que o síndico lê em voz alta na assembleia, com a validade embaixo. */
function faixaDaParcela(f: Folha, { pagina, escolha }: Dados, l: LinhaCondominio, y: number): number {
  const unidade = porUnidade(l);
  const h = unidade ? 154 : 133;
  faixaCor(f, y, h, COR.azul);

  const valor = dinheiro(l.parcela);
  escreve(f, parcelas(l).replace(valor, "").trim(), M, y + 33, { size: 16, forte: true, cor: COR.branco });
  // O "R" grande tem uma folga à esquerda: sem descontar, ele sai do alinhamento.
  escreve(f, valor, M - 2, y + 82, { size: 48, forte: true, cor: COR.branco, spacing: -1.3 });
  escreve(f, total(l), M, y + 111, { size: 16, forte: true, cor: COR.branco });
  if (unidade) {
    const quantas = escolha.unidades === 1 ? "1 unidade" : `${escolha.unidades!.toLocaleString("pt-BR")} unidades`;
    escreve(f, `${unidade}, com ${quantas}`, M, y + 132, { size: 12, cor: COR.sobreAzul });
  }

  faixaCor(f, y + h, 53, C.darkBlue);
  escreve(f, validade(pagina.validaAte, VALIDADE_LINK_DIAS), M, y + h + 23, { size: 13.5, forte: true, cor: COR.branco });
  escreve(f, SUJEITA, M, y + h + 40, { size: 12, cor: COR.sobreAzul });
  return y + h + 53;
}

function detalhe(f: Folha, { escolha }: Dados, l: LinhaCondominio, y: number): number {
  resumo(escolha, l).forEach((item, i) => {
    if (i > 0) fio(f, y);
    const base = y + 20.5;
    escreve(f, item.rotulo, M, base, { size: 13 });
    escreve(f, item.valor, 0, base, { size: 14, forte: true, tabular: true, ate: COL_MAIOR });
    if (item.nota) escreve(f, item.nota, 0, base + 17, { size: 11.5, cor: COR.apoio, tabular: true, ate: COL_MAIOR });
    y += item.nota ? 47 : 31;
  });
  return y;
}

/** Todos os prazos para o mesmo valor e a mesma carência: o que o conselho compara. */
function tabelaDePrazos(f: Folha, { pagina, escolha }: Dados, y: number): number {
  y = subtitulo(
    f,
    `Todos os prazos para ${dinheiro(escolha.valor)}`,
    y,
    `Em todos, a primeira parcela vence ${primeiraParcela(escolha.carencia)}.`,
  );

  const linhas = simularCondominio(escolha, pagina.condicoes);
  const colunas: { nome: string; valor: (l: LinhaCondominio) => string }[] = [
    { nome: "Prazo", valor: (l) => `${l.meses} meses` },
    { nome: "Taxa ao mês", valor: (l) => porcento(l.taxaAm) },
    { nome: "Parcela (R$)", valor: (l) => comCentavos(l.parcela) },
    { nome: "Total (R$)", valor: (l) => comCentavos(l.total) },
    { nome: "CET ao ano", valor: (l) => porcento(l.taxaAa) },
  ];

  // Cada coluna tem a largura do maior texto dela; a sobra vira vão igual.
  const size = 12;
  const corpoNome = 11;
  const larguras = colunas.map((c) =>
    Math.max(largura(f.ctx, c.nome, corpoNome), ...linhas.map((l) => largura(f.tab, c.valor(l), size, true))),
  );
  const vao = (LARGURA - larguras.reduce((a, b) => a + b, 0)) / (colunas.length - 1);
  const ate = larguras.map((_, i) => M + larguras.slice(0, i + 1).reduce((a, b) => a + b, 0) + vao * i);

  y += 27;
  colunas.forEach((c, i) =>
    escreve(f, c.nome, M, y, { size: corpoNome, cor: COR.apoio, ate: i === 0 ? undefined : ate[i] }),
  );
  y += 9;

  const altura = 28;
  linhas.forEach((l, n) => {
    const forte = l.meses === escolha.meses;
    if (forte) faixaCor(f, y, altura, COR.azulClaro);
    else if (n === 0 || linhas[n - 1]!.meses !== escolha.meses) fio(f, y);
    colunas.forEach((c, i) =>
      escreve(f, c.valor(l), M, y + 18.5, { size, forte, tabular: true, ate: i === 0 ? undefined : ate[i] }),
    );
    y += altura;
  });
  return y;
}

function paginaDaSimulacao(f: Folha, d: Dados): number {
  const { pagina, escolha } = d;
  const { nome, cnpj } = pagina.condominio;
  const l = linhaEscolhida(escolha, pagina.condicoes);

  topo(f, "Simulação de crédito");
  let y = titulo(f, `Crédito para ${oCondominio(nome)}`, 94);
  if (cnpj) {
    y += 22;
    escreve(f, `CNPJ ${maskCnpj(cnpj)}`, M, y, { size: 12.5, cor: COR.apoio });
  }
  y = faixaDaParcela(f, d, l, y + 24);
  y = detalhe(f, d, l, y + 12);

  y = escreveParagrafo(f, SEM_IOF, M, y + 16, LARGURA, { size: 12, entrelinha: 17 });
  y = escreveParagrafo(f, SOBRE_O_CET, M, y + 24, LARGURA, { size: 12, entrelinha: 17 });

  // Com um prazo só, a tabela repetiria o detalhe.
  if (pagina.condicoes.prazos.length > 1) y = tabelaDePrazos(f, d, y + 42);
  return y + 30;
}

// ───────────────────────── página 2 ─────────────────────────

/** Lista para riscar à caneta: quadradinho, nome e onde conseguir. */
function documentos(f: Folha, lista: readonly DocumentoCondominio[], y: number): number {
  const recuo = 23;
  lista.forEach((doc, i) => {
    if (i > 0) y += 24;
    caixa(f.ctx, M, y - 10.5, 12, 12, { r: 2, border: COR.apoio, borderWidth: 0.9 });
    escreve(f, doc.nome, M + recuo, y, { size: 13, forte: true });
    y = escreveParagrafo(f, doc.detalhe, M + recuo, y + 17, LARGURA - recuo, { size: 12, entrelinha: 16.5 });
  });
  return y;
}

/** O texto pronto fica numa moldura: é o que se copia para a convocação e para a ata. */
function ata(f: Folha, { pagina, escolha }: Dados, y: number): number {
  y = subtitulo(f, "Texto para a ata da assembleia", y, APOIO_DA_ATA);
  const recuo = 15;
  const corpo = { size: 12, entrelinha: 17.5 };
  const paragrafo = (s: string, base: number) => paragrafoComValores(f, s, M + recuo, base, LARGURA - recuo * 2, corpo);
  const rotulo = (s: string, base: number) => escreve(f, s, M + recuo, base, { size: 12, forte: true, cor: COR.azul });

  const inicio = y + 16;
  y = inicio + 25;
  rotulo("Na pauta da convocação", y);
  y = paragrafo(PAUTA_DA_ATA, y + 18) + 28;
  rotulo("Na ata", y);
  y -= 7;
  for (const p of textoDaAta({ ...pagina.condominio, escolha, linha: linhaEscolhida(escolha, pagina.condicoes) })) {
    y = paragrafo(p, y + 25);
  }
  y += 18;
  caixa(f.ctx, M, inicio, LARGURA, y - inicio, { r: 8, border: COR.fio, borderWidth: 1.2 });
  y = escreveParagrafo(f, SOBRE_A_CESSAO, M, y + 26, LARGURA, { size: 12, entrelinha: 17 });
  return escreveParagrafo(f, SOBRE_A_ASSEMBLEIA, M, y + 24, LARGURA, { size: 12, entrelinha: 17 });
}

function contato(f: Folha, { pagina, url }: Dados, y: number): number {
  fundoAteOFim(f, y, COR.azulClaro);
  y += 35;
  const { nome, numero } = pagina.contato;
  escreve(f, `Ficou com alguma dúvida? Fale com ${nome ?? "a Credios"}.`, M, y, { size: 15, forte: true });
  y += 25;
  const x = M + escreveLink(f, `WhatsApp ${formatPhoneNacional(numero)}`, whatsappUrl(numero)!, M, y, 14) + 28;
  escreveLink(f, "Simule outros valores", url, x, y, 14);
  y += 21;
  // O endereço também escrito, para quem recebeu o papel impresso.
  escreve(f, url.replace(/^https?:\/\//, "").replace(/\?.*$/, ""), M, y, { size: 11.5, cor: COR.apoio });
  return escreveParagrafo(f, DEPENDE, M, y + 26, LARGURA, { size: 11.5, entrelinha: 16.5 }) + 26;
}

function paginaDoQueFalta(f: Folha, d: Dados): number {
  topo(f, "Documentos e assembleia");
  let y = 94;
  for (const passo of [PASSOS.aprovacao, PASSOS.assinatura]) {
    y = subtitulo(f, passo.titulo, y, passo.apoio);
    y = documentos(f, passo.documentos, y + 28) + 40;
  }
  return contato(f, d, ata(f, d, y) + 28);
}

// ───────────────────────── arquivo ─────────────────────────

/** "Simulacao_Credios_Edificio_Aurora_24_meses.pdf" */
export function nomeArquivoSimulacaoCondominio(nome: string, meses: number): string {
  const limpo = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .slice(0, 50)
    .replace(/^_+|_+$/g, "");
  return `Simulacao_Credios_${limpo || "Condominio"}_${meses}_meses.pdf`;
}

export function renderSimulacaoCondominioLinkPdf(d: Dados): Promise<Uint8Array> {
  return montarPdf(
    {
      titulo: `Simulação de crédito para ${oCondominio(d.pagina.condominio.nome)}`,
      assunto: "Simulação de crédito para condomínio",
    },
    [(f) => paginaDaSimulacao(f, d), (f) => paginaDoQueFalta(f, d)],
  );
}
