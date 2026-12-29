import type { PropostaFaixaResult, Range } from "./faixa";
import { pctTaxa, taxaAPartirDe } from "./faixa-config";
import {
  COL_MAIOR,
  COL_MENOR,
  COR,
  corpoDosValores,
  corpoQueCabe,
  escreve,
  escreveLink,
  escreveNome,
  escreveParagrafo,
  escreveTrechos,
  faixaCor,
  fio,
  type Folha,
  fundoAteOFim,
  LARGURA,
  larguraTrechos,
  M,
  type Trecho,
  valorGrande,
} from "./faixa-pdf-base";
import {
  dataBr,
  linhaDestaque,
  maisIpca,
  notaDaConta,
  oQueOCetInclui,
  pct,
  prazoEmAnos,
  reais,
  rotuloParcela,
} from "./faixa-texto";

// ═══════════════════════════════════════════════════════════
// As páginas da simulação de CGI. A primeira é a mesma nas duas peças
// (Heloísa e consultor); só mudam o título e com quem o cliente fala. A
// segunda, só do consultor, é o material da conversa.
//
// A página é uma tabela só: toda conta tem uma coluna "na menor taxa" e uma
// "na maior taxa", sempre no mesmo lugar, de cima a baixo. Assim nenhum
// número é uma faixa ("de X a Y") e as duas pontas aparecem sempre juntas.
// A cor cheia fica só na linha do dinheiro: a parcela do prazo sugerido.
// ═══════════════════════════════════════════════════════════

type Documento = "Simulação" | "Proposta";
type Alvo = { texto: string; url: string };
export type Chamada = { titulo: string; alvos: Alvo[] };

/** Uma taxa só (mínima igual à máxima): a página fica com uma coluna. */
const taxaUnica = (sim: PropostaFaixaResult) => sim.taxaAm.min === sim.taxaAm.max;

/** "20 anos"; os meses quando o prazo não fecha em anos inteiros. */
const nomePrazo = (meses: number) => prazoEmAnos(meses) ?? `${meses} meses`;

function subtitulo(f: Folha, s: string, y: number, apoio?: string): number {
  escreve(f, s, M, y, { size: 15.5, forte: true, spacing: -0.15 });
  if (!apoio) return y;
  return escreveParagrafo(f, apoio, M, y + 19, LARGURA, { size: 12, entrelinha: 17 });
}

/** Um valor em reais em cada coluna. */
function emReais(f: Folha, sim: PropostaFaixaResult, base: number, r: Range, forte = false) {
  const o = { size: 14.5, forte, tabular: true };
  if (!taxaUnica(sim)) escreve(f, reais(r.min), 0, base, { ...o, ate: COL_MENOR });
  escreve(f, reais(r.max), 0, base, { ...o, ate: COL_MAIOR });
}

/** Uma linha por prazo: "15 anos  180 meses" e a parcela em cada coluna. */
function linhasDePrazo(
  f: Folha,
  sim: PropostaFaixaResult,
  y: number,
  linhas: { prazo: number; parcela: Range; forte?: boolean }[],
): number {
  const altura = linhas.length > 4 ? 28 : 33;
  linhas.forEach((l, i) => {
    if (i > 0) fio(f, y);
    const base = y + altura / 2 + 5;
    const w = escreve(f, nomePrazo(l.prazo), M, base, { size: 14.5, forte: l.forte });
    if (prazoEmAnos(l.prazo)) escreve(f, `${l.prazo} meses`, M + w + 7, base, { size: 11.5, cor: COR.apoio });
    emReais(f, sim, base, l.parcela, l.forte);
    y += altura;
  });
  return y;
}

function cabecalhoColunas(f: Folha, sim: PropostaFaixaResult, base: number, cor = COR.apoio) {
  if (taxaUnica(sim)) return;
  escreve(f, "na menor taxa", 0, base, { size: 12, cor, ate: COL_MENOR });
  escreve(f, "na maior taxa", 0, base, { size: 12, cor, ate: COL_MAIOR });
}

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

// ───────────────────────── página 1 ─────────────────────────

