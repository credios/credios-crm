import crypto from "node:crypto";

import { and, desc, eq, gt, gte, inArray, isNull, or, sql } from "drizzle-orm";

import { interacoes, leads, reunioes } from "../../../db/schema";
import { db } from "@/lib/db";
import {
  conversarComHeloisa,
  type EstadoCivilInformado,
  type FasePosQualificacao,
  type HeloisaTurn,
  type Mensagem,
  type OpcoesTurno,
  type Sinal,
} from "@/lib/whatsapp/heloisa";
import { aceitaContatoAutomatizado, ehCgi } from "@/lib/produtos";
import { isSystemTerminal, SYSTEM_STATUS_LABEL } from "@/lib/status/canonical";
import { generatePortalToken, portalUrl } from "@/lib/portal/token";
import {
  aoMudarStatusCadencia,
  encerrarCadencia,
  reagendarPorInteracao,
} from "@/lib/cadencia/engine";
import { desfechoReuniaoMoveLead } from "@/lib/cadencia/tipos";
import { onLeadStageChange } from "@/lib/google-ads/dispatcher";
import { dentroHorarioComercial } from "@/lib/horario-comercial";
import { notifyPartnerPortal } from "@/lib/notifications/portal-webhook";
import { ehMotivoAdministrativo } from "@/lib/portal-parceiro/status";
import { ultimaConsultaScore } from "@/lib/score/directd";
import { registrarSupressaoPorScore, scoreBloqueiaReuniao } from "@/lib/score/gate";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { validarLead } from "@/lib/leads/validacao";
import { capiEvento } from "@/lib/capi/dispatch";
import {
  sendAlertaHeloisaEmail,
  sendLeadAssignedEmail,
  sendReuniaoConfirmadaEmail,
  sendReuniaoConsultorEmail,
} from "@/lib/notifications/email";
import {
  horarioEstaLivre,
  horariosDisponiveis,
  type Slot,
} from "@/lib/calendar/disponibilidade";
import {
  agendarReuniao,
  cancelarReuniao,
  remarcarReuniao,
  reuniaoAtivaDoLead,
} from "@/lib/sdr/agendar";
import {
  avaliarQualificacao,
  classeConfirmada,
  dividaLoteadoraConfirmada,
  marcaClasseImovel,
  marcaDividaLoteadora,
} from "@/lib/sdr/qualificacao";
import {
  consultorDaAgenda,
  consultorDoLead,
  consultorParaLead,
  montarFatos,
  msgConfirmacao,
  msgConfirmarHorario,
  msgConsultorAssumiu,
  msgManual,
  msgOfertaHorarios,
  msgRecusaImovel,
  msgReoferta,
  proximaPerguntaRoteiro,
  reprovacaoDispensaDocumentos,
  sdrAtivo,
  type ConsultorSel,
} from "@/lib/sdr/fluxo";
import {
  afirmaAgendamento,
  ehOptOut,
  querMexerNaReuniao,
  querMexerNaReuniaoNoRoteiro,
} from "@/lib/whatsapp/guardas";
import { condicaoHumanoNoLead, consultorFezContato } from "@/lib/whatsapp/handoff";
import { enviarTextoWhatsApp } from "@/lib/whatsapp/meta";
import { blocoMidiaParaIA, midiaGuardavel, salvarMidiaNoLead } from "@/lib/whatsapp/midia";
import {
  avaliacaoDaSimulacao,
  estadoSimulacao,
  heloisaJaFalou,
  talvezEnviarSimulacao,
} from "@/lib/whatsapp/simulacao";
import {
  msgPedidoDocumentos,
  perguntaAdiantarDocumentos,
  semAnuncioDaLista,
} from "@/lib/documentos/essenciais";
import {
  leiturasDosArquivos,
  lerDocumentosPendentes,
  situacaoDocumentos,
  type ArquivoLido,
} from "@/lib/documentos/leitura";

const SIMULADOR_URL = "https://credios.com.br/simulador";

/** Mensagens do cliente mais antigas que isto não entram num lote novo. */
const LOTE_JANELA_MS = 6 * 60 * 60 * 1000;

/**
 * Acha o lead pelo telefone (últimos 8 dígitos). Com vários leads no mesmo
 * número, prefere os ATIVOS (não-terminais) e, dentro deles, o que a Heloísa JÁ
 * está conversando (qualif setado) — assim um lead duplicado novo (mesmo número,
 * ex.: re-simulação) não "sequestra" a thread de quem já está em atendimento.
 */
async function acharLead(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const last8 = digits.slice(-8);
  if (last8.length < 8) return null;
  const rows = await db
    .select()
    .from(leads)
    .where(sql`regexp_replace(${leads.whatsapp}, '\\D', '', 'g') LIKE ${"%" + last8}`)
    .orderBy(desc(leads.createdAt));
  if (rows.length === 0) return null;
  const ativos = rows.filter((l) => !isSystemTerminal(l.status));
  const pool = ativos.length > 0 ? ativos : rows;
  return pool.find((l) => l.qualifWhatsappStatus != null) ?? pool[0];
}

type Lead = NonNullable<Awaited<ReturnType<typeof acharLead>>>;

async function carregarLead(leadId: string): Promise<Lead | null> {
  const [l] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  return l ?? null;
}

function primeiroNome(lead: Lead): string {
  return lead.nome ? lead.nome.split(/\s+/)[0]! : "";
}

/** Lead não encontrado → convida a simular e deixa claro que não localizou. */
export function msgNaoIdentificado(): string {
  return [
    "Oi! Sou a Heloísa, assistente virtual da Credios 👋",
    "Não localizei um cadastro seu por aqui. Pra começar, é só fazer a sua simulação (rápida e gratuita):",
    SIMULADOR_URL,
    "Assim que você preencher, um consultor já entra em contato 🙂",
  ].join("\n\n");
}

/** Lead desqualificado → recusa educada. */
function msgDesqualificado(lead: Lead): string {
  const nome = primeiroNome(lead);
  return [
    `Oi${nome ? `, ${nome}` : ""}! Sou a Heloísa, assistente virtual da Credios 👋`,
    "Obrigada pelo seu contato e interesse no crédito com garantia de imóvel.",
    "Neste momento, não conseguimos seguir com a sua solicitação. Se algo mudar, a gente te avisa. Um abraço!",
  ].join("\n\n");
}

/** Fallback do lead ativo quando a Heloísa (IA) não responde. */
function msgFallbackAtivo(lead: Lead): string {
  const nome = primeiroNome(lead);
  return `Oi${nome ? `, ${nome}` : ""}! Recebi a sua mensagem 🙂 Já avisei o consultor responsável — ele vai falar com você por aqui.`;
}

// ── Entrada: registra cada mensagem do cliente na hora ───────────────────────

export type MidiaRecebida = {
  id: string;
  tipo: "image" | "document" | "video" | "sticker";
  mime?: string;
  nomeArquivo?: string;
  legenda?: string;
};

export type EntradaWhatsApp = {
  texto: string;
  wamid?: string;
  eraAudio?: boolean;
  midia?: MidiaRecebida;
};

export type EntradaRegistrada = { leadId: string; interacaoId: string };

export type ResultadoEntrada =
  | { tipo: "sem_lead" }
  | { tipo: "ignorada" }
  | ({ tipo: "registrada" } & EntradaRegistrada);

/** Texto que representa a mensagem na timeline e pra Heloísa. */
function conteudoDaEntrada(e: EntradaWhatsApp, arquivoSalvo: boolean): string | null {
  if (e.midia) {
    const legenda = e.midia.legenda?.trim() ? `: ${e.midia.legenda.trim()}` : "";
    switch (e.midia.tipo) {
      case "image":
        return `📎 [o cliente enviou uma foto${arquivoSalvo ? ", já salva nos documentos do lead" : ""}]${legenda}`;
      case "document":
        return `📎 [o cliente enviou um arquivo${e.midia.nomeArquivo ? ` (${e.midia.nomeArquivo})` : ""}${arquivoSalvo ? ", já salvo nos documentos do lead" : ""}]${legenda}`;
      case "video":
        return `🎬 [o cliente enviou um vídeo]${legenda}`;
      case "sticker":
        return "[o cliente enviou uma figurinha]";
    }
  }
  if (e.texto.trim()) return e.texto;
  if (e.eraAudio) return "🎤 (áudio recebido — não consegui transcrever)";
  return null;
}

/**
 * Registra a mensagem do cliente na timeline do lead NA HORA em que chega
 * (antes a entrada só era gravada depois da resposta). É o que permite juntar
 * mensagens seguidas: quem processa depois lê todas as pendentes de uma vez.
 * Fotos/PDFs já vão pros documentos do lead.
 */
export async function registrarEntrada(
  phone: string,
  e: EntradaWhatsApp,
): Promise<ResultadoEntrada> {
  const lead = await acharLead(phone);
  console.log(
    "[whatsapp] lead:",
    lead
      ? `${lead.id} status=${lead.status} qualif=${lead.qualifWhatsappStatus}`
      : "(não encontrado)",
  );
  if (!lead) return { tipo: "sem_lead" };

  // O Meta reentrega o mesmo webhook quando o ack demora: a mesma mensagem
  // (mesmo wamid) não entra duas vezes.
  if (e.wamid) {
    const dup = await db
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, lead.id),
          eq(interacoes.tipo, "whatsapp_recebido"),
          sql`${interacoes.metadata} ->> 'wamid' = ${e.wamid}`,
        ),
      )
      .limit(1);
    if (dup.length) return { tipo: "ignorada" };
  }

  let salvo: { storagePath: string; mime: string } | null = null;
  if (e.midia && (e.midia.tipo === "image" || e.midia.tipo === "document")) {
    if (!e.midia.mime || midiaGuardavel(e.midia.mime)) {
      salvo = await salvarMidiaNoLead(lead.id, e.midia.id, e.midia.nomeArquivo).catch((err) => {
        console.error("[whatsapp] salvar mídia falhou:", err);
        return null;
      });
    }
  }

  const conteudo = conteudoDaEntrada(e, !!salvo);
  if (!conteudo) return { tipo: "ignorada" };
  const [row] = await db
    .insert(interacoes)
    .values({
      leadId: lead.id,
      autorId: null,
      tipo: "whatsapp_recebido",
      conteudo,
      metadata: {
        canal: "whatsapp_ia",
        wamid: e.wamid ?? null,
        // Número exato que escreveu (wa_id): a resposta pela caixa de entrada
        // do WhatsApp vai para ele, como a da Heloísa.
        telefone: phone.replace(/\D/g, "") || null,
        audio_falhou: !e.texto.trim() && !!e.eraAudio && !e.midia,
        ...(salvo ? { midia: { storagePath: salvo.storagePath, mime: salvo.mime } } : {}),
      } as never,
    })
    .returning({ id: interacoes.id });
  // Cliente respondeu → conversa viva: empurra o lembrete da cadência (+2d).
  await reagendarPorInteracao(lead.id);
  return { tipo: "registrada", leadId: lead.id, interacaoId: row!.id };
}

// ── Lote: as mensagens do cliente ainda sem resposta ─────────────────────────

type Pendente = {
  id: string;
  conteudo: string;
  criadoEm: Date;
  audioFalhou: boolean;
  midia: { storagePath: string; mime: string } | null;
  /** Rodada que reivindicou a mensagem (e quando), se alguma. */
  processando: string | null;
  processandoEm: number | null;
};

/** Reivindicação vencida = a rodada que pegou a mensagem morreu sem terminar. */
const REIVINDICACAO_VALIDA_MS = 90_000;
/** Quanto uma rodada nova espera a anterior (do mesmo lead) terminar. */
const ESPERA_RODADA_ANTERIOR_MS = 75_000;

