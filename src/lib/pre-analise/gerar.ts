import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { interacoes, leads, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { sendAlertaHeloisaEmail } from "@/lib/notifications/email";
import { extrairDadosDocumentos } from "@/lib/pre-analise/extracao";
import {
  avaliarPreAnalise,
  type DadosExtraidos,
  type ResultadoPreAnalise,
  type Semaforo,
} from "@/lib/pre-analise/politica";
import type { CadastroPf } from "@/lib/score/cadastro-pf";
import { ultimaConsultaScore } from "@/lib/score/directd";
import { getSimulacaoConfig } from "@/lib/simulador/config";
import { buildProposta } from "@/lib/simulador/faixa";

// Pré-análise de crédito a partir da documentação essencial — SÓ NO CRM
// (decisão do owner, 26/11/2026; nunca vai pro cliente). Guardada como evento
// `pre_analise` na timeline do lead (a mais recente vale), sem tabela nova.

export type PreAnaliseSalva = {
  semaforo: Semaforo;
  resultado: ResultadoPreAnalise;
  dados: DadosExtraidos;
  arquivos: { id: string; tipo: string; rotulo: string }[];
  modelo: string;
  origem: "automatica" | "manual";
  solicitadoPor: string | null;
  geradaEm: string;
};

const EMOJI: Record<Semaforo, string> = { vermelho: "🔴", amarelo: "🟡", verde: "🟢" };
const NOME: Record<Semaforo, string> = { vermelho: "VERMELHO", amarelo: "AMARELO", verde: "VERDE" };

/** A pré-análise mais recente do lead (ou null). */
export async function ultimaPreAnalise(leadId: string): Promise<PreAnaliseSalva | null> {
  const [r] = await db
    .select({ metadata: interacoes.metadata, criadoEm: interacoes.criadoEm })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'pre_analise'`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  if (!r) return null;
  const m = r.metadata as unknown as Omit<PreAnaliseSalva, "geradaEm">;
  return { ...m, geradaEm: r.criadoEm.toISOString() };
}

/**
 * Gera (ou refaz) a pré-análise: IA extrai os dados dos documentos, a política
 * decide o semáforo, o resultado vai pra timeline. Automática (documentação
 * completa) avisa o consultor por e-mail. Lança em falha da extração.
 */
export async function gerarPreAnalise(
  leadId: string,
  opts: { origem: "automatica" | "manual"; solicitadoPor?: string | null },
): Promise<PreAnaliseSalva | null> {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) return null;

  const extracao = await extrairDadosDocumentos(leadId);
  if (!extracao) return null;

  const config = await getSimulacaoConfig();
  const credito = lead.valorCreditoCentavos ? lead.valorCreditoCentavos / 100 : null;
  const imovel = lead.valorImovelCentavos ? lead.valorImovelCentavos / 100 : null;
  const parcela = (prazo: number) => {
    if (!credito || !imovel) return null;
    const sim = buildProposta(
      {
        clientName: lead.nome,
        clientCPF: "",
        creditAmount: credito,
        propertyValue: imovel,
        indexation: "pos",
        tipoPessoa: lead.tipoPessoa,
      },
      { ...config, prazos: [prazo], prazoDestaque: prazo },
      { simulationId: "PRE-ANALISE" },
    );
    return sim.parcelaDestaque;
  };
  const score = (await ultimaConsultaScore(leadId).catch(() => null))?.score ?? null;
  const bureau = (lead.cadastroPf ?? null) as CadastroPf | null;

  const resultado = avaliarPreAnalise({
    dados: extracao.dados,
    lead: {
      nome: lead.nome,
      conjugeNome: lead.conjugeNome ?? null,
      conjugeCompoeRenda: lead.conjugeCompoeRenda ?? null,
      rendaDeclaradaMensal: lead.rendaMensalCentavos ? lead.rendaMensalCentavos / 100 : null,
      valorCredito: credito,
      valorImovel: imovel,
      ocupacao: lead.ocupacao ?? null,
      tipoPessoa: lead.tipoPessoa ?? null,
      estadoCivil: lead.estadoCivil ?? null,
      nascimentoBureau: bureau?.dataNascimento ?? null,
    },
    score,
    parcela,
    prazoPadraoMeses: config.prazoDestaque,
    prazoMinimoMeses: Math.min(...config.prazos),
  });

  const salva: Omit<PreAnaliseSalva, "geradaEm"> = {
    semaforo: resultado.semaforo,
    resultado,
    dados: extracao.dados,
    arquivos: extracao.arquivos,
    modelo: extracao.modelo,
    origem: opts.origem,
    solicitadoPor: opts.solicitadoPor ?? null,
  };
  const resumo = `${resultado.impeditivos.length} impeditivo(s), ${resultado.alertas.length} alerta(s)`;
  // autor null de propósito: quem pede pelo botão fica em `solicitadoPor`.
  // Interação com autor sinaliza "humano atendendo" pra Heloísa.
  await db.insert(interacoes).values({
    leadId,
    autorId: null,
    tipo: "evento_sistema",
    conteudo: `🧾 Pré-análise de crédito: ${EMOJI[resultado.semaforo]} ${NOME[resultado.semaforo]} — ${resumo}. Lida pela IA a partir de ${extracao.arquivos.length} arquivo(s) — conferir.`,
    metadata: { kind: "pre_analise", ...salva } as never,
  });

  if (opts.origem === "automatica") {
    await avisarConsultor(lead, resultado).catch((e) => console.error("[pre-analise] e-mail falhou:", e));
  }
  return { ...salva, geradaEm: new Date().toISOString() };
}

async function avisarConsultor(
  lead: typeof leads.$inferSelect,
  r: ResultadoPreAnalise,
): Promise<void> {
  let to = process.env.WHATSAPP_ALERT_EMAIL ?? "gabriel.meirelles@credios.com.br";
  if (lead.consultorId) {
    const [c] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, lead.consultorId))
      .limit(1);
    if (c?.email) to = c.email;
  }
  const linhas = [
    ...r.impeditivos.map((i) => `⛔ ${i}`),
    ...r.alertas.map((a) => `⚠️ ${a}`),
    ...r.conferir.map((c) => `🔎 ${c}`),
  ];
  await sendAlertaHeloisaEmail({
    to,
    lead,
    assunto: `${EMOJI[r.semaforo]} Pré-análise pronta: ${lead.nome}`,
    titulo: `Pré-análise ${NOME[r.semaforo].toLowerCase()}`,
    intro:
      r.semaforo === "verde"
        ? "A documentação essencial chegou e a pré-análise não encontrou impeditivos nem alertas. Dados lidos pela IA — confira no card de pré-análise do lead."
        : "A documentação essencial chegou. Pontos encontrados na pré-análise (dados lidos pela IA — confira no card de pré-análise do lead):",
    mensagemCliente: linhas.join("\n"),
    urgente: r.semaforo === "vermelho",
  });
}

/** Reivindicação de quem está gerando agora (vale por 10 min: a leitura leva minutos). */
const REIVINDICACAO_MS = 10 * 60_000;

/**
 * Geração automática, usada pelo WhatsApp (assim que a documentação completa) e
 * pelo cron (rede de segurança). A reivindicação no evento de "documentos
 * completos" impede as duas de gerarem ao mesmo tempo. Devolve o semáforo;
 * null = outra execução já está gerando, ou falhou (registrado).
 */
export async function preAnaliseAutomatica(leadId: string): Promise<Semaforo | null> {
  const agora = Date.now();
  const pegos = (await db.execute(sql`
    UPDATE public.interacoes
    SET metadata = metadata || jsonb_build_object('preanalise_claim', ${agora}::bigint)
    WHERE lead_id = ${leadId}
      AND tipo::text = 'evento_sistema'
      AND metadata ->> 'kind' = 'alerta_documentos_completos'
      AND coalesce((metadata ->> 'preanalise_claim')::bigint, 0) < ${agora - REIVINDICACAO_MS}::bigint
    RETURNING id
  `)) as unknown as unknown[];
  if (!pegos.length) return null;
  try {
    const r = await gerarPreAnalise(leadId, { origem: "automatica" });
    if (!r) await registrarFalhaPreAnalise(leadId, "nenhum documento legível pra ler");
    return r?.semaforo ?? null;
  } catch (e) {
    console.error("[pre-analise] automática falhou:", leadId, e);
    await registrarFalhaPreAnalise(leadId, e instanceof Error ? e.message : String(e)).catch(() => {});
    return null;
  }
}

/** Leads com documentação essencial completa e sem pré-análise posterior (pro cron). */
export async function leadsAguardandoPreAnalise(limite: number): Promise<string[]> {
  const rows = (await db.execute(sql`
    SELECT DISTINCT c.lead_id
    FROM public.interacoes c
    WHERE c.tipo::text = 'evento_sistema'
      AND c.metadata ->> 'kind' = 'alerta_documentos_completos'
      AND c.criado_em > now() - interval '30 days'
      AND coalesce((c.metadata ->> 'preanalise_claim')::bigint, 0) < ${Date.now() - REIVINDICACAO_MS}::bigint
      AND NOT EXISTS (
        SELECT 1 FROM public.interacoes p
        WHERE p.lead_id = c.lead_id AND p.tipo::text = 'evento_sistema'
          AND p.metadata ->> 'kind' IN ('pre_analise')
          AND p.criado_em > c.criado_em
      )
      AND (
        SELECT count(*) FROM public.interacoes f
        WHERE f.lead_id = c.lead_id AND f.tipo::text = 'evento_sistema'
          AND f.metadata ->> 'kind' = 'pre_analise_falhou'
          AND f.criado_em > c.criado_em
      ) < 3
    LIMIT ${limite}
  `)) as unknown as { lead_id: string }[];
  return rows.map((r) => r.lead_id);
}

/** Registra falha (o cron desiste depois de 3). */
export async function registrarFalhaPreAnalise(leadId: string, erro: string): Promise<void> {
  await db.insert(interacoes).values({
    leadId,
    autorId: null,
    tipo: "evento_sistema",
    conteudo: `Pré-análise não pôde ser gerada agora (${erro.slice(0, 160)}). Tenta de novo sozinha; dá pra pedir pelo card.`,
    metadata: { kind: "pre_analise_falhou", erro: erro.slice(0, 500) } as never,
  });
}