/** A linha do dinheiro: a parcela no prazo sugerido, nas duas taxas. */
function faixaDaParcela(f: Folha, sim: PropostaFaixaResult, y: number): number {
  const h = 124;
  faixaCor(f, y, h, COR.azul);
  escreve(f, "E paga por mês", M, y + 33, { size: 14.5, forte: true, cor: COR.branco });
  escreve(f, rotuloParcela(sim), 0, y + 33, { size: 12, cor: COR.sobreAzul, ate: COL_MAIOR });

  const base = y + 82;
  const anos = prazoEmAnos(sim.prazoDestaque);
  escreve(f, nomePrazo(sim.prazoDestaque), M, base, { size: 22, forte: true, cor: COR.branco, spacing: -0.4 });
  if (anos) escreve(f, `${sim.prazoDestaque} meses`, M, base + 20, { size: 12, cor: COR.sobreAzul });

  const { min, max } = sim.parcelaDestaque;
  const unica = taxaUnica(sim);
  const size = corpoDosValores(f, [min, max], 40, unica ? 220 : COL_MAIOR - COL_MENOR - 20);
  const cores = { size, cor: COR.branco, corCifrao: COR.sobreAzul };
  if (!unica) valorGrande(f, min, 0, base, { ...cores, ate: COL_MENOR });
  valorGrande(f, max, 0, base, { ...cores, ate: COL_MAIOR });
  cabecalhoColunas(f, sim, base + 20, COR.sobreAzul);
  return y + h;
}

/** Os outros prazos, nas mesmas colunas da parcela. */
function outrosPrazos(f: Folha, sim: PropostaFaixaResult, y: number): number {
  const linhas = sim.linhas.filter((l) => !l.destaque).reverse();
  if (linhas.length === 0) return y;
  y = subtitulo(
    f,
    "Se você preferir outro prazo",
    y + 38,
    "Com menos tempo, a parcela sobe e você paga menos juros no total.",
  );
  return linhasDePrazo(f, sim, y + 11, linhas.map((l) => ({ prazo: l.prazo, parcela: l.price })));
}

/** Juros e CET, ainda nas mesmas colunas. O CET muda com o prazo: o título diz qual. */
function taxas(f: Folha, sim: PropostaFaixaResult, y: number): number {
  const idx = maisIpca(sim.indexation);
  const unica = taxaUnica(sim);
  const larguraMenor = COL_MENOR - M - 44;
  const larguraMaior = COL_MAIOR - COL_MENOR - 14;

  const taxa = (inteira: string, numero: string): Trecho[] => {
    const [antes, depois] = inteira.split(numero) as [string, string];
    return [[antes], [numero, true], [depois]];
  };
  const minima = pctTaxa(sim.taxaAm.min);
  const maxima = pctTaxa(sim.taxaAm.max);
  const aPartir = taxa(taxaAPartirDe(sim.taxaAm.min, sim.indexation), minima);
  const ate = taxa(`até ${maxima} a.m.${idx}`, maxima);
  const cet = (v: number, unidade: string): Trecho[] => [[pct(v), true], [` ${unidade}${idx}`]];

  let size = 12.5;
  while (
    size > 10.5 &&
    (larguraTrechos(f, aPartir, size) > (unica ? LARGURA - 44 : larguraMenor) ||
      larguraTrechos(f, ate, size) > larguraMaior ||
      larguraTrechos(f, cet(sim.cetAa.max, "ao ano"), size) > larguraMaior)
  ) {
    size -= 0.25;
  }

  y = subtitulo(f, `As taxas em ${nomePrazo(sim.prazoDestaque)}`, y + 35) + 27;
  escreve(f, "Juros", M, y, { size: 13 });
  escreveTrechos(f, aPartir, y, { size, ate: unica ? COL_MAIOR : COL_MENOR });
  if (!unica) escreveTrechos(f, ate, y, { size, ate: COL_MAIOR });
  fio(f, y + 12.5);

  y += 34;
  escreve(f, "Custo total (CET)", M, y, { size: 13 });
  // Quebra em duas linhas quando encostaria no CET ao ano da menor taxa.
  const aoAno = larguraTrechos(f, cet(unica ? sim.cetAa.max : sim.cetAa.min, "ao ano"), size);
  const fimDoRotulo = escreveParagrafo(
    f,
    oQueOCetInclui(sim),
    M,
    y + 18,
    (unica ? COL_MAIOR : COL_MENOR) - M - aoAno - 10,
    { size: 11.5, entrelinha: 15, cor: COR.apoio },
  );
  if (!unica) {
    escreveTrechos(f, cet(sim.cetAm.min, "ao mês"), y, { size, ate: COL_MENOR });
    escreveTrechos(f, cet(sim.cetAa.min, "ao ano"), y + 18, { size, ate: COL_MENOR });
  }
  escreveTrechos(f, cet(sim.cetAm.max, "ao mês"), y, { size, ate: COL_MAIOR });
  escreveTrechos(f, cet(sim.cetAa.max, "ao ano"), y + 18, { size, ate: COL_MAIOR });
  return Math.max(y + 18, fimDoRotulo);
}

