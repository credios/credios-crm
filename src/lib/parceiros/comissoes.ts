import "server-only";

import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";

import {
  leads,
  parceiroComissoes,
  parceiroInteracoes,
  parceiros,
} from "../../../db/schema";
import { db } from "@/lib/db";
import {
  ehProdutoContrato,
  PRAZO_CONDOMINIO_DIAS_CORRIDOS,
} from "@/lib/portal-parceiro/contrato/modelo";
import { comissaoContratada } from "@/lib/portal-parceiro/contrato/servico";

import { ARQUIVO_MAX_BYTES, somarDias, tipoDoArquivo } from "./arquivo";
import {
  comissaoDaOperacao,
  descreverRegra,
  pctDaComissao,
  regraDoParceiro,
  type RegraComissao,
} from "./comissao-regras";

// Comissões de parceiro: regras automáticas e leituras do admin.
//
// Decisão do owner (2026-10-13): em CGI a comissão é informada CASO A CASO —
// nada nasce sozinho, o admin registra (a tela sugere o percentual certo, ver
// `sugestaoDeComissao`). Em CONDOMÍNIO ela nasce no fechamento, já com
// vencimento: percentual sobre o valor líquido, pago de uma vez em até 10 dias
// corridos da assinatura do contrato de crédito.
//
// O percentual é o do CONTRATO em vigor na data da indicação. A tabela mudou em
// 28/12/2026, então quem assinou antes segue com os 3% que assinou.
// Convenção: no lead de condomínio, `data_fechamento` É a data de assinatura
// do contrato de crédito.

type LeadFechado = {
  id: string;
  nome: string;
  produto: string;
  parceiroId: string | null;
  valorLiberadoCentavos: number | null;
  dataFechamento: string | null;
};

type RegraDoLead =
  | {
      situacao: "ok";
      regra: RegraComissao;
      fonte: keyof typeof FONTE_ROTULO;
      /** Valor líquido liberado: a base da comissão. */
      baseCentavos: number | null;
    }
  | { situacao: "ilegivel" };

/** De onde veio o percentual. */
const FONTE_ROTULO = {
  contrato: "Contrato",
  cadastro: "Cadastro do parceiro",
  tabela: "Tabela vigente",
} as const;

/**
 * Regra que vale para uma indicação: a do contrato em vigor na data dela. Sem
 * contrato que cubra o produto, o percentual do cadastro ou a tabela vigente.
 * null = o lead não é de parceiro ou o produto não paga comissão.
 */
async function regraDoLead(leadId: string): Promise<RegraDoLead | null> {
  const [info] = await db
    .select({
      parceiroId: parceiros.id,
      produto: leads.produto,
      criadoEm: leads.createdAt,
      baseCentavos: leads.valorLiberadoCentavos,
      cgiBps: parceiros.comissaoPadraoBps,
      condominioBps: parceiros.comissaoCondominioBps,
    })
    .from(leads)
    .innerJoin(parceiros, eq(parceiros.id, leads.parceiroId))
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!info || !ehProdutoContrato(info.produto)) return null;
  const contratada = await comissaoContratada(info.parceiroId, info.produto, info.criadoEm);
  if (contratada.situacao === "ilegivel") return { situacao: "ilegivel" };
  const { baseCentavos } = info;
  if (contratada.situacao === "contrato") {
    return { situacao: "ok", regra: contratada.regra, fonte: "contrato", baseCentavos };
  }
  const bps = info.produto === "CGI" ? info.cgiBps : info.condominioBps;
  return {
    situacao: "ok",
    regra: regraDoParceiro(info.produto, bps),
    fonte: bps == null ? "tabela" : "cadastro",
    baseCentavos,
  };
}