/** Chegou mensagem do cliente DEPOIS desta? Então a resposta é de quem processa a mais nova. */
async function existeMaisNova(leadId: string, interacaoId: string): Promise<boolean> {
  const rows = await db.execute(sql`
    SELECT 1 FROM public.interacoes n, public.interacoes ref
    WHERE ref.id = ${interacaoId}
      AND n.lead_id = ${leadId}
      AND n.tipo::text = 'whatsapp_recebido'
      AND n.metadata ->> 'canal' = 'whatsapp_ia'
      AND (n.criado_em, n.id) > (ref.criado_em, ref.id)
    LIMIT 1
  `);
  return (rows as unknown as unknown[]).length > 0;
}

/**
 * Mensagens do cliente ainda não tratadas (nem respondidas, nem silenciadas de
 * propósito). Cada rodada marca o próprio lote como tratado; assim uma mensagem
 * que chega enquanto a rodada anterior ainda envia não se perde. Só entram
 * registros do formato novo (com `wamid` no metadata) — as mensagens de antes
 * desta versão não têm a marca "tratado" e não podem voltar como pendentes.
 */
async function carregarPendentes(leadId: string): Promise<Pendente[]> {
  const desde = new Date(Date.now() - LOTE_JANELA_MS);
  const rows = await db
    .select({
      id: interacoes.id,
      conteudo: interacoes.conteudo,
      criadoEm: interacoes.criadoEm,
      metadata: interacoes.metadata,
    })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_recebido"),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
        sql`coalesce(${interacoes.metadata} ->> 'tratado', '') <> 'true'`,
        sql`(${interacoes.metadata} -> 'wamid') IS NOT NULL`,
        gt(interacoes.criadoEm, desde),
      ),
    )
    .orderBy(interacoes.criadoEm);
  return rows.map((r) => {
    const m = (r.metadata ?? {}) as {
      audio_falhou?: boolean;
      midia?: Pendente["midia"];
      processando?: string;
      processando_em?: number;
    };
    return {
      id: r.id,
      conteudo: r.conteudo ?? "",
      criadoEm: r.criadoEm,
      audioFalhou: m.audio_falhou === true,
      midia: m.midia ?? null,
      processando: m.processando ?? null,
      processandoEm: typeof m.processando_em === "number" ? m.processando_em : null,
    };
  });
}

function ocupadaPorOutra(p: Pendente, rodada: string): boolean {
  return (
    p.processando != null &&
    p.processando !== rodada &&
    p.processandoEm != null &&
    Date.now() - p.processandoEm < REIVINDICACAO_VALIDA_MS
  );
}

/**
 * Reivindica o lote pra esta rodada, de forma atômica: só pega mensagem não
 * tratada e livre (ou com reivindicação vencida). Devolve os ids que conseguiu.
 */
async function reivindicar(ids: string[], rodada: string): Promise<string[]> {
  if (!ids.length) return [];
  const agora = Date.now();
  const patch = JSON.stringify({ processando: rodada, processando_em: agora });
  const rows = await db
    .update(interacoes)
    .set({ metadata: sql`coalesce(${interacoes.metadata}, '{}'::jsonb) || ${patch}::jsonb` })
    .where(
      and(
        inArray(interacoes.id, ids),
        sql`coalesce(${interacoes.metadata} ->> 'tratado', '') <> 'true'`,
        sql`(
          ${interacoes.metadata} ->> 'processando' IS NULL
          OR ${interacoes.metadata} ->> 'processando' = ${rodada}
          OR coalesce((${interacoes.metadata} ->> 'processando_em')::bigint, 0) < ${agora - REIVINDICACAO_VALIDA_MS}
        )`,
      ),
    )
    .returning({ id: interacoes.id });
  return rows.map((r) => r.id);
}

/** Devolve o lote (rodada desistiu porque chegou mensagem nova): a próxima pega tudo. */
async function liberar(rodada: string): Promise<void> {
  await db
    .update(interacoes)
    .set({ metadata: sql`${interacoes.metadata} - 'processando' - 'processando_em'` })
    .where(sql`${interacoes.metadata} ->> 'processando' = ${rodada}`);
}

/** Marca o lote como tratado (respondido OU silenciado de propósito). */
async function marcarTratadas(ids: string[], silenciado: boolean): Promise<void> {
  if (!ids.length) return;
  const patch = JSON.stringify(silenciado ? { tratado: true, silenciado: true } : { tratado: true });
  await db
    .update(interacoes)
    .set({
      metadata: sql`(coalesce(${interacoes.metadata}, '{}'::jsonb) - 'processando' - 'processando_em') || ${patch}::jsonb`,
    })
    .where(inArray(interacoes.id, ids));
}

/**
 * Conversa pra Heloísa: histórico (só o número da Credios — contato lançado à
 * mão pelo consultor foi no WhatsApp dele e não faz parte desta thread) + o lote
 * novo numa mensagem só, com as fotos/PDFs do lote anexados.
 */
async function montarMensagens(leadId: string, pendentes: Pendente[]): Promise<Mensagem[]> {
  const idsPendentes = new Set(pendentes.map((p) => p.id));
  const rows = await db
    .select({ id: interacoes.id, tipo: interacoes.tipo, conteudo: interacoes.conteudo })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        inArray(interacoes.tipo, ["whatsapp_recebido", "whatsapp_enviado"]),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(40);
  const historico: Mensagem[] = rows
    .reverse()
    .filter((r) => !idsPendentes.has(r.id) && (r.conteudo ?? "").trim())
    .map((r) => ({
      role: r.tipo === "whatsapp_recebido" ? ("user" as const) : ("assistant" as const),
      content: r.conteudo!,
    }));

  const blocos: Exclude<Mensagem["content"], string> = [];
  for (const p of pendentes) {
    if (p.midia) {
      const b = await blocoMidiaParaIA(p.midia.storagePath, p.midia.mime);
      if (b) blocos.push(b);
    }
    if (p.conteudo.trim()) blocos.push({ type: "text", text: p.conteudo });
  }
  if (blocos.length) historico.push({ role: "user", content: blocos });
  return historico;
}

// ── Utilidades de estado ─────────────────────────────────────────────────────

/**
 * Anexa o link do portal de documentos à mensagem. Gera um token fresco (o raw
 * só existe na hora). Sem NEXT_PUBLIC_APP_URL, avisa sem link (não quebra).
 */
async function anexarLinkDocumentos(leadId: string, resposta: string): Promise<string> {
  try {
    const { token } = await generatePortalToken(leadId);
    const url = portalUrl(token);
    if (!url.startsWith("http")) {
      console.error("[whatsapp] portalUrl sem http (NEXT_PUBLIC_APP_URL?) — fallback sem link");
      return `${resposta}\n\nO consultor vai te enviar o link para você adiantar a documentação e acelerar a análise.`;
    }
    return `${resposta}\n\n📄 Pra adiantar a análise e acelerar a aprovação, deixe seus documentos prontos por aqui:\n${url}`;
  } catch (e) {
    console.error("[whatsapp] link de documentos falhou:", e);
    return resposta;
  }
}

/** Gera um token fresco e devolve a URL pública do portal de documentos do lead. */
async function gerarPortalUrl(leadId: string): Promise<string> {
  const { token } = await generatePortalToken(leadId);
  return portalUrl(token);
}

/** Marca a qualificação como concluída (encerra a conversa do SDR). */
async function concluirQualif(leadId: string): Promise<void> {
  await db
    .update(leads)
    .set({ qualifWhatsappStatus: "concluida", qualifWhatsappEm: new Date() })
    .where(eq(leads.id, leadId));
}

async function registrarEvento(
  leadId: string,
  conteudo: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await db.insert(interacoes).values({
    leadId,
    autorId: null,
    tipo: "evento_sistema",
    conteudo,
    metadata: { canal: "whatsapp_ia", automatico: true, ...metadata } as never,
  });
}

const fmtBrl = (centavos: number | null | undefined) =>
  centavos == null
    ? "—"
    : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);

/** Muda de verdade? (ignora diferença de arredondamento, < 1%) */
function mudouValor(novo: number, atual: number | null): boolean {
  if (atual == null || atual <= 0) return true;
  return Math.abs(novo - atual) / atual >= 0.01;
}

/**
 * Grava o que a Heloísa descobriu. Com `gerirStatus` (fluxo sem SDR) também
 * cuida do status (em_andamento/concluida); no SDR quem controla é a máquina de
 * estados. Valores que o cliente CORRIGIU (crédito, imóvel, saldo) atualizam o
 * lead, com registro na timeline do de→para.
 */
async function persistirQualificacao(
  lead: Lead,
  turn: HeloisaTurn,
  gerirStatus = true,
): Promise<void> {
  const q = turn.qualificacao;
  const set: Partial<typeof leads.$inferInsert> = {};
  if (q.objetivo) set.qualifObjetivo = q.objetivo;
  if (q.titularidade) set.qualifTitularidade = q.titularidade;
  if (q.tem_imovel_garantia) set.qualifTemImovelGarantia = q.tem_imovel_garantia;
  if (q.imovel_regularizado) set.qualifImovelRegularizado = q.imovel_regularizado;
  if (q.pendencia_juridica) set.qualifPendenciaJuridica = q.pendencia_juridica;
  if (q.pendencia_bloqueante) set.qualifPendenciaBloqueante = q.pendencia_bloqueante;
  if (q.urgencia) set.qualifUrgencia = q.urgencia;

  const mudancas: string[] = [];
  const valor = (reais: number | undefined) => (reais == null ? null : Math.round(reais * 100));
  const credito = valor(q.valor_credito_reais);
  if (credito != null && credito > 0 && mudouValor(credito, lead.valorCreditoCentavos)) {
    set.valorCreditoCentavos = credito;
    mudancas.push(`crédito ${fmtBrl(lead.valorCreditoCentavos)} → ${fmtBrl(credito)}`);
  }
  const imovel = valor(q.valor_imovel_reais);
  if (imovel != null && imovel > 0 && mudouValor(imovel, lead.valorImovelCentavos)) {
    set.valorImovelCentavos = imovel;
    mudancas.push(`imóvel ${fmtBrl(lead.valorImovelCentavos)} → ${fmtBrl(imovel)}`);
  }
  const saldo = valor(q.saldo_devedor_reais);
  if (saldo != null && (lead.saldoDevedorCentavos == null || mudouValor(saldo, lead.saldoDevedorCentavos))) {
    set.saldoDevedorCentavos = saldo;
    mudancas.push(`saldo devedor ${fmtBrl(lead.saldoDevedorCentavos)} → ${fmtBrl(saldo)}`);
  }
  if (q.imovel_financiado === "sim" && !/financ/i.test(lead.situacaoImovel ?? "")) {
    set.situacaoImovel = "Financiado";
    mudancas.push(`situação ${lead.situacaoImovel ?? "—"} → Financiado`);
  }
  // "Não é financiado" com cadastro dizendo o contrário: vale o cliente — senão
  // o motor pede o saldo devedor de novo a cada turno.
  if (q.imovel_financiado === "nao" && (/financ/i.test(lead.situacaoImovel ?? "") || (lead.saldoDevedorCentavos ?? 0) > 0)) {
    set.situacaoImovel = "Quitado";
    set.saldoDevedorCentavos = null;
    mudancas.push(
      `situação ${lead.situacaoImovel ?? "—"} → Quitado${lead.saldoDevedorCentavos ? ` (saldo de ${fmtBrl(lead.saldoDevedorCentavos)} removido)` : ""}`,
    );
  }
  // Tipo de imóvel dito na conversa: persiste (sem coluna nova) no detalhe do
  // imóvel, que o consultor também lê. A IA só devolve o campo no turno em que
  // descobre — sem isso o motor voltava ao cadastro no turno seguinte. O mesmo
  // vale para a dívida do lote com a loteadora.
  const marcas: string[] = [];
  if (q.classe_imovel && classeConfirmada(lead.tipoImovelDetalhes) !== q.classe_imovel) {
    marcas.push(marcaClasseImovel(q.classe_imovel));
  }
  if (q.divida_loteadora && dividaLoteadoraConfirmada(lead.tipoImovelDetalhes) !== q.divida_loteadora) {
    marcas.push(marcaDividaLoteadora(q.divida_loteadora));
  }
  if (marcas.length) {
    set.tipoImovelDetalhes = [lead.tipoImovelDetalhes, ...marcas].filter(Boolean).join("\n");
  }

  if (gerirStatus) {
    set.qualifWhatsappStatus = turn.encerrar ? "concluida" : "em_andamento";
    if (turn.encerrar) set.qualifWhatsappEm = new Date();
  }
  // `db.update().set({})` LANÇA no Drizzle ("No values to set") — sem nada a
  // gravar, não toca no banco (já derrubou o bot pro fallback a cada mensagem).
  if (Object.keys(set).length === 0) return;
  await db.update(leads).set(set).where(eq(leads.id, lead.id));
  if (mudancas.length) {
    await registrarEvento(
      lead.id,
      `Heloísa atualizou o cadastro com o que o cliente informou no WhatsApp: ${mudancas.join("; ")}.`,
      { kind: "heloisa_atualizou_valores" },
    );
  }
}