/** Com quem falar e as condições, sobre o fundo claro que fecha a página. */
function fecho(f: Folha, y: number, chamada: Chamada, condicoes: string, numero: string): number {
  fundoAteOFim(f, y, COR.azulClaro);
  // Encolhe um pouco para caber numa linha; nome comprido quebra em duas.
  const cabe = corpoQueCabe(f, chamada.titulo, 15, LARGURA, true);
  const size = cabe < 13.5 ? 15 : cabe;
  y = escreveParagrafo(f, chamada.titulo, M, y + 35, LARGURA, { size, entrelinha: 20, forte: true, cor: COR.tinta });
  y += 25;
  let x = M;
  for (const alvo of chamada.alvos) {
    const corpo = corpoQueCabe(f, alvo.texto, 14, LARGURA, true);
    if (x > M && x + larguraTrechos(f, [[alvo.texto, true]], corpo) > M + LARGURA) {
      x = M;
      y += 23;
    }
    x += escreveLink(f, alvo.texto, alvo.url, x, y, corpo) + 28;
  }
  y = escreveParagrafo(f, condicoes, M, y + 30, LARGURA, { size: 11.5, entrelinha: 16.5 });
  escreve(f, numero, M, y + 22, { size: 11.5, cor: COR.apoio });
  return y + 22 + 24;
}

export function primeiraPagina(
  f: Folha,
  sim: PropostaFaixaResult,
  o: { documento: Documento; titulo: string; chamada: Chamada },
): number {
  topo(f, `Válida até ${dataBr(sim.validUntil)}`);
  escreve(f, o.titulo, M, 87, { size: 12.5, cor: COR.apoio });
  let y = escreveNome(f, sim.clientName, 110.5, 20);

  y += 39;
  escreve(f, "Você recebe", M, y, { size: 14.5, forte: true });
  y += 53;
  valorGrande(f, sim.creditAmount, M, y, { size: 56, cor: COR.tinta, corCifrao: COR.apoio });
  y += 25;
  const imovel = sim.propertyValue > 0 ? ` de ${reais(sim.propertyValue)}` : "";
  escreve(f, `com a garantia do seu imóvel${imovel}`, M, y, { size: 13, cor: COR.apoio });

  y = faixaDaParcela(f, sim, y + 25);
  y = outrosPrazos(f, sim, y);
  y = taxas(f, sim, y);

  const condicoes = [
    "Valores estimados: a aprovação e a taxa final dependem da análise de crédito e da avaliação do imóvel.",
    ...(sim.indexation === "pos" ? ["As parcelas são corrigidas pelo IPCA, a inflação oficial."] : []),
    notaDaConta(sim, o.documento === "Proposta" ? ["tarifa mensal, quando houver"] : []),
  ].join(" ");
  return fecho(f, y + 28, o.chamada, condicoes, `${o.documento} ${sim.simulationId}, de ${dataBr(sim.generatedAt)}`);
}

// ───────────────────────── página 2 (consultor) ─────────────────────────

/** Crédito + IOF = total financiado, como uma conta de verdade. */
function contaDoCredito(f: Folha, sim: PropostaFaixaResult, y: number): number {
  if (sim.despesas) return contaComDespesas(f, sim, y);
  const partes = [
    { valor: reais(sim.creditAmount), rotulo: "você recebe" },
    { sinal: "+", valor: reais(sim.iof), rotulo: "IOF, o imposto" },
    { sinal: "=", valor: reais(sim.totalTomado), rotulo: "total financiado" },
  ];
  const vaoSinal = 38;
  const cabe = (size: number) =>
    partes.reduce((w, p) => w + larguraTrechos(f, [[p.valor, true]], size), 0) + vaoSinal * 2 <= LARGURA;
  let size = 19;
  while (size > 12 && !cabe(size)) size -= 0.5;
  let x = M;
  for (const p of partes) {
    if (p.sinal) {
      escreve(f, p.sinal, x + 13, y, { size, cor: COR.apoio });
      x += vaoSinal;
    }
    const w = escreve(f, p.valor, x, y, { size, forte: true });
    const wRotulo = escreve(f, p.rotulo, x, y + 18, { size: 11.5, cor: COR.apoio });
    x += Math.max(w, wRotulo);
  }
  return y + 18;
}

/** A mesma conta com avaliação e cartório: quatro valores não cabem lado a lado. */
function contaComDespesas(f: Folha, sim: PropostaFaixaResult, y: number): number {
  const linhas = [
    ["Você recebe", sim.creditAmount],
    ["IOF, o imposto", sim.iof],
    ["Avaliação e cartório", sim.despesas ?? 0],
    ["Total financiado", sim.totalTomado],
  ] as const;
  linhas.forEach(([rotulo, valor], i) => {
    const total = i === linhas.length - 1;
    if (total) fio(f, y - 18);
    escreve(f, rotulo, M, y, { size: 13, forte: total });
    escreve(f, reais(valor), 0, y, { size: 14.5, forte: total, tabular: true, ate: COL_MAIOR });
    y += i === linhas.length - 2 ? 28 : 24;
  });
  return y - 24;
}

