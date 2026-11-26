import { PDFDocument, StandardFonts } from "pdf-lib";

import type { PropostaFaixaResult, Range } from "./faixa";
import {
  ansi,
  brl,
  C,
  cabecalhoCredios,
  caixa,
  caixaAviso,
  carregarLogo,
  CW,
  type Ctx,
  dataBr,
  gradeFatos,
  hex,
  itemInfo,
  largura,
  linha,
  MX,
  PAGE_H,
  PAGE_W,
  paragrafo,
  pct,
  quebra,
  rotulo,
  text,
} from "./pdf-credios";

// ═══════════════════════════════════════════════════════════
// SIMULAÇÃO INDICATIVA (CGI) em PDF, gerada no servidor — a mesma peça da
// proposta em faixa do consultor (src/components/leads/proposta-faixa-pdf.tsx),
// mas pronta como arquivo pra Heloísa enviar pelo WhatsApp. Números do mesmo
// motor (faixa.ts) e das faixas do admin (/configuracoes/simulacao).
//
// Decisão do owner (26/11/2026): vai pra todo cliente que responde a
// Heloísa, apresentada como INDICATIVA — serve pra noção de prazos e
// parcelas; valores reais dependem da análise de crédito.
// ═══════════════════════════════════════════════════════════

const faixaPct = (r: Range, dec = 2) => `${pct(r.min, dec)} a ${pct(r.max, dec)}`;
const faixaBrl = (r: Range) => `${brl(r.min)} a ${brl(r.max)}`;