// ── Alertas pra equipe ───────────────────────────────────────────────────────

type TipoAlerta =
  | Sinal
  | "desqualificado_voltou"
  | "documentos_completos"
  | "escreveu_ao_consultor"
  | "escreveu_na_reuniao";

const ALERTA: Record<
  TipoAlerta,
  { evento: (msg: string, nota: string) => string; assunto: string; titulo: string; janelaMs: number; email: boolean; urgente?: boolean }
> = {
  pediu_atendente: {
    evento: (m) => `🙋 O cliente pediu pra falar com um atendente no WhatsApp: "${m}"`,
    assunto: "🙋 Cliente pediu atendente",
    titulo: "Pediu pra falar com uma pessoa",
    janelaMs: 2 * 3_600_000,
    email: true,
  },
  consultor_ausente: {
    evento: (m) =>
      `⚠️ Cliente aguardando na reunião — diz que o consultor não entrou (ou que precisa ser admitido no Meet): "${m}"`,
    assunto: "⚠️ Cliente esperando na reunião",
    titulo: "Cliente esperando na reunião",
    janelaMs: 30 * 60_000,
    email: true,
    urgente: true,
  },
  precisa_consultor: {
    evento: (m, nota) => `💬 Assunto pro consultor (WhatsApp): ${nota || `"${m}"`}`,
    assunto: "💬 Cliente precisa do consultor",
    titulo: "Assunto pro consultor",
    janelaMs: 2 * 3_600_000,
    email: true,
  },
  desistiu: {
    evento: (m) => `O cliente disse no WhatsApp que não tem interesse: "${m}"`,
    assunto: "",
    titulo: "",
    janelaMs: 0,
    email: false,
  },
  documentos_completos: {
    evento: () => "📂 Documentação essencial completa — pronta pra análise preliminar; consultor avisado.",
    assunto: "📂 Documentação essencial completa",
    titulo: "Documentos prontos pra análise",
    janelaMs: 0,
    email: true,
  },
  escreveu_ao_consultor: {
    evento: (m) => `💬 Cliente em atendimento com o consultor escreveu no WhatsApp da Heloísa: "${m}"`,
    assunto: "💬 Seu cliente escreveu no número da Heloísa",
    titulo: "Responda o cliente",
    janelaMs: 3_600_000,
    email: true,
  },
  escreveu_na_reuniao: {
    evento: (m) => `⚠️ Cliente escreveu no WhatsApp da Heloísa na hora da reunião: "${m}"`,
    assunto: "⚠️ Cliente escreveu na hora da reunião",
    titulo: "Cliente escreveu na hora da reunião",
    janelaMs: 30 * 60_000,
    email: true,
    urgente: true,
  },
  desqualificado_voltou: {
    evento: (m) => `Cliente desqualificado voltou a escrever no WhatsApp: "${m}"`,
    assunto: "Cliente desqualificado voltou a escrever",
    titulo: "Lead desqualificado escreveu de novo",
    janelaMs: 24 * 3_600_000,
    email: true,
  },
};

/**
 * Marca o alerta na timeline e avisa por e-mail o consultor do lead (sem
 * consultor: WHATSAPP_ALERT_EMAIL). Um e-mail por tipo/lead dentro da janela —
 * várias mensagens seguidas não viram vários e-mails. Best-effort.
 */
async function alertarEquipe(
  lead: Lead,
  tipo: TipoAlerta,
  mensagemCliente: string,
  nota: string,
): Promise<void> {
  try {
    const cfg = ALERTA[tipo];
    const kind = `alerta_${tipo}`;
    let jaAvisado = false;
    if (cfg.janelaMs > 0) {
      const recente = await db
        .select({ id: interacoes.id })
        .from(interacoes)
        .where(
          and(
            eq(interacoes.leadId, lead.id),
            eq(interacoes.tipo, "evento_sistema"),
            sql`${interacoes.metadata} ->> 'kind' = ${kind}`,
            gte(interacoes.criadoEm, new Date(Date.now() - cfg.janelaMs)),
          ),
        )
        .limit(1);
      jaAvisado = recente.length > 0;
    }
    const msg = mensagemCliente.replace(/\s+/g, " ").trim().slice(0, 400);
    await registrarEvento(lead.id, cfg.evento(msg, nota), { kind, nota: nota || null });
    if (!cfg.email || jaAvisado) return;

    const consultor = lead.consultorId ? await consultorDoLead(lead.consultorId) : null;
    const alertaGeral = process.env.WHATSAPP_ALERT_EMAIL ?? "gabriel.meirelles@credios.com.br";
    const destinos = new Set<string>();
    if (consultor?.email) destinos.add(consultor.email);
    if (!consultor?.email || cfg.urgente) destinos.add(alertaGeral);
    const doConsultor = consultor ? `Lead de ${consultor.nome.split(" ")[0]}. ` : "O lead ainda não tem consultor — vale designar alguém. ";
    const oQueOClienteOuviu =
      tipo === "desqualificado_voltou"
        ? "A Heloísa não respondeu (o cliente já tinha recebido o aviso de que não seguiríamos)."
        : tipo === "documentos_completos"
          ? "Os arquivos estão nos documentos do lead, já organizados por tipo."
          : tipo === "escreveu_ao_consultor" || tipo === "escreveu_na_reuniao"
            ? "A Heloísa não atende mais este cliente — a resposta é sua."
            : "A Heloísa disse ao cliente que o consultor vai falar com ele.";
    const intro = `${nota ? `${nota} ` : ""}${doConsultor}${oQueOClienteOuviu}`;
    for (const to of destinos) {
      await sendAlertaHeloisaEmail({
        to,
        lead,
        assunto: `${cfg.assunto}: ${lead.nome}`,
        titulo: cfg.titulo,
        intro,
        mensagemCliente,
        urgente: cfg.urgente,
      }).catch((e) => console.error("[whatsapp] e-mail de alerta falhou:", e));
    }
  } catch (e) {
    console.error("[whatsapp] alerta falhou:", e);
  }
}

/**
 * O cliente pediu um atendente: garante um consultor (pelo valor, mesma régua
 * do SDR), encerra o questionário, alerta e devolve a resposta.
 */
async function passarParaConsultor(lead: Lead, mensagemCliente: string, nota: string): Promise<string> {
  let consultor: ConsultorSel | null = lead.consultorId ? await consultorDoLead(lead.consultorId) : null;
  if (!consultor) {
    consultor = await consultorParaLead(lead);
    if (consultor) {
      await db
        .update(leads)
        .set({ consultorId: consultor.id, atribuidoEm: lead.atribuidoEm ?? new Date() })
        .where(eq(leads.id, lead.id));
      await db.insert(interacoes).values({
        leadId: lead.id,
        autorId: null,
        tipo: "mudanca_atribuicao",
        conteudo: `Atribuído a ${consultor.nome} pela Heloísa (o cliente pediu pra falar com um atendente).`,
        metadata: { canal: "whatsapp_ia", consultorId: consultor.id, automatico: true } as never,
      });
      lead = { ...lead, consultorId: consultor.id };
    }
  }
  if (lead.qualifWhatsappStatus !== "concluida") await concluirQualif(lead.id);
  await alertarEquipe(lead, "pediu_atendente", mensagemCliente, nota);

  const nome = primeiroNome(lead);
  const quem = consultor ? `o ${consultor.nome.split(" ")[0]}, consultor responsável pelo seu caso` : "o consultor responsável";
  const quando = dentroHorarioComercial()
    ? "em breve"
    : "assim que possível — nosso atendimento é de segunda a sexta, das 8h às 18h";
  return `Claro${nome ? `, ${nome}` : ""}! Já avisei ${quem}. Ele vai entrar em contato com você ${quando} 🙂`;
}

/** Sinais de um turno → alertas (pediu_atendente é tratado à parte, muda o fluxo). */
async function tratarSinais(lead: Lead, turn: HeloisaTurn, mensagemCliente: string): Promise<void> {
  for (const s of turn.sinais) {
    if (s === "pediu_atendente") continue;
    await alertarEquipe(lead, s, mensagemCliente, turn.notaConsultor);
  }
  if (turn.sinais.includes("desistiu") && lead.qualifWhatsappStatus !== "concluida") {
    await concluirQualif(lead.id);
  }
}

// ── Desqualificação por imóvel fora da política ──────────────────────────────

/**
 * Rural, terreno fora de condomínio (owner, 26/11/2026) ou lote com dívida na
 * loteadora (24/12/2026): a Heloísa recusa e o lead vira desqualificado —
 * mesmos efeitos colaterais da mudança de status (SLA, cadência, Google Ads, portal de parceiros). A mensagem ao cliente é a
 * própria resposta da Heloísa (marcada como aviso, o que silencia o bot depois).
 */
async function desqualificarPorImovel(lead: Lead, motivoInterno: string): Promise<void> {
  const [updated] = await db
    .update(leads)
    .set({
      status: "desqualificado",
      motivoDesqualificacao: "Imóvel não atende critérios",
      qualifWhatsappStatus: "concluida",
      qualifWhatsappEm: new Date(),
    })
    .where(eq(leads.id, lead.id))
    .returning();
  await db.insert(interacoes).values({
    leadId: lead.id,
    autorId: null,
    tipo: "mudanca_status",
    conteudo: `Status alterado de ${lead.status} para desqualificado (Heloísa: ${motivoInterno})`,
    metadata: {
      de: lead.status,
      para: "desqualificado",
      motivo: "Imóvel não atende critérios",
      canal: "whatsapp_ia",
      automatico: true,
    } as never,
  });
  await resolveSlaAlertsForLead(lead.id).catch(() => {});
  await encerrarCadencia(lead.id).catch(() => {});
  if (updated) {
    await notifyPartnerPortal(updated, "desqualificado").catch(() => {});
    await onLeadStageChange(updated, "desqualificado").catch(() => {});
  }
}

// ── Reunião ──────────────────────────────────────────────────────────────────

/**
 * Reunião confirmada: move o lead pro funil `reuniao_agendada`, garante a
 * atribuição ao consultor da reunião e encerra a qualificação. Registra a
 * mudança de status na timeline (espelha o endpoint normal de status), só
 * quando o status de fato mudou — evita ruído em remarcações.
 */