/** Lead virou `fechado`. Cria a comissão a pagar de condomínio. */
export async function aoFecharLeadDeParceiro(lead: LeadFechado, autorId: string | null) {
  if (!lead.parceiroId || lead.produto !== "CONDOMINIO") return;
  // Sem valor liberado não há comissão: fica em "fechadas sem comissão".
  if (!lead.valorLiberadoCentavos) return;
  const [ja] = await db
    .select({ id: parceiroComissoes.id })
    .from(parceiroComissoes)
    .where(eq(parceiroComissoes.leadId, lead.id))
    .limit(1);
  if (ja) return;

  const r = await regraDoLead(lead.id);
  if (!r) return;
  if (r.situacao === "ilegivel") {
    // Sem percentual confiável não nasce comissão: um padrão suposto viraria
    // valor errado "a pagar". A operação segue na lista "fechadas sem comissão".
    await db.insert(parceiroInteracoes).values({
      parceiroId: lead.parceiroId,
      autorId,
      tipo: "evento_sistema",
      conteudo: `A comissão de ${lead.nome} não foi gerada: não deu para ler o percentual no contrato do parceiro. Um administrador precisa conferir o contrato e registrar a comissão.`,
      metadata: { kind: "comissao_a_conferir", leadId: lead.id },
    });
    return;
  }

  const { bps, valorCentavos } = comissaoDaOperacao(r.regra, lead.valorLiberadoCentavos);
  const vencimento = lead.dataFechamento
    ? somarDias(lead.dataFechamento, PRAZO_CONDOMINIO_DIAS_CORRIDOS)
    : null;
  try {
    await db.insert(parceiroComissoes).values({
      parceiroId: lead.parceiroId,
      leadId: lead.id,
      baseCentavos: lead.valorLiberadoCentavos,
      percentualBps: bps,
      valorCentavos,
      status: "a_pagar",
      vencimento,
      observacao: `Gerada automaticamente no fechamento. ${FONTE_ROTULO[r.fonte]}: ${pctDaComissao(bps)}.`,
      createdBy: autorId,
    });
  } catch (e) {
    // Outro pedido criou no mesmo instante (índice único por lead): tudo certo.
    const err = e as { code?: string; cause?: { code?: string } };
    if (err.code !== "23505" && err.cause?.code !== "23505") throw e;
    return;
  }
  await db.insert(parceiroInteracoes).values({
    parceiroId: lead.parceiroId,
    autorId,
    tipo: "evento_sistema",
    conteudo: `Comissão gerada pelo fechamento de ${lead.nome}${vencimento ? `, com vencimento em ${vencimento.split("-").reverse().join("/")}` : ""}.`,
    metadata: { kind: "comissao_automatica", leadId: lead.id },
  });
}

/**
 * O que a tela "registrar comissão" deve sugerir para uma operação: o
 * percentual da faixa certa para o valor líquido liberado. Só sugere, nada é
 * gravado. Sem o valor liberado, regra por faixa volta com `bps` nulo (não dá
 * para saber a faixa).
 *
 * null = sem sugestão: lead sem parceiro, produto que não paga comissão ou
 * percentual ilegível no contrato (o admin confere). Traz valores: quem chama
 * confere que é admin.
 */
export async function sugestaoDeComissao(leadId: string): Promise<{
  regra: RegraComissao;
  bps: number | null;
  valorCentavos: number | null;
  descricao: string;
} | null> {
  const r = await regraDoLead(leadId);
  if (!r || r.situacao === "ilegivel") return null;
  const conta = r.baseCentavos == null ? null : comissaoDaOperacao(r.regra, r.baseCentavos);
  return {
    regra: r.regra,
    bps: conta?.bps ?? (r.regra.tipo === "fixa" ? r.regra.bps : null),
    valorCentavos: conta?.valorCentavos ?? null,
    descricao: `${FONTE_ROTULO[r.fonte]}: ${descreverRegra(r.regra)}`,
  };
}

/** Lead saiu de `fechado` (reaberto): comissão ainda não paga é cancelada. */
export async function aoReabrirLeadDeParceiro(leadId: string) {
  await db
    .update(parceiroComissoes)
    .set({ status: "cancelada", leadId: null, updatedAt: new Date() })
    .where(
      and(
        eq(parceiroComissoes.leadId, leadId),
        inArray(parceiroComissoes.status, ["prevista", "a_pagar"]),
      ),
    );
}