function maskCpf(cpf: string): string | null {
  const d = (cpf ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.***.***-${d.slice(9)}` : null;
}

function rodape(ctx: Ctx, pagina: string) {
  const y = PAGE_H - 50;
  linha(ctx, MX, MX + CW, y, C.grayBorder);
  paragrafo(
    ctx,
    "Simulação indicativa, sujeita à análise de crédito. Taxa, prazo e valor final dependem da avaliação da instituição e do perfil do cliente. Não constitui proposta formal nem aprovação de crédito.",
    MX,
    y + 7,
    CW * 0.66,
    { size: 6.4, color: C.graySoft, lh: 9 },
  );
  text(ctx, `Credios · crédito com garantia de imóvel · ${pagina}`, MX, y + 7, {
    size: 6.6,
    color: C.grayMid,
    align: "right",
    width: CW,
  });
}

/** Faixa azul com a faixa de parcela do prazo sugerido. */
function destaqueParcela(ctx: Ctx, sim: PropostaFaixaResult, yTop: number): number {
  const h = 46;
  caixa(ctx, MX, yTop, CW, h, { r: 8, fill: C.primary });
  rotulo(ctx, "Faixa estimada de parcela", MX + 16, yTop + 13, { color: C.white, size: 6.8 });
  text(ctx, `${sim.prazoDestaque} meses · Tabela Price`, MX + 16, yTop + 25, {
    size: 8,
    color: hex("#D6E0FA"),
  });
  const a = brl(sim.parcelaDestaque.min);
  const meio = "  a  ";
  const b = brl(sim.parcelaDestaque.max);
  const wa = largura(ctx, a, 15, true);
  const wm = largura(ctx, meio, 9.5);
  const wb = largura(ctx, b, 15, true);
  let x = MX + CW - 16 - wa - wm - wb;
  text(ctx, a, x, yTop + 15, { size: 15, bold: true, color: C.white });
  x += wa;
  text(ctx, meio, x, yTop + 19, { size: 9.5, color: hex("#D6E0FA") });
  x += wm;
  text(ctx, b, x, yTop + 15, { size: 15, bold: true, color: C.white });
  return yTop + h;
}

/** Tabela Prazo × faixa de parcela (meia largura). Devolve o y final. */
function tabelaFaixa(
  ctx: Ctx,
  titulo: string,
  coluna: string,
  sim: PropostaFaixaResult,
  extrai: (l: PropostaFaixaResult["linhas"][number]) => Range,
  x0: number,
  w: number,
  yTop: number,
): number {
  rotulo(ctx, titulo, x0, yTop, { color: C.darkBlue, size: 7.4 });
  let y = yTop + 15;
  const pad = 7;
  const wPrazo = w * 0.36;
  rotulo(ctx, "Prazo", x0 + pad, y);
  rotulo(ctx, coluna, x0 + wPrazo, y, { align: "right", width: w - wPrazo - pad });
  y += 12;
  linha(ctx, x0, x0 + w, y, C.grayBorder, 0.9);
  const rowH = 19;
  for (const l of sim.linhas) {
    if (l.destaque) {
      ctx.page.drawRectangle({ x: x0, y: PAGE_H - y - rowH, width: w, height: rowH, color: C.lightBlue });
    }
    const wp = text(ctx, `${l.prazo} meses`, x0 + pad, y + 6, { size: 8.6, bold: l.destaque });
    if (l.destaque) {
      rotulo(ctx, "sugerido", x0 + pad + wp + 5, y + 7.5, { color: C.primary, size: 5.6 });
    }
    text(ctx, faixaBrl(extrai(l)), x0 + wPrazo, y + 6, {
      size: 8.4,
      bold: l.destaque,
      color: l.destaque ? C.black : C.grayDark,
      align: "right",
      width: w - wPrazo - pad,
    });
    y += rowH;
    linha(ctx, x0, x0 + w, y, C.grayBorder, 0.4);
  }
  return y;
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

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logoBytes = carregarLogo();
  const logo = logoBytes ? await doc.embedPng(logoBytes) : null;

  const primeiro = sim.clientName.trim().split(/\s+/)[0] ?? sim.clientName;
  const idx = sim.indexation === "pos" ? " + IPCA" : "";
  const cpf = maskCpf(sim.clientCPF);

  // ═════════════ PÁGINA 1 — a simulação ═════════════
  // Fundo branco explícito: sem ele, alguns visualizadores (prévia de
  // anexo, conversores) mostram a página transparente como preta.
  const novaPagina = () => {
    const pg = doc.addPage([PAGE_W, PAGE_H]);
    pg.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: C.white });
    return pg;
  };
  const ctx: Ctx = { doc, page: novaPagina(), font, bold, logo };
  let y = cabecalhoCredios(ctx, [
    `Data da simulação: ${dataBr(sim.generatedAt)}`,
    `Simulação ${sim.simulationId} · válida até ${dataBr(sim.validUntil)}`,
  ]);

  text(ctx, `Olá, ${primeiro}!`, MX, y, { size: 16, bold: true });
  y += 23;
  rotulo(ctx, "Simulação indicativa", MX, y, { color: C.primary, size: 7 });
  y += 12;
  y +=
    paragrafo(
      ctx,
      "Esta é a sua simulação indicativa de crédito com garantia de imóvel. Ela serve para você ter uma noção dos prazos e das parcelas. Os valores reais — taxa, parcela, CET, seguros e impostos — dependem da análise de crédito e da avaliação do imóvel e podem mudar. Gratuita e sem compromisso.",
      MX,
      y,
      CW,
      { size: 8.4, color: C.grayDark, lh: 12.6 },
    ) + 10;

  y = gradeFatos(ctx, [
    { label: "Nome", valor: sim.clientName, span: 2 },
    { label: "Tipo", valor: sim.tipoPessoa },
    { label: "Modalidade", valor: sim.modalidadeLabel },
  ], y) + 7;
  y = gradeFatos(ctx, [
    { label: "Valor líquido", valor: brl(sim.creditAmount), forte: true },
    { label: "IOF estimado", valor: brl(sim.iof) },
    { label: "Total financiado", valor: brl(sim.totalTomado) },
    { label: "Prazo máximo", valor: `${sim.prazoMaximo} meses` },
  ], y) + 7;
  y = gradeFatos(ctx, [
    { label: `Taxa estimada a.m.${idx}`, valor: faixaPct(sim.taxaAm), forte: true },
    { label: "Taxa estimada a.a.", valor: faixaPct(sim.taxaAa) },
    { label: "CET estimado a.m.", valor: faixaPct(sim.cetAm) },
    { label: "CET estimado a.a.", valor: faixaPct(sim.cetAa) },
  ], y) + 7;
  y = gradeFatos(ctx, [
    { label: "Sistemas", valor: "Price / SAC" },
    { label: "Renda mín. sugerida", valor: brl(sim.rendaMinimaSugerida) },
    { label: "Comprometimento base", valor: `${sim.comprometimentoRendaPct}% da renda` },
    { label: "LTV", valor: pct(sim.ltv, 1) },
  ], y) + 12;

  y = destaqueParcela(ctx, sim, y) + 16;

  const gap = 18;
  const wTab = (CW - gap) / 2;
  const yPrice = tabelaFaixa(ctx, "Tabela Price", "Parcela mensal", sim, (l) => l.price, MX, wTab, y);
  const ySac = tabelaFaixa(ctx, "Tabela SAC", "1ª parcela", sim, (l) => l.sacPrimeira, MX + wTab + gap, wTab, y);
  y = Math.max(yPrice, ySac) + 10;

  y +=
    paragrafo(
      ctx,
      `Os valores em faixa (R$ X a R$ Y) mostram a variação conforme a taxa estimada (${faixaPct(sim.taxaAm)} a.m.${idx}), e não a evolução da parcela no tempo. Na Price a parcela é a mesma do início ao fim; na SAC a primeira parcela é a maior e elas diminuem ao longo do contrato. A linha de ${sim.prazoDestaque} meses é o cenário sugerido.${cpf ? ` CPF do titular: ${cpf}.` : ""}`,
      MX,
      y,
      CW,
      { size: 7.4, color: C.grayMid, lh: 11 },
    ) + 10;

  caixaAviso(
    ctx,
    "Aviso. Simulação indicativa, sujeita à análise de crédito. As condições podem mudar sem aviso prévio. Não contempla custos operacionais, de avaliação do imóvel e de cartório, informados na proposta formal após a análise.",
    y,
  );
  rodape(ctx, "1/2");

  // ═════════════ PÁGINA 2 — entenda a simulação ═════════════
  ctx.page = novaPagina();
  y = cabecalhoCredios(ctx, [
    `Data da simulação: ${dataBr(sim.generatedAt)}`,
    `Simulação ${sim.simulationId} · informações complementares`,
  ]);
  text(ctx, "Entenda a sua simulação", MX, y, { size: 13, bold: true });
  y += 19;
  text(ctx, "Os principais conceitos para você comparar propostas com segurança.", MX, y, {
    size: 8.4,
    color: C.grayDark,
  });
  y += 22;

  y = itemInfo(ctx, 1, "Parcela", "É o valor pago todo mês para reduzir o saldo devedor: amortização + juros. A amortização abate a dívida; os juros remuneram a operação e variam por instituição, produto, perfil e prazo.", y);
  y = itemInfo(ctx, 2, "Prestação", "É o valor total do boleto mensal: a parcela somada aos seguros obrigatórios (MIP e DFI) e à tarifa mensal de administração da instituição.", y);
  y = itemInfo(ctx, 3, "Tabela Price x Tabela SAC", "Na Price as parcelas são iguais do início ao fim. Na SAC a primeira parcela é maior e elas diminuem ao longo do contrato — exige mais renda no começo, mas o custo total tende a ser menor.", y);
  y = itemInfo(ctx, 4, "Seguros MIP e DFI", "São obrigatórios em operações com garantia de imóvel. O MIP (Morte e Invalidez Permanente) quita o saldo devedor em caso de falecimento ou invalidez. O DFI (Danos Físicos ao Imóvel) protege contra incêndio, alagamento, desmoronamento e eventos parecidos.", y);
  y = itemInfo(ctx, 5, "CET — Custo Efetivo Total", "Reúne em uma única taxa todos os custos da operação: juros, IOF, seguros e tarifas. É o número certo para comparar propostas de instituições diferentes.", y);
  y = itemInfo(ctx, 6, "IOF e demais custos", "O IOF é um imposto federal sobre operações de crédito (estimado nesta simulação). Custos de cartório, avaliação do imóvel e despesas operacionais não estão incluídos e entram na proposta formal após a análise.", y);
  y = itemInfo(ctx, 7, "Por que a taxa aparece como faixa?", `A taxa final é definida pela instituição depois da análise do seu perfil, da renda comprovada e da avaliação do imóvel. Esta simulação usa a modalidade ${sim.indexation === "pos" ? "pós-fixada (IPCA + taxa)" : "pré-fixada"}, com taxa estimada de ${faixaPct(sim.taxaAm)} a.m.${idx} — a posição exata dentro da faixa depende da operação aprovada.`, y);

  // Bloco institucional
  y += 4;
  const instTxt =
    "Há mais de 7 anos a Credios estrutura operações de crédito com garantia de imóvel: já são mais de R$ 100 milhões originados para mais de 500 clientes, com 90% de taxa de aprovação. Levamos o seu caso a mais de 30 instituições parceiras, colocamos as propostas para competir, negociamos taxas e condições e acompanhamos cada etapa — análise, avaliação do imóvel, cartório — até o recurso cair na sua conta. Simular, comparar e negociar não custa nada para você.";
  const instLinhas = quebra(ctx, instTxt, 8.3, CW - 32);
  const instH = 16 + 14 + instLinhas.length * 12.4 + 12 + 30 + 12;
  caixa(ctx, MX, y, CW, instH, { r: 8, fill: C.lightBlue });
  text(ctx, "Assessoria Credios — do primeiro contato ao crédito na conta", MX + 16, y + 14, {
    size: 10,
    bold: true,
    color: C.darkBlue,
  });
  instLinhas.forEach((l, i) => text(ctx, l, MX + 16, y + 30 + i * 12.4, { size: 8.3, color: C.grayDark }));
  const yStats = y + 30 + instLinhas.length * 12.4 + 10;
  [
    ["R$ 100M+", "originados"],
    ["500+", "clientes atendidos"],
    ["90%", "de aprovação"],
    ["30+", "instituições parceiras"],
  ].forEach(([n, l], i) => {
    const sx = MX + 16 + i * ((CW - 32) / 4);
    text(ctx, n!, sx, yStats, { size: 12, bold: true, color: C.primary });
    rotulo(ctx, l!, sx, yStats + 17, { size: 6.3 });
  });

  rodape(ctx, "2/2");
  return doc.save();
}