async function marcarReuniaoAgendada(lead: Lead, consultorId: string): Promise<void> {
  // Lead que já avançou além da reunião (docs, negociação) não regride —
  // a reunião entra na agenda e o status fica onde está.
  const deveMover = desfechoReuniaoMoveLead(lead.status);
  await db
    .update(leads)
    .set({
      ...(deveMover ? { status: "reuniao_agendada" } : {}),
      consultorId,
      atribuidoEm: lead.atribuidoEm ?? new Date(),
      qualifWhatsappStatus: "concluida",
      qualifWhatsappEm: new Date(),
    })
    .where(eq(leads.id, lead.id));
  if (deveMover && lead.status !== "reuniao_agendada") {
    await db.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      tipo: "mudanca_status",
      conteudo: `Status alterado de ${lead.status} para reuniao_agendada`,
      metadata: {
        de: lead.status,
        para: "reuniao_agendada",
        canal: "whatsapp_ia",
        automatico: true,
      } as never,
    });
    const [atualizado] = await db.select().from(leads).where(eq(leads.id, lead.id)).limit(1);
    if (atualizado) {
      await notifyPartnerPortal(atualizado, "reuniao_agendada").catch(() => {});
    }
  }
  // reuniao_agendada não tem cadência de follow-up → limpa estado anterior.
  if (deveMover) await aoMudarStatusCadencia(lead.id, "reuniao_agendada");
  // Reunião marcada pela Heloísa: o evento nasce no CRM.
  if (ehCgi(lead)) {
    await capiEvento(lead, "Schedule", { origem: "crm" }).catch((e) =>
      console.error("[sdr] CAPI Schedule falhou:", e),
    );
  }
}

type ReuniaoConversa = {
  id: string;
  rotulo: string;
  agoraEhAHora: boolean;
  /** O horário de início já passou. */
  comecou: boolean;
  meetLink: string | null;
};

/** Reunião que importa pra conversa: futura, ou que começou há pouco. */
async function reuniaoDaConversa(leadId: string): Promise<ReuniaoConversa | null> {
  const [r] = await db
    .select({ id: reunioes.id, inicio: reunioes.inicio, meetLink: reunioes.meetLink })
    .from(reunioes)
    .where(
      and(
        eq(reunioes.leadId, leadId),
        inArray(reunioes.status, ["agendada", "realizada"]),
        gte(reunioes.inicio, new Date(Date.now() - 90 * 60_000)),
      ),
    )
    .orderBy(reunioes.inicio)
    .limit(1);
  if (!r) return null;
  const diff = Date.now() - r.inicio.getTime();
  const rotulo = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(r.inicio);
  return {
    id: r.id,
    rotulo,
    agoraEhAHora: diff > -20 * 60_000 && diff < 75 * 60_000,
    comecou: diff > 0,
    meetLink: r.meetLink,
  };
}

// ── Máquina de estados do SDR ────────────────────────────────────────────────

type Saida = {
  texto: string | null;
  tag?: Record<string, unknown>;
  /**
   * Simulação indicativa em PDF: "antes" do texto (só sai se ainda não foi ou
   * se o valor mudou), "depois" do texto com a pergunta se faz sentido (logo
   * após a confirmação dos valores), ou "nao".
   */
  simulacao?: "antes" | "depois" | "nao";
  /** A legenda do PDF termina perguntando se faz sentido (passo 3). */
  simulacaoComPergunta?: boolean;
  /** Fora do roteiro: o PDF sai mesmo sendo a primeira mensagem da Heloísa. */
  simulacaoSemConfirmacao?: boolean;
  /** Momento errado pra 1ª simulação: só sai a versão com valor atualizado. */
  simulacaoSoAtualizacao?: boolean;
  /** Mandado no lugar do PDF se a simulação "depois" não sair. */
  seSimulacaoFalhar?: string | null;
};

/** Contexto que vale pra qualquer fase: simulação e documentos. */
type ContextoExtra = Pick<OpcoesTurno, "simulacao" | "avaliacaoSimulacao" | "documentos" | "conjugeCitado">;

/**
 * Quem marcou reunião pelo site (fase "agenda"): mesmo roteiro, sem oferta de
 * horários — a reunião já existe. Imóvel fora da política ainda é recusado (e a
 * reunião cancelada); reprovação do motor não cancela nada, o consultor avalia.
 */
async function fluxoAntesDaReuniao(
  lead: Lead,
  turn: HeloisaTurn,
  ofertaDocs: boolean,
  reuniao: ReuniaoConversa,
): Promise<Saida> {
  const nome = primeiroNome(lead);
  const aval = avaliarQualificacao(montarFatos(lead, turn.qualificacao));

  if (aval.recusaDefinitiva) {
    await desqualificarPorImovel(lead, aval.reprovados.join("; "));
    const cancelou = await cancelarReuniaoDoLead(lead);
    const recusa = msgRecusaImovel(nome, aval.recusaDefinitiva);
    return {
      texto: cancelou ? `${recusa}\n\nPor isso, cancelei a reunião que estava marcada.` : recusa,
      tag: { desqualificado_aviso: true },
    };
  }
  // Escolheu horário, mas a reunião já existe (marcou pelo site no meio da rodada).
  if (turn.agendar?.inicio) {
    return {
      texto: `${nome ? `${nome}, você` : "Você"} já tem a reunião de ${reuniao.rotulo} na agenda 🙂 Se quiser mudar o horário, é só me pedir para remarcar.`,
    };
  }
  // Só fecha quando a Heloísa encerra o roteiro — antes disso a resposta dela
  // (inclusive a uma pergunta do cliente) não é trocada. Se não encerrar nunca,
  // a própria reunião encerra a fase.
  if (!turn.encerrar) return { texto: turn.resposta };

  await concluirQualif(lead.id);
  if (aval.qualificado) {
    await validarLead(lead, null).catch((e) => console.error("[sdr] validação falhou:", e));
  }
  const pontos = aval.faltando.length > 0 ? aval.faltando : aval.qualificado ? [] : aval.reprovados;
  await registrarEvento(
    lead.id,
    pontos.length
      ? `Heloísa fez a qualificação antes da reunião (${reuniao.rotulo}). Pontos pra ver na conversa: ${pontos.join("; ")}.`
      : `Heloísa fez a qualificação antes da reunião (${reuniao.rotulo}): sem pontos de atenção.`,
    { kind: "qualificacao_antes_reuniao", reuniaoId: reuniao.id, pontos },
  );
  const consultor = lead.consultorId ? await consultorDoLead(lead.consultorId) : null;
  const quem = consultor ? `o ${consultor.nome.split(" ")[0]}` : "o consultor";
  const fecho = `Obrigada${nome ? `, ${nome}` : ""}! Deixei tudo anotado para ${quem} chegar preparado na reunião de ${reuniao.rotulo} 🙂`;
  const perguntar = ofertaDocs && !reprovacaoDispensaDocumentos(aval.reprovados);
  return {
    texto: perguntar ? `${fecho}\n\n${perguntaAdiantarDocumentos(true)}` : fecho,
    tag: perguntar ? { oferta_documentos: true } : undefined,
  };
}

/** Cancela a reunião aberta do lead e avisa o consultor. */
async function cancelarReuniaoDoLead(lead: Lead): Promise<boolean> {
  const reuniao = await reuniaoAtivaDoLead(lead.id);
  if (!reuniao) return false;
  try {
    await cancelarReuniao(reuniao.reuniaoId);
  } catch (e) {
    console.error("[sdr] cancelar reunião falhou:", e);
    return false;
  }
  if (reuniao.consultorEmail && reuniao.consultorNome) {
    await sendReuniaoConsultorEmail({
      to: reuniao.consultorEmail,
      consultorNome: reuniao.consultorNome,
      lead,
      quando: reuniao.rotulo,
      meetLink: null,
      tipo: "cancelada",
    }).catch((e) => console.error("[sdr] email de cancelamento falhou:", e));
  }
  return true;
}

/** Registra de que fase a remarcação partiu, pra voltar pra ela depois. */
async function iniciarRemarcacao(lead: Lead): Promise<void> {
  if (lead.qualifWhatsappStatus === "remarcando") return;
  await db.update(leads).set({ qualifWhatsappStatus: "remarcando" }).where(eq(leads.id, lead.id));
  await registrarEvento(lead.id, "O cliente quer mexer na reunião marcada.", {
    kind: "remarcacao_iniciada",
    de: lead.qualifWhatsappStatus,
  });
}