/** Todas as comissões (admin), mais recentes primeiro. */
export async function listarTodasAsComissoes() {
  return db
    .select({
      id: parceiroComissoes.id,
      parceiroId: parceiroComissoes.parceiroId,
      parceiroNome: parceiros.nome,
      pixChave: parceiros.pixChave,
      leadId: parceiroComissoes.leadId,
      leadNome: leads.nome,
      produto: leads.produto,
      descricao: parceiroComissoes.descricao,
      baseCentavos: parceiroComissoes.baseCentavos,
      percentualBps: parceiroComissoes.percentualBps,
      valorCentavos: parceiroComissoes.valorCentavos,
      status: parceiroComissoes.status,
      vencimento: parceiroComissoes.vencimento,
      pagoEm: parceiroComissoes.pagoEm,
      temComprovante: sql<boolean>`${parceiroComissoes.comprovante} is not null`,
      temNota: sql<boolean>`${parceiroComissoes.notaFiscal} is not null`,
      createdAt: parceiroComissoes.createdAt,
    })
    .from(parceiroComissoes)
    .innerJoin(parceiros, eq(parceiros.id, parceiroComissoes.parceiroId))
    .leftJoin(leads, eq(leads.id, parceiroComissoes.leadId))
    .where(ne(parceiroComissoes.status, "cancelada"))
    .orderBy(desc(parceiroComissoes.createdAt))
    .limit(1000);
}

/** Operações fechadas com parceiro e SEM comissão registrada — a fila do
 *  "caso a caso": o admin precisa decidir o valor de cada uma. */
export async function fechadosSemComissao() {
  return db
    .select({
      leadId: leads.id,
      leadNome: leads.nome,
      produto: leads.produto,
      parceiroId: parceiros.id,
      parceiroNome: parceiros.nome,
      valorLiberadoCentavos: leads.valorLiberadoCentavos,
      dataFechamento: leads.dataFechamento,
    })
    .from(leads)
    .innerJoin(parceiros, eq(parceiros.id, leads.parceiroId))
    .leftJoin(parceiroComissoes, eq(parceiroComissoes.leadId, leads.id))
    .where(and(eq(leads.status, "fechado"), isNull(parceiroComissoes.id)))
    .orderBy(desc(leads.dataFechamento))
    .limit(200);
}

// ── Arquivos (comprovante de pagamento, nota fiscal) ─────────────────────────

export async function lerUpload(
  arquivo: unknown,
): Promise<{ ok: true; bytes: Buffer; mime: string; nome: string } | { ok: false; erro: string }> {
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { ok: false, erro: "Selecione um arquivo." };
  }
  if (arquivo.size > ARQUIVO_MAX_BYTES) return { ok: false, erro: "O arquivo passa de 4 MB. Envie um PDF ou uma foto menor." };
  const bytes = Buffer.from(await arquivo.arrayBuffer());
  const mime = tipoDoArquivo(bytes);
  if (!mime) return { ok: false, erro: "Envie um PDF, PNG ou JPG." };
  const nome = arquivo.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "arquivo";
  return { ok: true, bytes, mime, nome };
}

/** Bytes de um arquivo da comissão. `parceiroId` restringe ao dono. */
export async function arquivoDaComissao(
  comissaoId: string,
  tipo: "comprovante" | "nota",
  parceiroId: string,
) {
  const [c] = await db
    .select(
      tipo === "comprovante"
        ? {
            bytes: parceiroComissoes.comprovante,
            nome: parceiroComissoes.comprovanteNome,
            mime: parceiroComissoes.comprovanteMime,
          }
        : {
            bytes: parceiroComissoes.notaFiscal,
            nome: parceiroComissoes.notaFiscalNome,
            mime: parceiroComissoes.notaFiscalMime,
          },
    )
    .from(parceiroComissoes)
    .where(and(eq(parceiroComissoes.id, comissaoId), eq(parceiroComissoes.parceiroId, parceiroId)))
    .limit(1);
  if (!c?.bytes) return null;
  return { bytes: c.bytes, nome: c.nome ?? "arquivo", mime: c.mime ?? "application/octet-stream" };
}

export function respostaDeArquivo(a: { bytes: Buffer; nome: string; mime: string }) {
  return new Response(new Uint8Array(a.bytes), {
    headers: {
      "content-type": a.mime,
      "content-disposition": `attachment; filename="${a.nome.replace(/"/g, "")}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