/** Do que é feita a 1ª parcela, como ela termina e a renda que pede. */
function contaDaParcela(f: Folha, sim: PropostaFaixaResult, y: number): number {
  const { price, priceUltima } = linhaDestaque(sim);
  const { mip, dfi, total } = sim.seguros;
  const seguros = Math.round(total);
  // Diferença dos valores já arredondados, para a soma fechar no papel.
  const semSeguros = { min: Math.round(price.min) - seguros, max: Math.round(price.max) - seguros };
  const renda = sim.comprometimentoRendaPct / 100;

  const linhaDaConta = (rotulo: string, valor: Range, o: { nota?: string; forte?: boolean } = {}) => {
    const base = y + 20.5;
    const w = escreve(f, rotulo, M, base, { size: 13, forte: o.forte });
    if (o.nota) escreve(f, o.nota, M + w + 7, base, { size: 11.5, cor: COR.apoio });
    emReais(f, sim, base, valor, o.forte);
    y += 31;
  };

  if (seguros > 0) {
    linhaDaConta("Crédito com juros", semSeguros);
    fio(f, y);
    const quais = mip > 0 && dfi > 0 ? "de vida e do imóvel" : mip > 0 ? "de vida" : "do imóvel";
    linhaDaConta(mip > 0 && dfi > 0 ? "Seguros" : "Seguro", { min: seguros, max: seguros }, { nota: quais });
  }
  faixaCor(f, y, 31, COR.azulClaro);
  linhaDaConta("1ª parcela", price, { forte: true });
  // Sem seguros a Price não muda: a última linha repetiria a primeira.
  if (reais(priceUltima.max) !== reais(price.max)) {
    linhaDaConta("Última parcela", priceUltima, sim.indexation === "pos" ? { nota: "sem o IPCA" } : {});
    fio(f, y);
  }
  linhaDaConta("Renda sugerida", { min: price.min / renda, max: price.max / renda });
  escreve(f, `parcela em até ${sim.comprometimentoRendaPct}% da renda`, M, y + 6, { size: 11.5, cor: COR.apoio });
  return y + 6;
}

const PASSOS = [
  ["Conversa", "Ajustamos o valor e o prazo com você."],
  ["Documentos", "Você envia os do imóvel, os pessoais e os de renda."],
  ["Análise", "As instituições parceiras avaliam a sua solicitação."],
  ["Contrato", "Se aprovado, você assina e o cartório registra."],
  ["Liberação", "Depois do registro, o valor cai na sua conta."],
] as const;

function proximosPassos(f: Folha, y: number): number {
  fundoAteOFim(f, y, COR.azulClaro);
  y = subtitulo(f, "Próximos passos", y + 36) + 27;
  PASSOS.forEach(([nome, texto], i) => {
    escreve(f, String(i + 1), M, y, { size: 13, forte: true, cor: COR.azul });
    escreve(f, nome, M + 19, y, { size: 13, forte: true });
    escreve(f, texto, M + 114, y, { size: 12, cor: COR.apoio });
    y += 25;
  });
  return y - 25 + 28;
}

/** O que o consultor usa na conversa: a conta aberta, a SAC e os passos. */
export function paginaDaConversa(f: Folha, sim: PropostaFaixaResult): number {
  topo(f, `Proposta ${sim.simulationId}`);

  let y = subtitulo(
    f,
    `A conta em ${nomePrazo(sim.prazoDestaque)}`,
    92,
    "É a tabela Price, a mesma da primeira página.",
  );
  y = contaDoCredito(f, sim, y + 35);
  escreve(f, "Por mês", M, y + 34, { size: 12, cor: COR.apoio });
  cabecalhoColunas(f, sim, y + 34);
  y = contaDaParcela(f, sim, y + 41);

  const semIpca = sim.indexation === "pos" ? " (sem contar o IPCA)" : "";
  y = subtitulo(
    f,
    "Se você preferir parcelas que diminuem",
    y + 40,
    `É a tabela SAC: começa com a parcela maior, que cai ao longo do tempo${semIpca}, e você paga menos juros no total.`,
  );
  escreve(f, "1ª parcela", M, y + 26, { size: 12, cor: COR.apoio });
  cabecalhoColunas(f, sim, y + 26);
  y = linhasDePrazo(
    f,
    sim,
    y + 33,
    [...sim.linhas].reverse().map((l) => ({ prazo: l.prazo, parcela: l.sacPrimeira })),
  );
  return proximosPassos(f, y + 24);
}