/** Fim da remarcação: quem ainda devia a qualificação antes da reunião volta pra ela. */
async function encerrarRemarcacao(leadId: string): Promise<void> {
  const [r] = await db
    .select({ metadata: interacoes.metadata })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'remarcacao_iniciada'`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  const de = (r?.metadata as { de?: string } | null)?.de;
  if (de !== "agenda") return concluirQualif(leadId);
  // Condicional: se o consultor assumiu nesse meio-tempo, não reabre.
  await db
    .update(leads)
    .set({ qualifWhatsappStatus: "agenda" })
    .where(and(eq(leads.id, leadId), eq(leads.qualifWhatsappStatus, "remarcando")));
}

/**
 * Máquina de estados do SDR (só roda atrás do flag `sdrAtivo`). A cada turno:
 *  - fase "agendando" + cliente escolheu um horário → cria a reunião + link docs;
 *  - imóvel fora da política (rural, terreno fora de condomínio, lote com
 *    dívida na loteadora) → recusa;
 *  - qualificação completa + QUALIFICADO → atribui consultor por valor e oferta horários;
 *  - qualificação completa + reprovado (ou qualificado sem agenda) → fila MANUAL;
 *  - a IA encerrou mas ainda falta dado → fila MANUAL (antes a conversa travava
 *    com o "vou te mandar o link" sem link);
 *  - ainda faltam dados → segue a conversa normal da Heloísa.
 */
async function fluxoSdr(
  lead: Lead,
  turn: HeloisaTurn,
  docsCompletos: boolean,
  reuniaoMarcada: ReuniaoConversa | null = null,
): Promise<Saida> {
  const nome = primeiroNome(lead);
  // Passo 5 do atendimento: no fim da qualificação, pergunta se o cliente quer
  // adiantar a documentação essencial (em vez de soltar o link do portal).
  const ofertaDocs = !docsCompletos;
  const tagDocs = ofertaDocs ? { oferta_documentos: true } : undefined;
  const fase = lead.qualifWhatsappStatus;

  // Já existe reunião (inclusive marcada pelo site no meio desta rodada): nunca
  // ofertar horários nem criar uma segunda.
  const reuniaoExistente = reuniaoMarcada ?? (await reuniaoDaConversa(lead.id));
  if (reuniaoExistente) return fluxoAntesDaReuniao(lead, turn, ofertaDocs, reuniaoExistente);

  // ── Fase de agendamento: o cliente escolheu um horário? ──
  if (fase === "agendando") {
    const consultor = lead.consultorId ? await consultorDaAgenda(lead.consultorId) : null;
    if (consultor && turn.agendar?.inicio) {
      const chk = await horarioEstaLivre(consultor.email, turn.agendar.inicio);
      if (chk.ok) {
        try {
          const ag = await agendarReuniao({
            leadId: lead.id,
            leadNome: lead.nome ?? "",
            consultorId: consultor.id,
            consultorEmail: consultor.email,
            clienteEmail: lead.email,
            inicioISO: turn.agendar.inicio,
            fimISO: chk.fimISO,
          });
          await marcarReuniaoAgendada(lead, consultor.id);
          const docsUrl = await gerarPortalUrl(lead.id);
          if (lead.email) {
            await sendReuniaoConfirmadaEmail({
              to: lead.email,
              primeiroNome: nome,
              consultorNome: consultor.nome,
              quando: ag.rotulo,
              meetLink: ag.meetLink,
              docsUrl,
            }).catch((e) => console.error("[sdr] email de confirmação falhou:", e));
          }
          // Email interno pro CONSULTOR — o Google não avisa o organizador do
          // próprio evento (só convidados), então sem isso ele não fica sabendo.
          await sendReuniaoConsultorEmail({
            to: consultor.email,
            consultorNome: consultor.nome,
            lead,
            quando: ag.rotulo,
            meetLink: ag.meetLink,
            tipo: "agendada",
          }).catch((e) => console.error("[sdr] email pro consultor falhou:", e));
          return { texto: msgConfirmacao(ag.rotulo, ag.meetLink, ofertaDocs), tag: tagDocs };
        } catch (e) {
          console.error("[sdr] agendarReuniao falhou — reoferta:", e);
        }
      }
      // horário indisponível (ou erro ao criar) → reoferta horários
      return { texto: msgReoferta(await horariosDisponiveis(consultor.email)) };
    }
    // Cliente RECUSOU a reunião (ex.: "prefiro por mensagem") e a IA encerrou →
    // fluxo manual: conclui a qualificação e anexa o link do portal.
    if (turn.encerrar) {
      await concluirQualif(lead.id);
      if (consultor) {
        await sendLeadAssignedEmail(lead, consultor.email, consultor.nome).catch(
          (e) => console.error("[sdr] email de atribuição falhou:", e),
        );
      }
      return {
        texto: ofertaDocs ? `${turn.resposta}\n\n${perguntaAdiantarDocumentos(false)}` : turn.resposta,
        tag: tagDocs,
      };
    }
    // TRAVA anti-reunião-fantasma: a IA afirmou agendamento sem preencher
    // `agendar` → nenhuma reunião existiria. Troca por um pedido de confirmação.
    if (afirmaAgendamento(turn.resposta)) {
      console.warn("[sdr] IA afirmou agendamento SEM payload — pedindo confirmação");
      const slotsG = consultor ? await horariosDisponiveis(consultor.email) : [];
      return { texto: msgConfirmarHorario(nome, slotsG) };
    }
    return { texto: turn.resposta };
  }

  const aval = avaliarQualificacao(montarFatos(lead, turn.qualificacao));

  // ── Imóvel fora da política → recusa + desqualifica ──
  if (aval.recusaDefinitiva) {
    await desqualificarPorImovel(lead, aval.reprovados.join("; "));
    return {
      texto: msgRecusaImovel(nome, aval.recusaDefinitiva),
      tag: { desqualificado_aviso: true },
    };
  }

  // ── Ainda faltam dados ──
  if (aval.faltando.length > 0) {
    // (link do portal, se pedido, é anexado uma vez só em decidirResposta)
    if (!turn.encerrar) return { texto: turn.resposta };
    // A IA considerou a conversa encerrada mas o motor não tem tudo → não
    // deixa a conversa pendurada: vai pra fila manual, com o motivo registrado.
    await concluirQualif(lead.id);
    await registrarEvento(
      lead.id,
      `Heloísa encerrou a qualificação sem confirmar: ${aval.faltando.join("; ")} — caso segue pra análise do consultor.`,
      { kind: "qualificacao_incompleta", faltando: aval.faltando },
    );
    return { texto: msgManual(nome, ofertaDocs), tag: tagDocs };
  }

  // ── Qualificado → roteia por valor e oferta horários ──
  if (aval.qualificado) {
    // Valores confirmados na conversa + critérios aprovados → tenta marcar o
    // lead como validado (só marca com score ≥ 650). Não bloqueia a resposta.
    await validarLead(lead, null).catch((e) => console.error("[sdr] validação falhou:", e));
    // GATE DE SCORE: score consultado < corte → NÃO oferece reunião. A
    // qualificação conclui normalmente e o caso vai pra análise manual do
    // consultor (regra do owner; sem score = fail-open, oferta normal).
    if (await scoreBloqueiaReuniao(lead.id)) {
      const consultorGate = await consultorParaLead(lead);
      if (consultorGate) {
        await db
          .update(leads)
          .set({ consultorId: consultorGate.id, atribuidoEm: lead.atribuidoEm ?? new Date() })
          .where(eq(leads.id, lead.id));
        await db.insert(interacoes).values({
          leadId: lead.id,
          autorId: null,
          tipo: "mudanca_atribuicao",
          conteudo: `Atribuído a ${consultorGate.nome} pela Heloísa (qualificado — análise manual por score).`,
          metadata: { canal: "whatsapp_ia", consultorId: consultorGate.id, automatico: true } as never,
        });
        await sendLeadAssignedEmail(lead, consultorGate.email, consultorGate.nome).catch(
          (e) => console.error("[sdr] email de atribuição falhou:", e),
        );
      }
      const c = await ultimaConsultaScore(lead.id);
      if (c?.score != null) {
        await registrarSupressaoPorScore(lead.id, c.score, "heloisa").catch(() => {});
      }
      await concluirQualif(lead.id);
      // O "Pra adiantar a análise…" vem do anexarLinkDocumentos — não repetir aqui.
      const fecho = `Perfeito${nome ? `, ${nome}` : ""}! Já tenho tudo o que preciso 🙂 O consultor responsável vai analisar os detalhes do seu caso e falar com você.`;
      return {
        texto: ofertaDocs ? `${fecho}\n\n${perguntaAdiantarDocumentos(false)}` : fecho,
        tag: tagDocs,
      };
    }

    const consultor = await consultorParaLead(lead);
    if (consultor) {
      const slots = await horariosDisponiveis(consultor.email);
      if (slots.length) {
        await db
          .update(leads)
          .set({
            consultorId: consultor.id,
            atribuidoEm: new Date(),
            qualifWhatsappStatus: "agendando",
          })
          .where(eq(leads.id, lead.id));
        await db.insert(interacoes).values({
          leadId: lead.id,
          autorId: null,
          tipo: "mudanca_atribuicao",
          conteudo: `Atribuído a ${consultor.nome} pela Heloísa (lead qualificado).`,
          metadata: {
            canal: "whatsapp_ia",
            consultorId: consultor.id,
            automatico: true,
          } as never,
        });
        return { texto: msgOfertaHorarios(nome, slots) };
      }
    }
    console.warn("[sdr] qualificado mas sem consultor/horário disponível → manual");
  }

  // ── Reprovado (ou qualificado sem agenda) → fila MANUAL ──
  await concluirQualif(lead.id);
  const semDocs = reprovacaoDispensaDocumentos(aval.reprovados);
  const perguntar = ofertaDocs && !semDocs;
  return { texto: msgManual(nome, perguntar), tag: perguntar ? { oferta_documentos: true } : undefined };
}

/**
 * Fluxo de REMARCAÇÃO/cancelamento (atrás do flag SDR). Roda quando o lead já tem
 * reunião futura e quer mexer nela. Injeta a agenda do consultor + a reunião atual
 * no contexto da Heloísa; conforme o turno:
 *  - cancelar → remove do Google + volta o lead pro funil ativo (conversa_inicial);
 *  - novo horário escolhido → PATCH no Google (mantém o Meet) + e-mail atualizado;
 *  - manter/encerrar → volta o estado pra "concluida".
 * Sem reunião ativa (já passou/cancelada) → cai na conversa pós-qualificação.
 */
async function fluxoRemarcacao(
  lead: Lead,
  mensagens: Mensagem[],
  textoCliente: string,
  checar: () => Promise<void>,
  extra: ContextoExtra,
): Promise<Saida | null> {
  const reuniao = await reuniaoAtivaDoLead(lead.id);
  if (!reuniao || !reuniao.consultorEmail) {
    if (lead.qualifWhatsappStatus === "remarcando") await concluirQualif(lead.id);
    return null; // quem chamou segue pela conversa pós-qualificação
  }

  const slots = await horariosDisponiveis(reuniao.consultorEmail);
  const turn = await conversarComHeloisa(lead, mensagens, {
    slots,
    remarcacao: { reuniaoAtual: reuniao.rotulo },
    ...extra,
  });
  await checar();

  if (turn.sinais.includes("pediu_atendente")) {
    return { texto: await passarParaConsultor(lead, textoCliente, turn.notaConsultor) };
  }
  await tratarSinais(lead, turn, textoCliente);

  // Só marca a fase quando há algo em aberto — dúvida respondida e mantida não
  // precisa passar por "remarcando".
  if (turn.agendar?.inicio || !turn.encerrar) await iniciarRemarcacao(lead);

  // Cancelar de vez → remove do Google, volta pro funil ativo.
  if (turn.cancelar) {
    await cancelarReuniao(reuniao.reuniaoId);
    if (reuniao.consultorEmail && reuniao.consultorNome) {
      await sendReuniaoConsultorEmail({
        to: reuniao.consultorEmail,
        consultorNome: reuniao.consultorNome,
        lead,
        quando: reuniao.rotulo,
        meetLink: null,
        tipo: "cancelada",
      }).catch((e) => console.error("[sdr] email de cancelamento falhou:", e));
    }
    // Só REGRIDE pra conversa_inicial se o lead ainda está em estágio
    // pré-reunião — lead que já avançou mantém o status.
    const deveVoltar = desfechoReuniaoMoveLead(lead.status);
    await db
      .update(leads)
      .set({
        ...(deveVoltar ? { status: "conversa_inicial" } : {}),
        qualifWhatsappStatus: "concluida",
        qualifWhatsappEm: new Date(),
      })
      .where(eq(leads.id, lead.id));
    if (deveVoltar) {
      await aoMudarStatusCadencia(lead.id, "conversa_inicial");
      await db.insert(interacoes).values({
        leadId: lead.id,
        autorId: null,
        tipo: "mudanca_status",
        conteudo: `Status alterado de ${lead.status} para conversa_inicial (reunião cancelada pelo cliente)`,
        metadata: {
          de: lead.status,
          para: "conversa_inicial",
          canal: "whatsapp_ia",
          automatico: true,
          reuniao_cancelada: true,
        } as never,
      });
      const [atualizado] = await db.select().from(leads).where(eq(leads.id, lead.id)).limit(1);
      if (atualizado) {
        await notifyPartnerPortal(atualizado, "conversa_inicial").catch(() => {});
      }
    }
    return { texto: turn.resposta };
  }

  // Novo horário escolhido → PATCH no Google (mantém o Meet).
  if (turn.agendar?.inicio) {
    const chk = await horarioEstaLivre(reuniao.consultorEmail, turn.agendar.inicio);
    if (chk.ok) {
      try {
        const r = await remarcarReuniao(reuniao.reuniaoId, turn.agendar.inicio, chk.fimISO);
        await encerrarRemarcacao(lead.id);
        if (lead.email && reuniao.consultorNome) {
          await sendReuniaoConfirmadaEmail({
            to: lead.email,
            primeiroNome: primeiroNome(lead),
            consultorNome: reuniao.consultorNome,
            quando: r.rotulo,
            meetLink: r.meetLink,
            docsUrl: await gerarPortalUrl(lead.id),
          }).catch((e) => console.error("[sdr] email de remarcação falhou:", e));
        }
        if (reuniao.consultorEmail && reuniao.consultorNome) {
          await sendReuniaoConsultorEmail({
            to: reuniao.consultorEmail,
            consultorNome: reuniao.consultorNome,
            lead,
            quando: r.rotulo,
            meetLink: r.meetLink,
            tipo: "remarcada",
          }).catch((e) => console.error("[sdr] email pro consultor falhou:", e));
        }
        return {
          texto: `Pronto, remarcado! ✅ ${r.rotulo} (horário de Brasília). Atualizei o convite no seu calendário${r.meetLink ? ` — é o mesmo link do Meet: ${r.meetLink}` : ""}.`,
        };
      } catch (e) {
        console.error("[sdr] remarcar falhou — reoferta:", e);
      }
    }
    return { texto: msgReoferta(await horariosDisponiveis(reuniao.consultorEmail)) };
  }

  // Manteve a reunião (ou só tirou dúvida) → volta pra fase de onde veio.
  if (turn.encerrar) {
    if (lead.qualifWhatsappStatus === "remarcando") await encerrarRemarcacao(lead.id);
    return { texto: turn.silenciar ? null : turn.resposta };
  }
  // Mesma trava da fase de agendamento: "remarcado pra terça às 10h" sem payload.
  if (afirmaAgendamento(turn.resposta)) {
    console.warn("[sdr] remarcação afirmada SEM payload — pedindo confirmação");
    return { texto: msgConfirmarHorario(primeiroNome(lead), slots) };
  }
  return { texto: turn.silenciar ? null : turn.resposta };
}

/**
 * Conversa depois da qualificação. Antes: uma resposta fixa ("o consultor já
 * vai entrar em contato") e silêncio — ~40 leads ficaram sem resposta a
 * perguntas reais. Agora a Heloísa responde o que sabe (documentos, como
 * funciona), alerta o consultor no que é dele, e marca no CRM quando o cliente
 * está esperando na reunião.
 */
async function conversaPosQualificacao(
  lead: Lead,
  mensagens: Mensagem[],
  textoCliente: string,
  checar: () => Promise<void>,
  extra: ContextoExtra,
): Promise<Saida> {
  const [consultor, reuniao] = await Promise.all([
    lead.consultorId ? consultorDoLead(lead.consultorId) : Promise.resolve(null),
    reuniaoDaConversa(lead.id),
  ]);
  const fase: FasePosQualificacao = {
    consultorNome: consultor?.nome ?? null,
    reuniao: reuniao ? { rotulo: reuniao.rotulo, agoraEhAHora: reuniao.agoraEhAHora } : null,
    statusLabel: SYSTEM_STATUS_LABEL[lead.status] ?? lead.status,
  };
  const turn = await conversarComHeloisa(lead, mensagens, { posQualificacao: fase, ...extra });
  await checar();
  // Valor novo dito depois da qualificação também atualiza o lead (e a
  // simulação, que sai de novo com o valor atualizado). Status não muda.
  await persistirQualificacao(lead, turn, false);
  await registrarExtrasDoTurno(lead, turn);

  if (turn.sinais.includes("pediu_atendente")) {
    return { texto: await passarParaConsultor(lead, textoCliente, turn.notaConsultor) };
  }
  await tratarSinais(lead, turn, textoCliente);
  if (turn.sinais.includes("consultor_ausente") && reuniao) {
    // Marca na reunião também — quem lançar o desfecho depois vê que o cliente
    // estava lá (não é no-show do cliente).
    await registrarEvento(lead.id, "Reunião: o cliente compareceu e aguardou o consultor.", {
      kind: "reuniao_cliente_aguardou",
      reuniaoId: reuniao.id,
    });
  }

  if (turn.silenciar) return { texto: null };

  // Sem texto da IA: só cai no "já avisei o consultor" quando de fato houve
  // alerta (desistência não avisa ninguém por e-mail).
  if (!turn.resposta && turn.sinais.every((s) => s === "desistiu")) return { texto: null };
  let texto = turn.resposta || msgFallbackAtivo(lead);
  if (turn.anexarLinkReuniao && reuniao?.meetLink) {
    texto = `${texto}\n\nLink da videochamada: ${reuniao.meetLink}`;
  }
  if (turn.anexarLinkDocumentos && !turn.pedirDocumentos) texto = await anexarLinkDocumentos(lead.id, texto);
  // A própria Heloísa ofereceu adiantar os documentos → registra, pra não
  // oferecer de novo na próxima mensagem.
  const ofereceu =
    !extra.documentos?.ofertada && /documentos essenciais/i.test(texto) && !turn.pedirDocumentos;
  const momentoDaSimulacao =
    !reuniao?.agoraEhAHora &&
    turn.sinais.length === 0 &&
    desfechoReuniaoMoveLead(lead.status);
  return {
    texto: await anexarPedidoDocumentos(lead, turn, texto),
    simulacao: "antes",
    simulacaoSemConfirmacao: momentoDaSimulacao,
    simulacaoSoAtualizacao: !momentoDaSimulacao,
    tag:
      ofereceu || turn.pedirDocumentos || !turn.resposta
        ? {
            ...(ofereceu || turn.pedirDocumentos ? { oferta_documentos: true } : {}),
            // Sem texto da IA saiu o "já avisei o consultor": não é resposta.
            ...(!turn.resposta ? { fallback: true } : {}),
          }
        : undefined,
  };
}

// ── Consultor atendendo ──────────────────────────────────────────────────────

/**
 * O consultor já fez contato: a Heloísa não conduz mais nada (sem IA, sem
 * agenda, sem simulação). Avisa o cliente UMA vez, na próxima mensagem dele, e
 * repassa por e-mail o que ele escrever. Documentos que chegarem continuam
 * sendo organizados (processarConversa). Owner, 29/11/2026.
 */
async function respostaComConsultor(lead: Lead, textoCliente: string): Promise<Saida> {
  const [consultor, reuniao, avisado, jaFalou] = await Promise.all([
    lead.consultorId ? consultorDoLead(lead.consultorId) : Promise.resolve(null),
    reuniaoDaConversa(lead.id),
    jaEnviouComTag(lead.id, "aviso_consultor_assumiu"),
    heloisaJaFalou(lead.id),
  ]);
  if (lead.qualifWhatsappStatus !== "concluida") await concluirQualif(lead.id);
  await alertarEquipe(
    lead,
    reuniao?.agoraEhAHora ? "escreveu_na_reuniao" : "escreveu_ao_consultor",
    textoCliente,
    avisado ? "" : "A Heloísa avisou o cliente de que o atendimento agora é com você.",
  );
  if (avisado) return { texto: null };
  return {
    texto: msgConsultorAssumiu(primeiroNome(lead), consultor?.nome ?? null, jaFalou),
    tag: { aviso_consultor_assumiu: true },
  };
}

// ── Orquestração ─────────────────────────────────────────────────────────────

/** Já enviamos esta mensagem marcada a este lead? (avisos únicos) */
async function jaEnviouComTag(leadId: string, tag: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_enviado"),
        sql`${interacoes.metadata} ->> ${tag} = 'true'`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Interrompe a rodada sem enviar nada (veio mensagem nova, ou um humano assumiu). */
class RodadaSuperada extends Error {
  constructor(readonly motivo: "mais_nova" | "humano") {
    super(motivo);
  }
}

async function decidirResposta(
  lead: Lead,
  phone: string,
  pendentes: Pendente[],
  lidos: ArquivoLido[],
  checar: () => Promise<void>,
): Promise<Saida> {
  const textoCliente = pendentes.map((p) => p.conteudo).join("\n");
  const ultimo = pendentes[pendentes.length - 1]!;
  const sdrOn = aceitaContatoAutomatizado(lead) && sdrAtivo(phone);

  if (!aceitaContatoAutomatizado(lead)) {
    // Outro produto (ex.: condomínio) ou cliente indicado por parceiro: sem
    // Heloísa. A mensagem fica na timeline pro consultor; o cliente recebe UM
    // aviso e depois silêncio.
    console.log("[whatsapp] outro produto ou cliente de parceiro → sem Heloísa");
    if (await jaEnviouComTag(lead.id, "outro_produto_aviso")) return { texto: null };
    return {
      texto:
        "Oi! Aqui é a Credios 👋 Recebemos a sua mensagem — o consultor responsável pelo seu atendimento já vai falar com você.",
      tag: { outro_produto_aviso: true },
    };
  }

  if (lead.status === "desqualificado" && ehMotivoAdministrativo(lead.motivoDesqualificacao)) {
    // Cadastro encerrado como duplicado/teste: o crédito não foi recusado, então
    // nada de "não conseguimos seguir". Só chega aqui sem outro lead em andamento
    // no mesmo número (acharLead) ou se encerraram no meio da rodada. O consultor
    // é avisado e o cliente ouve isso UMA vez.
    await alertarEquipe(
      lead,
      "precisa_consultor",
      textoCliente,
      `O cliente escreveu num cadastro encerrado como "${lead.motivoDesqualificacao}".`,
    );
    if (await jaEnviouComTag(lead.id, "encerrado_administrativo_aviso")) return { texto: null };
    return {
      texto: msgFallbackAtivo(lead),
      tag: { encerrado_administrativo_aviso: true, fallback: true },
    };
  }

  if (lead.status === "desqualificado") {
    // Avisa UMA vez; depois não responde, mas o consultor fica sabendo que o
    // cliente voltou (às vezes com fato novo, ex.: "tenho outro imóvel").
    if (await jaEnviouComTag(lead.id, "desqualificado_aviso")) {
      await alertarEquipe(lead, "desqualificado_voltou", textoCliente, "");
      return { texto: null };
    }
    return { texto: msgDesqualificado(lead), tag: { desqualificado_aviso: true } };
  }

  // Consultor ativo → a Heloísa sai (vale pra qualquer perfil e fase).
  if (await consultorFezContato(lead.id)) return respostaComConsultor(lead, textoCliente);

  let status = lead.qualifWhatsappStatus;
  // Marcou reunião pelo site e ainda deve a qualificação. Sem reunião (passou
  // ou foi cancelada) a fase acabou; na hora dela não é hora de questionário.
  let antesDaReuniao: ReuniaoConversa | null = null;
  if (status === "agenda") {
    const r = await reuniaoDaConversa(lead.id);
    if (!r) {
      await concluirQualif(lead.id);
      status = "concluida";
    } else if (!r.agoraEhAHora && !r.comecou) {
      antesDaReuniao = r;
    }
  }
  const posQualificacao = status === "concluida" || (status === "agenda" && !antesDaReuniao);

  if (pendentes.every((p) => p.audioFalhou)) {
    return {
      texto:
        "Recebi seu áudio, mas não consegui escutar certinho por aqui 🙏 Pode me mandar por texto?",
    };
  }

  const mensagens = await montarMensagens(lead.id, pendentes);
  const simEstado = await estadoSimulacao(lead);
  const docs = await situacaoDocumentos(lead.id);
  // Documento cita companheiro(a)/cônjuge e o cadastro não indica união →
  // a Heloísa pergunta (pode precisar assinar e mandar documentos).
  const conjugeCitado =
    docs.conjugeCitado &&
    !/casad|uni[aã]o/i.test(lead.estadoCivil ?? "") &&
    !(await estadoCivilJaInformado(lead.id))
      ? docs.conjugeCitado
      : null;
  const extra: ContextoExtra = {
    conjugeCitado,
    simulacao: simEstado,
    avaliacaoSimulacao: simEstado === "enviada" ? await avaliacaoDaSimulacao(lead.id) : null,
    documentos: {
      ofertada: await jaEnviouComTag(lead.id, "oferta_documentos"),
      recebidos: docs.itens.filter((i) => i.ok).map((i) => i.rotulo),
      faltando: docs.faltando.map((i) => (i.pendencia ? `${i.rotulo} (${i.pendencia})` : i.rotulo)),
      chegaramAgora: lidos.map((l) => `${l.destino}${l.legivel ? "" : " — ILEGÍVEL"}: ${l.resumo}`),
    },
  };
  // Fora do roteiro (pós-qualificação, remarcação) a simulação prevista sai
  // direto, antes da mensagem — a Heloísa não deve pedir confirmação de valores.
  const extraForaDoRoteiro: ContextoExtra = {
    ...extra,
    simulacao: simEstado === "prevista" ? "enviando_agora" : simEstado,
  };

  const qualificadoOuAgenda = status === "concluida" || status === "agenda";
  const pedeMudanca = antesDaReuniao ? querMexerNaReuniaoNoRoteiro : querMexerNaReuniao;
  if (sdrOn && (status === "remarcando" || (qualificadoOuAgenda && pedeMudanca(textoCliente)))) {
    // Na hora da reunião, "atrasou?"/"não consigo entrar" é sobre a reunião
    // acontecendo (consultor ausente), não pedido de remarcação.
    const naHora = qualificadoOuAgenda && (await reuniaoDaConversa(lead.id))?.agoraEhAHora;
    if (!naHora) {
      const r = await fluxoRemarcacao(lead, mensagens, textoCliente, checar, extraForaDoRoteiro);
      if (r) return r;
    }
    // Sem reunião ativa pra mexer: a qualificação já acabou → conversa normal.
    return conversaPosQualificacao(lead, mensagens, textoCliente, checar, extraForaDoRoteiro);
  }

  if (posQualificacao) {
    return conversaPosQualificacao(lead, mensagens, textoCliente, checar, extraForaDoRoteiro);
  }

  // Botão "Agora não" do template de abertura → pausa sem prometer silêncio
  // eterno (antes: "não vou te enviar mais mensagens" e logo depois o bot
  // voltava a falar). Se o cliente escrever depois, a conversa continua.
  if ((status == null || status === "template_enviado") && pendentes.length === 1 && ehOptOut(ultimo.conteudo)) {
    await db
      .update(leads)
      .set({ qualifWhatsappStatus: "optout" })
      .where(
        and(
          eq(leads.id, lead.id),
          or(isNull(leads.qualifWhatsappStatus), eq(leads.qualifWhatsappStatus, "template_enviado")),
        ),
      );
    console.log("[whatsapp] opt-out (Agora não)");
    return {
      texto:
        "Sem problema! 🙂 Quando for um bom momento, é só me responder por aqui que a gente continua de onde parou.",
    };
  }

  // A conversa está acontecendo: marca o estado já na 1ª troca. Sem isso, no
  // SDR o lead ficava com status vazio durante a qualificação e o cron do
  // proativo mandava a abertura no meio da conversa (17 casos).
  if (sdrOn && (status == null || status === "template_enviado" || status === "optout")) {
    // Condicional: se o consultor assumiu nesse meio-tempo (virou "concluida"),
    // não desfaz a passagem de vez.
    await db
      .update(leads)
      .set({ qualifWhatsappStatus: "em_andamento" })
      .where(
        and(
          eq(leads.id, lead.id),
          or(
            isNull(leads.qualifWhatsappStatus),
            inArray(leads.qualifWhatsappStatus, ["template_enviado", "optout"]),
          ),
        ),
      );
  }

  // Na fase de agendamento, injeta os horários livres do consultor no contexto.
  let slots: Slot[] | undefined;
  if (sdrOn && status === "agendando" && lead.consultorId) {
    const c = await consultorDaAgenda(lead.consultorId);
    if (c) slots = await horariosDisponiveis(c.email);
  }
  const opts: OpcoesTurno = { slots, ...extra };
  if (antesDaReuniao) {
    const c = lead.consultorId ? await consultorDoLead(lead.consultorId) : null;
    opts.reuniaoMarcada = { consultor: c?.nome ?? null, rotulo: antesDaReuniao.rotulo };
  }
  if (!slots?.length) {
    opts.faltando = avaliarQualificacao(montarFatos(lead, {})).faltando;
  }

  const turn = await conversarComHeloisa(lead, mensagens, opts);
  await checar();
  await persistirQualificacao(lead, turn, !sdrOn && !antesDaReuniao);
  await registrarExtrasDoTurno(lead, turn);
  console.log(
    "[whatsapp] heloisa:",
    sdrOn ? "(sdr)" : turn.encerrar ? "ENCERROU" : "em andamento",
    "| qualif:",
    JSON.stringify(turn.qualificacao),
    turn.sinais.length ? `| sinais=${turn.sinais.join(",")}` : "",
    turn.agendar ? `| agendar=${turn.agendar.inicio}` : "",
  );

  if (turn.sinais.includes("pediu_atendente")) {
    return { texto: await passarParaConsultor(lead, textoCliente, turn.notaConsultor) };
  }
  await tratarSinais(lead, turn, textoCliente);
  if (turn.sinais.includes("desistiu")) {
    if (antesDaReuniao) {
      await alertarEquipe(
        lead,
        "precisa_consultor",
        textoCliente,
        `O cliente disse que não tem interesse e tem reunião marcada (${antesDaReuniao.rotulo}).`,
      );
    }
    return { texto: turn.resposta || null };
  }

  // Passo 2 do atendimento: o cliente confirmou os valores e a simulação
  // estava prevista → o PDF sai DEPOIS da confirmação curta da Heloísa, já
  // perguntando se faz sentido. Prevista mas ainda sem confirmação → não sai.
  // Fora disso, "antes": só sai se ainda não foi (lead antigo) ou se o valor
  // mudou (versão atualizada).
  // Simulação no roteiro:
  //  - prevista + a Heloísa já mostrou os valores + o cliente confirmou → sai
  //    DEPOIS da confirmação curta, perguntando se faz sentido. "Confirmou" =
  //    a IA marcou, ou respondeu sem pergunta nenhuma (está esperando o PDF);
  //  - prevista, a conversa já passou da confirmação (objetivo conhecido) e a
  //    IA não marcou → sai ANTES, ainda com a pergunta (rede de segurança);
  //  - prevista e o cliente ainda não confirmou → não sai;
  //  - já enviada (valor mudou) ou ficou elegível agora → sai ANTES, com a pergunta.
  // Se a "depois" não sair, vai a próxima pergunta do roteiro no lugar.
  const objetivoSabido = !!(lead.qualifObjetivo || turn.qualificacao.objetivo);
  const jaFalou = simEstado === "prevista" ? await heloisaJaFalou(lead.id) : true;
  const confirmou =
    turn.valoresConfirmados || (!turn.silenciar && !!turn.resposta && !turn.resposta.includes("?"));
  const simulacao: Saida["simulacao"] =
    simEstado !== "prevista"
      ? "antes"
      : !jaFalou
        ? "nao"
        : confirmou
          ? "depois"
          : objetivoSabido
            ? "antes"
            : "nao";
  const seSimulacaoFalhar =
    simulacao === "depois"
      ? proximaPerguntaRoteiro(
          objetivoSabido,
          avaliarQualificacao(montarFatos(lead, turn.qualificacao)).faltando,
        )
      : null;

  let saida: Saida;
  if (sdrOn || antesDaReuniao) {
    // Relê o lead: valores que o cliente corrigiu neste turno (crédito,
    // imóvel) já valem pro roteamento por valor e pros e-mails.
    const atual = (await carregarLead(lead.id)) ?? lead;
    saida = await fluxoSdr(atual, turn, docs.completo, antesDaReuniao);
    // Silêncio de cortesia só vale enquanto a Heloísa não tem nada a dizer.
    if (turn.silenciar && saida.texto === turn.resposta) saida = { texto: null };
  } else if (turn.silenciar) {
    saida = { texto: null };
  } else {
    // Fluxo sem SDR: no encerramento pergunta dos documentos.
    saida = {
      texto: turn.encerrar && !docs.completo ? `${turn.resposta}\n\n${perguntaAdiantarDocumentos(false)}` : turn.resposta,
      tag: turn.encerrar && !docs.completo ? { oferta_documentos: true } : undefined,
    };
  }
  if (saida.texto != null) {
    if (antesDaReuniao?.meetLink && turn.anexarLinkReuniao && !saida.tag?.desqualificado_aviso) {
      saida.texto = `${saida.texto}\n\nLink da videochamada: ${antesDaReuniao.meetLink}`;
    }
    if (turn.anexarLinkDocumentos && !turn.pedirDocumentos) {
      saida.texto = await anexarLinkDocumentos(lead.id, saida.texto);
    }
    saida.texto = await anexarPedidoDocumentos(lead, turn, saida.texto);
  }
  return { ...saida, simulacao: saida.simulacao ?? simulacao, simulacaoComPergunta: true, seSimulacaoFalhar };
}

const ESTADO_CIVIL_CADASTRO: Record<EstadoCivilInformado, string> = {
  solteiro: "Solteiro(a)",
  casado: "Casado(a)",
  uniao_estavel: "União Estável",
  divorciado: "Divorciado(a)",
  viuvo: "Viúvo(a)",
};

/** O cliente já disse o estado civil na conversa? (não perguntar de novo) */
async function estadoCivilJaInformado(leadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'estado_civil_informado'`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Fatos do turno que não são da qualificação: avaliação da simulação, IR, estado civil. */
async function registrarExtrasDoTurno(lead: Lead, turn: HeloisaTurn): Promise<void> {
  const q = turn.qualificacao;
  const ultimoDoTipo = async (kind: string) => {
    const [r] = await db
      .select({ metadata: interacoes.metadata })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, lead.id),
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = ${kind}`,
        ),
      )
      .orderBy(desc(interacoes.criadoEm))
      .limit(1);
    return (r?.metadata ?? null) as Record<string, unknown> | null;
  };
  const ultimaAvaliacao = q.avaliacao_simulacao ? await ultimoDoTipo("avaliacao_simulacao") : null;
  const repetida =
    ultimaAvaliacao?.avaliacao === q.avaliacao_simulacao &&
    (ultimaAvaliacao?.comentario ?? null) === (q.comentario_simulacao ?? null);
  if (q.avaliacao_simulacao && !repetida) {
    const rotulo = {
      faz_sentido: "faz sentido",
      quer_ajustar: "quer ajustar",
      nao_faz_sentido: "não faz sentido",
    }[q.avaliacao_simulacao];
    await registrarEvento(
      lead.id,
      `Simulação indicativa — o cliente achou: ${rotulo}${q.comentario_simulacao ? ` ("${q.comentario_simulacao}")` : ""}`,
      { kind: "avaliacao_simulacao", avaliacao: q.avaliacao_simulacao, comentario: q.comentario_simulacao ?? null },
    );
  }
  if (turn.estadoCivilInformado) {
    const estadoCivil = ESTADO_CIVIL_CADASTRO[turn.estadoCivilInformado];
    const anterior = await ultimoDoTipo("estado_civil_informado");
    if (anterior?.estadoCivil !== estadoCivil) {
      // Vale a fala do cliente: muda a documentação pedida (cônjuge/companheiro).
      await db.update(leads).set({ estadoCivil }).where(eq(leads.id, lead.id));
      await registrarEvento(
        lead.id,
        `O cliente informou o estado civil no WhatsApp: ${estadoCivil}${lead.estadoCivil && lead.estadoCivil !== estadoCivil ? ` (cadastro dizia ${lead.estadoCivil})` : ""}.`,
        { kind: "estado_civil_informado", estadoCivil, anterior: lead.estadoCivil ?? null },
      );
    }
  }
  const irJa =
    turn.naoDeclaraIr &&
    (await db
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, lead.id),
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = 'irpf_nao_declara'`,
          sql`${interacoes.metadata} ->> 'pessoa' = ${turn.naoDeclaraIr}`,
        ),
      )
      .limit(1)).length > 0;
  if (turn.naoDeclaraIr && !irJa) {
    await registrarEvento(
      lead.id,
      turn.naoDeclaraIr === "conjuge"
        ? "Quem compõe renda com o cliente não declara Imposto de Renda — IR dispensado na documentação essencial."
        : "O cliente não declara Imposto de Renda — IR dispensado na documentação essencial (o consultor avalia a comprovação de renda).",
      { kind: "irpf_nao_declara", pessoa: turn.naoDeclaraIr },
    );
  }
}

/**
 * O cliente aceitou adiantar os documentos (ou perguntou quais) → anexa a
 * lista exata do que falta pra ele, com o portal como alternativa. Documentação
 * já completa: não anexa nada (a Heloísa já diz isso pelo contexto).
 */
async function anexarPedidoDocumentos(lead: Lead, turn: HeloisaTurn, texto: string): Promise<string> {
  if (!turn.pedirDocumentos) return texto;
  const { faltando } = await situacaoDocumentos(lead.id);
  if (!faltando.length) return texto;
  let portal: string | null = null;
  try {
    const url = await gerarPortalUrl(lead.id);
    portal = url.startsWith("http") ? url : null;
  } catch {
    portal = null;
  }
  const nome = primeiroNome(lead);
  const abertura = semAnuncioDaLista(texto) || `Ótimo${nome ? `, ${nome}` : ""}!`;
  return `${abertura}\n\n${msgPedidoDocumentos(faltando, portal)}`;
}

/**
 * Chegou documento e a documentação essencial ficou completa → marca na
 * timeline e avisa o consultor (uma vez por lead).
 */
async function avisarSeDocumentosCompletos(lead: Lead): Promise<boolean> {
  try {
    const { completo, algumRecebido } = await situacaoDocumentos(lead.id);
    if (!completo || !algumRecebido) return false;
    const ja = await db
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, lead.id),
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = 'alerta_documentos_completos'`,
        ),
      )
      .limit(1);
    if (ja.length) return false;
    await alertarEquipe(lead, "documentos_completos", "", "A documentação essencial do cliente chegou completa.");
    return true;
  } catch (e) {
    console.error("[documentos] checagem de completude falhou:", e);
    return false;
  }
}

/** Uma ação HUMANA no lead desde o início da rodada (contato, status, atribuição…)? */
async function humanoAgiuDesde(leadId: string, desde: Date): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        gte(interacoes.criadoEm, desde),
        or(condicaoHumanoNoLead(leadId), sql`${interacoes.metadata} ->> 'handoff' IS NOT NULL`),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Processa o lote de mensagens de um lead. Chamado depois da espera de
 * agrupamento, a partir da ÚLTIMA mensagem registrada: se chegou outra depois,
 * desiste (quem processa a mais nova responde tudo junto).
 *
 * Rodadas do mesmo lead não se sobrepõem: cada uma reivindica o próprio lote;
 * se a anterior ainda está trabalhando (agenda, e-mails, envio), a nova espera
 * ela terminar e só então lê o lead e as pendentes — sem resposta dupla e sem
 * estado velho. Se a anterior desistir, devolve o lote e a nova pega tudo.
 *
 * Também desiste — sem enviar nada — se um humano mexeu no lead enquanto a
 * Heloísa pensava (caso de 9s entre o consultor atribuir e o bot reatribuir e
 * marcar reunião; troca de dono sem contato não interrompe — consultorParaLead
 * respeita a escolha manual).
 */
export async function processarConversa(
  phone: string,
  ref: EntradaRegistrada,
): Promise<{ preAnalise: string } | void> {
  const rodada = crypto.randomUUID();
  const inicio = new Date();
  const limite = Date.now() + ESPERA_RODADA_ANTERIOR_MS;

  let pendentes: Pendente[] = [];
  for (;;) {
    if (await existeMaisNova(ref.leadId, ref.interacaoId)) return;
    pendentes = await carregarPendentes(ref.leadId);
    if (!pendentes.length) return;
    if (!pendentes.some((p) => ocupadaPorOutra(p, rodada))) {
      const ids = pendentes.map((p) => p.id);
      const pegos = await reivindicar(ids, rodada);
      if (pegos.length === ids.length) break;
      await liberar(rodada); // outra rodada pegou parte no meio-tempo
    }
    if (Date.now() > limite) {
      console.warn("[whatsapp] rodada anterior ainda ocupada — desistindo; ela responde");
      return;
    }
    await dormir(1_500);
  }

  // Lido DEPOIS de reivindicar: reflete o que a rodada anterior gravou.
  const lead = await carregarLead(ref.leadId);
  if (!lead) {
    await liberar(rodada);
    return;
  }
  const ids = pendentes.map((p) => p.id);
  // Documentação ainda incompleta no começo: a rodada pode completar sem arquivo
  // ("não declaro IR", estado civil informado).
  const incompletaAntes =
    aceitaContatoAutomatizado(lead) &&
    (await situacaoDocumentos(lead.id)
      .then((s) => !s.completo && s.algumRecebido)
      .catch(() => false));

  const checar = async () => {
    if (await existeMaisNova(ref.leadId, ref.interacaoId)) throw new RodadaSuperada("mais_nova");
    if (await humanoAgiuDesde(lead.id, inicio)) throw new RodadaSuperada("humano");
  };

  // Arquivos do lote (fotos/PDFs): a IA lê e organiza nos documentos do lead
  // ANTES da resposta, pra Heloísa já dizer o que chegou e o que falta.
  let lidos: ArquivoLido[] = [];
  const caminhos = pendentes.flatMap((p) => (p.midia ? [p.midia.storagePath] : []));
  const leDocs = caminhos.length > 0 && aceitaContatoAutomatizado(lead);
  if (leDocs) {
    try {
      await lerDocumentosPendentes(lead.id);
      // Pelos arquivos DO LOTE — inclusive os lidos numa rodada anterior que
      // foi superada por mensagem nova.
      lidos = await leiturasDosArquivos(lead.id, caminhos);
    } catch (e) {
      console.error("[documentos] leitura do lote falhou:", e);
    }
  }

  let saida: Saida;
  try {
    saida = await decidirResposta(lead, phone, pendentes, lidos, checar);
  } catch (e) {
    if (e instanceof RodadaSuperada && e.motivo === "mais_nova") {
      console.log("[whatsapp] rodada superada por mensagem nova — lote devolvido");
      await liberar(rodada);
      return;
    }
    if (e instanceof RodadaSuperada) {
      // O consultor fez contato durante a rodada: a resposta da IA é
      // descartada e entra o aviso de que o atendimento é dele.
      console.log("[whatsapp] consultor agiu durante a rodada — Heloísa sai");
      const atual = (await carregarLead(lead.id)) ?? lead;
      saida = await respostaComConsultor(atual, pendentes.map((p) => p.conteudo).join("\n"));
    } else {
      console.error("[whatsapp] heloisa falhou — fallback:", e);
      // `fallback`: aviso de "já avisei o consultor" — na caixa de entrada não
      // conta como resposta (o cliente continua esperando alguém).
      saida = { texto: msgFallbackAtivo(lead), tag: { fallback: true } };
      await alertarEquipe(lead, "precisa_consultor", pendentes.map((p) => p.conteudo).join("\n"),
        "A Heloísa não conseguiu responder automaticamente (erro técnico).").catch(() => {});
    }
  }

  const podeSimulacao = !saida.tag?.desqualificado_aviso && !saida.tag?.outro_produto_aviso;
  const enviarTexto = async (texto: string, tag?: Record<string, unknown>) => {
    const env = await enviarTextoWhatsApp(phone, texto);
    await db.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      tipo: "whatsapp_enviado",
      conteudo: texto,
      metadata: {
        canal: "whatsapp_ia",
        automatico: true,
        wamid: env.id ?? null,
        ...(env.ok ? {} : { entrega: "failed", entrega_erro: `envio ${env.status}` }),
        ...(tag ?? {}),
      } as never,
    });
  };

  // Simulação "antes" (lead antigo que ainda não recebeu, ou valor mudou):
  // sai antes do texto, pra pergunta da Heloísa ficar por último.
  let enviouAlgo = false;
  if (podeSimulacao && saida.simulacao === "antes" && saida.texto) {
    enviouAlgo =
      (await talvezEnviarSimulacao(phone, lead.id, {
        comPergunta: saida.simulacaoComPergunta,
        semConfirmacao: saida.simulacaoSemConfirmacao,
        somenteAtualizacao: saida.simulacaoSoAtualizacao,
      })) || enviouAlgo;
  }
  if (saida.texto) {
    await enviarTexto(saida.texto, saida.tag);
    enviouAlgo = true;
  }
  // Simulação "depois": logo após a confirmação dos valores, com a pergunta
  // se faz sentido na legenda. Se não sair, a conversa segue com a próxima
  // pergunta do roteiro.
  if (podeSimulacao && saida.simulacao === "depois") {
    const foi = await talvezEnviarSimulacao(phone, lead.id, { comPergunta: true });
    if (foi) enviouAlgo = true;
    else if (saida.seSimulacaoFalhar) {
      await enviarTexto(saida.seSimulacaoFalhar);
      enviouAlgo = true;
    }
  }

  await marcarTratadas(ids, !enviouAlgo);
  if (!enviouAlgo) console.log("[whatsapp] silêncio intencional");
  // Completude pelo ESTADO (não só pelo que foi lido nesta rodada): o aviso
  // não se perde quando a rodada da última foto foi superada.
  // Pré-análise na hora (antes só no cron de 30 min — saía em cima da reunião).
  // Quem chamou gera depois de terminar o resto (a leitura leva minutos).
  if ((leDocs || incompletaAntes) && (await avisarSeDocumentosCompletos(lead))) {
    return { preAnalise: lead.id };
  }
}

/**
 * Registra na timeline do lead que o Meta reportou FALHA DE ENTREGA de uma
 * mensagem (webhook de status `failed`). Antes, "enviado mas não entregue" era
 * invisível — o app só sabia do 200 do envio, nunca do resultado da entrega.
 * Correlaciona pelo telefone do destinatário (recipient_id do Meta).
 */
export async function registrarFalhaEntrega(
  phone: string,
  info: { codigo?: number; titulo?: string; detalhe?: string },
): Promise<void> {
  const motivo =
    [info.codigo, info.titulo].filter(Boolean).join(" — ") || "motivo não informado";
  const lead = await acharLead(phone);
  console.warn(
    `[whatsapp] entrega FALHOU p/ ${phone}: ${motivo}` +
      (lead ? ` (lead ${lead.id})` : " (lead não encontrado)"),
  );
  if (!lead) return;
  await db.insert(interacoes).values({
    leadId: lead.id,
    autorId: null,
    tipo: "evento_sistema",
    conteudo: `⚠️ WhatsApp não entregue pelo Meta: ${motivo}${info.detalhe ? ` — ${info.detalhe}` : ""}`,
    metadata: { canal: "whatsapp_ia", status: "failed", codigo: info.codigo ?? null } as never,
  });
}

/**
 * Atualiza o status de ENTREGA (delivered/read/failed) de uma mensagem enviada,
 * casando pelo `wamid` que o Meta devolveu no envio. Retorna true se casou
 * alguma interação. É a base da visibilidade "enviado × entregue × lido × falhou".
 */
export async function registrarEntregaStatus(
  wamid: string,
  status: "delivered" | "read" | "failed",
  erro?: string,
): Promise<boolean> {
  const patch: Record<string, unknown> = { entrega: status };
  if (erro) patch.entrega_erro = erro;
  const rows = await db
    .update(interacoes)
    .set({
      metadata: sql`coalesce(${interacoes.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`,
    })
    .where(sql`${interacoes.metadata} ->> 'wamid' = ${wamid}`)
    .returning({ id: interacoes.id });
  return rows.length > 0;
}
