import crypto from "node:crypto";

import { and, desc, eq, gt, gte, inArray, isNull, or, sql } from "drizzle-orm";

import { interacoes, leadBancos, leads, reunioes } from "../../../db/schema";
import { db } from "@/lib/db";
import {
  conversarComHeloisa,
  type EstadoCivilInformado,
  type FasePosQualificacao,
  type HeloisaTurn,
  type Mensagem,
  type OpcoesTurno,
} from "@/lib/whatsapp/heloisa";
import { aceitaContatoAutomatizado, ehCgi } from "@/lib/produtos";
import { isSystemTerminal, SYSTEM_STATUS_LABEL } from "@/lib/status/canonical";
import { generatePortalToken, portalUrl, tokenAindaVale, tokenDoLink } from "@/lib/portal/token";
import {
  aoMudarStatusCadencia,
  encerrarCadencia,
  reagendarPorInteracao,
} from "@/lib/cadencia/engine";
import { desfechoReuniaoMoveLead, etapaSemReuniao } from "@/lib/cadencia/tipos";
import { onLeadStageChange } from "@/lib/google-ads/dispatcher";
import { notifyPartnerPortal } from "@/lib/notifications/portal-webhook";
import { ehMotivoAdministrativo } from "@/lib/portal-parceiro/status";
import { ultimaConsultaScore } from "@/lib/score/directd";
import { registrarSupressaoPorScore, scoreBloqueiaReuniao } from "@/lib/score/gate";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { validarLead } from "@/lib/leads/validacao";
import { revisaoPorCorrecao } from "@/lib/leads/valores-suspeitos";
import { capiEvento } from "@/lib/capi/dispatch";
import { liberarLeadSegurado } from "@/lib/capi/liberar";
import { leadSegurado } from "@/lib/capi/regras";
import {
  sendReuniaoConfirmadaEmail,
  sendReuniaoConsultorEmail,
} from "@/lib/notifications/email";
import {
  horarioEstaLivre,
  horariosDisponiveis,
  type Slot,
} from "@/lib/calendar/disponibilidade";
import { contatoDitoPeloCliente } from "@/lib/documentos/contato";
import { registrarContatoConjuge } from "@/lib/documentos/contato-conjuge";
import { DONO_CONJUGE, normOcupacao } from "@/lib/documentos/lista";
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
  perguntaAntesDaSimulacao,
  podeSeguirNoPiloto,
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
  msgMudarReuniaoComConsultor,
  msgOfertaHorarios,
  msgRecusaImovel,
  msgReoferta,
  proximaPerguntaRoteiro,
  reprovacaoDispensaDocumentos,
  respostaAntesDoFecho,
  respostaEPasso,
  sdrAtivo,
} from "@/lib/sdr/fluxo";
import {
  afirmaAgendamento,
  respostaAlemDoHorario,
  ehCortesia,
  ehOptOut,
  ehPedidoDeParada,
  prefereTelefone,
  querConferirContato,
  querMexerNaReuniao,
  querMexerNaReuniaoNoRoteiro,
  recusaLigacao,
} from "@/lib/whatsapp/guardas";
import {
  alertarEquipe,
  avisarSeDocumentosCompletos,
  registrarEvento,
  registrarNaoDeclaraIr,
} from "@/lib/whatsapp/alertas";
import { audioParaIA, decidirAudio, partesComAudio, rodadasDoCliente, semAnuncioDoAudio } from "@/lib/whatsapp/audios/regras";
import {
  enviarAudioDaHeloisa,
  jaMandouAudio,
  subirAudio,
  textosDoCliente,
  vozLigada,
} from "@/lib/whatsapp/audios/servidor";
import {
  contaOMinimo,
  CREDITO_MINIMO_REAIS,
  decidirMinimo,
  msgAbaixoDoMinimo,
  MOTIVO_ABAIXO_DO_MINIMO,
  type PassoDoMinimo,
  textoDoMinimo,
} from "@/lib/whatsapp/credito-minimo";
import { bloquearContato, contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { heloisaCedeVez } from "@/lib/whatsapp/chaves";
import {
  contatoCombinado,
  prometerContato,
  type ContatoPrometido,
} from "@/lib/whatsapp/contato-prometido";
import { condicaoHumanoNoLead, consultorFezContato } from "@/lib/whatsapp/handoff";
import { clienteEsperaResposta } from "@/lib/leads/espera-resposta";
import { quemFala } from "@/lib/leads/numero-consultor";
import { msgRecusa } from "@/lib/leads/recusa";
import type { MotivoPromessa } from "@/lib/promessas/regras";
import { comArtigo } from "@/lib/promessas/texto";
import { textoTaxaAPartirDe } from "@/lib/simulador/faixa-config";
import { oQueAParcelaInclui } from "@/lib/simulador/faixa-texto";
import { elegivelSimulacaoIndicativa } from "@/lib/simulador/indicativa";
import { elegivelAgendaPublica } from "@/lib/agenda/prequal";
import { avisarEscolhaIa } from "@/lib/piloto/avisos";
import { devolverConferencia } from "@/lib/piloto/conferencia";
import {
  entrarNoPiloto,
  estadoDoPiloto,
  leadDaEscolha,
  noPiloto,
  ofereceAtendimentoIa,
  pilotoLigado,
  sairDoPiloto,
} from "@/lib/piloto/ia";
import { type EnvioNaExplicacao, msgExplicacao, msgPessoaComHorarios } from "@/lib/piloto/mensagens";
import { DIAS_LINK_PILOTO, escolheuHeloisa, tocouFalarComPessoa } from "@/lib/piloto/regras";
import { pontosJaDitos, pontosPorDizer } from "@/lib/whatsapp/base-credios";
import { momentoDoAtendimento, type Momento } from "@/lib/whatsapp/momento";
import { tabelaDeParcelas } from "@/lib/whatsapp/assistente/contexto";
import { diaEmBrasilia } from "@/lib/whatsapp/inbox/regras";
import { enviarTextoWhatsApp } from "@/lib/whatsapp/meta";
import { blocoMidiaParaIA, midiaGuardavel, salvarMidiaNoLead } from "@/lib/whatsapp/midia";
import {
  avaliacaoDaSimulacao,
  configDaConversa,
  estadoNoRoteiro,
  estadoSimulacao,
  heloisaJaFalou,
  talvezEnviarSimulacao,
  temSimulacaoParaMandar,
  textosEnviados,
} from "@/lib/whatsapp/simulacao";
import {
  msgLinkDocumentos,
  separarPedidoDeDocumentos,
  separarPergunta,
  msgListaWhatsApp,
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

/**
 * Com o consultor já atendendo e a chave HELOISA_CEDE_VEZ desligada: no máximo
 * uma resposta da Heloísa nesse intervalo.
 */
const PAUSA_COM_HUMANO_MS = 3 * 60 * 60 * 1000;

/** Contato atrasado: o pedido de desculpas não se repete nesse intervalo. */
const DESCULPA_INTERVALO_MS = 3 * 60 * 60 * 1000;

/** Mensagens do cliente mais antigas que isto não entram num lote novo. */
const LOTE_JANELA_MS = 6 * 60 * 60 * 1000;

/**
 * Acha o lead pelo telefone (últimos 8 dígitos). Com vários leads no mesmo
 * número, prefere os ATIVOS (não-terminais) e, dentro deles, o que a Heloísa JÁ
 * está conversando (qualif setado) — assim um lead duplicado novo (mesmo número,
 * ex.: re-simulação) não "sequestra" a thread de quem já está em atendimento.
 */
async function acharLead(phone: string, texto = "") {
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
  // Simulou de novo e escolheu a Heloísa: a conversa é da simulação em que ele
  // fez a escolha, não de um pedido antigo com outros valores.
  if (pool.length > 1 && pilotoLigado(phone)) {
    if (escolheuHeloisa(texto) && ofereceAtendimentoIa(pool[0]!)) return pool[0]!;
    const escolhido = await leadDaEscolha(pool.map((l) => l.id));
    if (escolhido) return pool.find((l) => l.id === escolhido)!;
  }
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
export function msgNaoIdentificado(textoCliente = ""): string {
  // Veio conferir se um contato é nosso: convite para simular seria descabido.
  if (querConferirContato(textoCliente)) {
    return [
      "Oi! Sou a Heloísa, assistente virtual da Credios 👋 Obrigada por conferir com a gente antes.",
      "Mande por aqui o número que falou com você e, se puder, o print da conversa. Uma pessoa da equipe confere e responde em horário comercial.",
      "Até lá, não pague nada e não mande documento, senha nem código. Os nossos números oficiais estão em credios.com.br/e-a-credios",
    ].join("\n\n");
  }
  // Veio do botão da simulação, mas escreveu de outro número.
  if (escolheuHeloisa(textoCliente)) {
    return [
      "Oi! Sou a Heloísa, assistente virtual da Credios 👋 Que bom que você quer seguir comigo.",
      "Só não encontrei a sua simulação com este número. Se você preencheu com outro WhatsApp, me chame por ele que eu continuo de onde parou.",
      `Se ainda não simulou, é gratuito e leva poucos minutos:\n${SIMULADOR_URL}`,
      "Se preferir, escreva por aqui mesmo que uma pessoa da equipe lê e responde em horário comercial.",
    ].join("\n\n");
  }
  return [
    "Oi! Sou a Heloísa, assistente virtual da Credios 👋",
    "Não encontrei um cadastro com este número. Se quiser uma simulação de crédito com garantia de imóvel, é gratuita e leva poucos minutos:",
    SIMULADOR_URL,
    "Se você já é cliente ou o assunto é outro, pode escrever por aqui mesmo que a nossa equipe lê as mensagens.",
  ].join("\n\n");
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
  const lead = await acharLead(phone, e.texto);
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
    .select({
      id: interacoes.id,
      tipo: interacoes.tipo,
      conteudo: interacoes.conteudo,
      audio: sql<string | null>`${interacoes.metadata} ->> 'audio'`,
    })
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
      content: r.audio && r.tipo === "whatsapp_enviado" ? audioParaIA(r.conteudo!) : r.conteudo!,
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

/** Gera um token fresco e devolve a URL pública do portal de documentos do lead. */
async function gerarPortalUrl(leadId: string, dias?: number): Promise<string> {
  const { token } = await generatePortalToken(leadId, null, dias);
  return portalUrl(token);
}

/**
 * O último link que ele recebeu nesta conversa, se ainda vale. Mandar outro
 * endereço fazia o cliente perguntar qual dos dois usar (simulações de 29/12/2026).
 */
async function linkJaEnviado(leadId: string): Promise<string | null> {
  const [ultima] = await db
    .select({ conteudo: interacoes.conteudo })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_enviado"),
        sql`${interacoes.conteudo} like '%/portal/%'`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  const token = tokenDoLink(ultima?.conteudo);
  return token && (await tokenAindaVale(token, leadId)) ? portalUrl(token) : null;
}

/** Marca a qualificação como concluída (encerra a conversa do SDR). */
async function concluirQualif(leadId: string): Promise<void> {
  await db
    .update(leads)
    .set({ qualifWhatsappStatus: "concluida", qualifWhatsappEm: new Date() })
    .where(eq(leads.id, leadId));
}

const fmtBrl = (centavos: number | null | undefined) =>
  centavos == null
    ? "—"
    : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);

const DONO_IMOVEL: Record<string, string> = {
  proprio: "no nome do cliente",
  familiar: "no nome de outra pessoa",
  empresa_holding: "no nome de empresa",
};

/** O que o cliente disse na conversa, no código do cadastro (leads.imovel_titular). */
function imovelTitularDaConversa(titularidade: string | undefined): string | null {
  if (titularidade === DONO_CONJUGE) return "familiar";
  return Object.keys(DONO_IMOVEL).find((k) => DONO_IMOVEL[k] === titularidade) ?? null;
}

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
  // De quem é o imóvel muda a lista de documentos (o dono também se identifica).
  const dono = imovelTitularDaConversa(q.titularidade);
  if (dono && dono !== (lead.imovelTitular ?? "proprio")) {
    set.imovelTitular = dono;
    mudancas.push(`imóvel ${DONO_IMOVEL[lead.imovelTitular ?? "proprio"] ?? "—"} → ${DONO_IMOVEL[dono]}`);
  }
  // Tipo de imóvel dito na conversa: persiste (sem coluna nova) no detalhe do
  // imóvel, que o consultor também lê. A IA só devolve o campo no turno em que
  // descobre — sem isso o motor voltava ao cadastro no turno seguinte. O mesmo
  // vale para a dívida do lote com a loteadora.
  const marcas: string[] = [];
  if (q.classe_imovel && classeConfirmada(lead.tipoImovelDetalhes) !== q.classe_imovel) {
    marcas.push(marcaClasseImovel(q.classe_imovel));
  }
  // Cadastro dizia "Casa" e é um lote: sem isso, a lista não pede a quitação da loteadora.
  if (q.classe_imovel === "terreno_em_condominio" && !/terreno|lote/i.test(lead.tipoImovel ?? "")) {
    set.tipoImovel = "Terreno";
    mudancas.push(`tipo do imóvel ${lead.tipoImovel ?? "—"} → Terreno`);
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
  // O cliente corrigiu o valor que o formulário marcou: o alerta se resolve.
  Object.assign(set, revisaoPorCorrecao(lead, set, null));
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

// ── Passagem para o consultor ─────────────────────────────────────────────────

/** Mensagem que só passa o cliente para uma pessoa: na caixa de entrada ele continua esperando. */
const TAG_CONTATO = { contato_prometido: true, fallback: true };

/** Já pedimos desculpas pelo atraso há pouco? */
async function jaPediuDesculpas(leadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_enviado"),
        sql`${interacoes.metadata} ->> 'contato_atrasado' = 'true'`,
        gte(interacoes.criadoEm, new Date(Date.now() - DESCULPA_INTERVALO_MS)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Frase e marca da mensagem para um contato prometido (sem repetir desculpas). */
async function dizerContato(c: ContatoPrometido): Promise<{ frase: string; tag: Record<string, unknown> }> {
  if (c.situacao !== "atrasada") return { frase: c.frase, tag: TAG_CONTATO };
  const frase = (await jaPediuDesculpas(c.lead.id))
    ? "Já reforcei por aqui que você está esperando. Obrigada pela paciência."
    : c.frase;
  return { frase, tag: { ...TAG_CONTATO, contato_atrasado: true } };
}

/**
 * O cliente pediu uma pessoa (ou disse quando quer ser chamado): garante um
 * consultor, encerra o questionário, avisa a equipe e diz quem fala e quando.
 */
async function passarParaConsultor(
  lead: Lead,
  mensagemCliente: string,
  nota: string,
  pedido: string | null,
  /** Atendimento por IA: o que ela respondeu ao resto da mensagem vem antes. */
  resposta = "",
): Promise<Saida> {
  const c = await prometerContato(lead, {
    motivo: "pediu_pessoa",
    assunto: nota || null,
    pedido,
    atribuirPor: "o cliente pediu para falar com uma pessoa",
  });
  if (lead.qualifWhatsappStatus !== "concluida") await concluirQualif(lead.id);
  const atrasada = c.situacao === "atrasada";
  await alertarEquipe(c.lead, atrasada ? "cliente_cobrou" : "pediu_atendente", mensagemCliente, nota, c);
  const { frase, tag } = await dizerContato(c);
  const nome = primeiroNome(lead);
  // Já ouviu quem fala e quando: repetir a mesma frase no lugar da resposta foi o
  // que mais irritou ("vc de novo nao respondeu", simulação de 29/12/2026).
  if (resposta) {
    return { texto: c.situacao === "mantida" ? resposta : `${resposta}\n\n${frase}`, tag, simulacao: "nao" };
  }
  return { texto: atrasada ? frase : `Claro${nome ? `, ${nome}` : ""}! ${frase}`, tag, simulacao: "nao" };
}

/** O cliente quer uma pessoa: tocou no botão, pediu, ou disse a hora em que prefere ser chamado. */
function querPessoa(turn: HeloisaTurn, textoCliente: string): boolean {
  return (
    tocouFalarComPessoa(textoCliente) ||
    turn.sinais.includes("pediu_atendente") ||
    (!!turn.horarioContato && !turn.agendar && !turn.cancelar && !turn.encerrar)
  );
}

/**
 * Sinais de um turno → alertas (pedir uma pessoa é tratado à parte, muda o
 * fluxo). Com `prometer`, o que só o consultor resolve ganha hora: devolve a
 * frase que o sistema acrescenta à resposta da Heloísa (ou, na videochamada,
 * a resposta inteira).
 */
async function tratarSinais(
  lead: Lead,
  turn: HeloisaTurn,
  mensagemCliente: string,
  prometer: boolean,
  reuniao: ReuniaoConversa | null = null,
  piloto = false,
  /** Fala com o prompt do atendimento por IA: a resposta dela já diz o que precisa. */
  estilo = false,
): Promise<{ frase: string; tag: Record<string, unknown>; sozinha?: boolean } | null> {
  let dito: { frase: string; tag: Record<string, unknown>; sozinha?: boolean } | null = null;
  for (const s of turn.sinais) {
    if (s === "pediu_atendente") continue;
    if (s === "consultor_ausente") {
      const c = await prometerContato(lead, { motivo: "na_sala", assunto: "Está sozinho na videochamada" });
      lead = c.lead;
      await alertarEquipe(lead, s, mensagemCliente, turn.notaConsultor, c);
      dito = { frase: c.frase, tag: TAG_CONTATO, sozinha: true };
      continue;
    }
    // Já tem hora para falar com o consultor: outra hora confundia ("qual dos
    // dois vale?", conversa simulada de 27/12/2026).
    if (s === "precisa_consultor" && prometer && reuniao && !reuniao.comecou) {
      await alertarEquipe(lead, s, mensagemCliente, turn.notaConsultor, {
        ouviu: `Ele ouviu que o assunto ficou anotado para a reunião de ${reuniao.rotulo}.`,
      });
      if (estilo && turn.resposta) continue;
      dito = { frase: `Deixei isso anotado para a sua conversa de ${reuniao.rotulo}.`, tag: {} };
      continue;
    }
    // Quem escolheu a Heloísa não pediu ligação: anunciar "o Rodrigo fala com
    // você hoje, por outro número" assustou quem tem medo de golpe (ensaio de
    // 28/12/2026). A equipe é avisada, e ela mesma diz que ele pode pedir.
    if (s === "precisa_consultor" && prometer && piloto) {
      const consultor = await consultorParaLead(lead);
      await alertarEquipe(lead, s, mensagemCliente, turn.notaConsultor, {
        ouviu: `Nenhum contato foi prometido a ele. Se preferir responder você mesmo, fale com ele e registre: a Heloísa passa a vez.`,
        ...(consultor ? { consultor } : {}),
      });
      if (!turn.resposta && !dito && !recusaLigacao(mensagemCliente)) {
        const quem = consultor ? `${comArtigo(quemFala(consultor))}, da nossa equipe` : "o consultor";
        dito = { frase: `Esse ponto quem confirma é ${quem}. Se quiser falar direto com ele, é só me dizer.`, tag: {} };
      }
      continue;
    }
    if (s === "precisa_consultor" && prometer) {
      const c = await prometerContato(lead, {
        motivo: "assunto_consultor",
        assunto: turn.notaConsultor || null,
        pedido: turn.horarioContato || null,
      });
      lead = c.lead;
      await alertarEquipe(
        lead,
        c.situacao === "atrasada" ? "cliente_cobrou" : s,
        mensagemCliente,
        turn.notaConsultor,
        c,
      );
      if (dito?.sozinha) continue;
      if (c.situacao === "mantida" && estilo && turn.resposta) continue;
      if (c.situacao === "mantida") {
        // Ele já sabe quem fala e quando: não repetir hora e número.
        const quem = c.consultor ? comArtigo(quemFala(c.consultor)) : "o consultor";
        dito = { frase: `Deixei isso anotado para ${quem} falar com você no horário combinado.`, tag: { contato_prometido: true } };
      } else {
        const d = await dizerContato(c);
        dito = { frase: d.frase, tag: { ...d.tag, fallback: !turn.resposta } };
      }
      continue;
    }
    await alertarEquipe(
      lead,
      s,
      mensagemCliente,
      turn.notaConsultor,
      s === "precisa_consultor"
        ? { ouviu: "A conversa continua com a Heloísa. Se preferir responder você mesmo, fale com ele e registre: ela passa a vez." }
        : null,
    );
  }
  if (turn.sinais.includes("desistiu")) {
    await sairDoPiloto(lead, "desistiu");
    if (lead.qualifWhatsappStatus !== "concluida") await concluirQualif(lead.id);
  }
  return dito;
}

/** Junta a resposta da Heloísa com a frase do sistema. */
function comFrase(resposta: string, dito: { frase: string; sozinha?: boolean } | null): string {
  if (!dito) return resposta;
  return dito.sozinha || !resposta ? dito.frase : `${resposta}\n\n${dito.frase}`;
}

/** Fim da qualificação sem reunião: quem fala com o cliente, com hora, e o aviso ao consultor. */
async function entregarAoConsultor(
  lead: Lead,
  p: {
    motivo: MotivoPromessa;
    alerta: "analise_consultor" | "qualificacao_incompleta";
    nota: string;
    mensagemCliente: string;
    pedido?: string | null;
    atribuirPor: string;
  },
): Promise<ContatoPrometido> {
  // Daqui em diante quem conduz é uma pessoa: sem lembretes da Heloísa.
  await sairDoPiloto(lead, "analise_consultor");
  const c = await prometerContato(lead, {
    motivo: p.motivo,
    assunto: p.nota,
    pedido: p.pedido ?? null,
    atribuirPor: p.atribuirPor,
  });
  await alertarEquipe(c.lead, p.alerta, p.mensagemCliente, p.nota, c);
  return c;
}

// ── Desqualificação por imóvel fora da política ──────────────────────────────

/**
 * Rural, terreno fora de condomínio (owner, 26/11/2026) ou lote com dívida na
 * loteadora (24/12/2026): a Heloísa recusa e o lead vira desqualificado —
 * mesmos efeitos colaterais da mudança de status (SLA, cadência, Google Ads, portal de parceiros). A mensagem ao cliente é a
 * própria resposta da Heloísa (marcada como aviso, o que silencia o bot depois).
 */
function desqualificarPorImovel(lead: Lead, motivoInterno: string): Promise<void> {
  return desqualificar(lead, "Imóvel não atende critérios", motivoInterno);
}

async function desqualificar(
  lead: Lead,
  motivo: string,
  motivoInterno: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  const [updated] = await db
    .update(leads)
    .set({
      status: "desqualificado",
      motivoDesqualificacao: motivo,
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
      motivo,
      canal: "whatsapp_ia",
      automatico: true,
      ...metadata,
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
    .select({
      id: reunioes.id,
      inicio: reunioes.inicio,
      meetLink: reunioes.meetLink,
      status: reunioes.status,
    })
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
    // Já registrada como realizada: ninguém está esperando na sala.
    agoraEhAHora: r.status === "agendada" && diff > -20 * 60_000 && diff < 75 * 60_000,
    comecou: diff > 0,
    meetLink: r.meetLink,
  };
}

// ── Máquina de estados do SDR ────────────────────────────────────────────────

type Saida = {
  texto: string | null;
  /**
   * Outra mensagem, logo em seguida (horários da reunião, quem vai falar com
   * ele). Junto dos documentos, entrava entre "aqui está a lista" e a lista.
   */
  depois?: string;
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
  /** O áudio do Gabriel (já no Meta) sai entre o texto e a pergunta. Só no piloto. */
  audio?: string | null;
};

/** A partir da 3ª vez que ele fala: antes disso vêm a conferência dos valores e o PDF. */
const AUDIO_A_PARTIR_DE = 3;

/** O áudio "como a Credios funciona" cabe nesta rodada? Já sobe o arquivo ao Meta. */
async function audioDaRodada(p: {
  lead: Lead;
  phone: string;
  mensagens: Mensagem[];
  textoCliente: string;
  momento: Momento;
  passagem?: boolean;
  /** O que vai escrito agora: se já conta o mesmo, o áudio não sai. */
  comTexto?: string;
}): Promise<{ audio: NonNullable<OpcoesTurno["audio"]>; mediaDoAudio: string | null }> {
  const nao = { audio: "nao" as const, mediaDoAudio: null };
  if (!vozLigada(p.phone)) return nao;
  const [jaMandou, nossas, tudoDele] = await Promise.all([
    jaMandouAudio({ leadId: p.lead.id, telefone: p.phone }),
    textosEnviados(p.lead.id),
    textosDoCliente(p.lead.id),
  ]);
  const audio = decidirAudio({
    momento: p.momento,
    jaMandou,
    rodadas: rodadasDoCliente(p.mensagens.map((m) => m.role === "user")),
    aPartirDe: AUDIO_A_PARTIR_DE,
    doCliente: p.textoCliente,
    tudoDele,
    nossas: [...nossas, p.comTexto ?? ""],
    passagem: p.passagem,
    agora: new Date(),
  });
  if (audio === "nao") return nao;
  // Sobe antes de escrever: sem o arquivo, a resposta é toda em texto.
  const mediaDoAudio = await subirAudio("heloisa");
  return mediaDoAudio ? { audio, mediaDoAudio } : nao;
}

/** O áudio acompanha este texto? Só o que ela escreveu, nunca um texto do sistema. */
function audioDoTurno(turn: HeloisaTurn, extra: ContextoExtra, texto: string | null): string | null {
  const quer = extra.audio === "vai" || (extra.audio === "pode" && turn.audio);
  if (!quer || !extra.mediaDoAudio || turn.silenciar || turn.sinais.length || turn.pedirDocumentos) return null;
  return !texto || (turn.resposta && texto.includes(turn.resposta)) ? extra.mediaDoAudio : null;
}

/**
 * Chegou matrícula com página faltando e ainda não pedimos: pede (uma vez só).
 * Se a Heloísa já falou das páginas, não repete.
 */
async function pedirPaginasDaMatricula(lead: Lead, lidos: ArquivoLido[], saida: Saida): Promise<Saida> {
  if (!lidos.length || !saida.texto || saida.tag?.desqualificado_aviso) return saida;
  // No piloto a conferência vai inteira numa mensagem só (piloto/conferencia.ts).
  if (await noPiloto(lead)) return saida;
  const docs = await situacaoDocumentos(lead.id);
  const matricula = docs.itens.find((i) => i.key === "matricula");
  if (docs.paginasJaPedidas || !matricula?.pendencia?.startsWith("parece que falta")) return saida;
  await registrarEvento(lead.id, `Matrícula: ${matricula.pendencia}. A Heloísa pediu o restante ao cliente.`, {
    kind: "matricula_paginas_pedidas",
  });
  if (/p[áa]gina|continua[çc][ãa]o|verso/i.test(saida.texto)) return saida;
  return {
    ...saida,
    texto: `${saida.texto}\n\nSó um detalhe na matrícula: ${matricula.pendencia}. Se tiver o restante, pode mandar também.`,
  };
}

/** Contexto que vale pra qualquer fase: simulação e documentos. */
type ContextoExtra = Pick<
  OpcoesTurno,
  | "porDizer"
  | "momento"
  | "quemConfere"
  | "simulacao"
  | "avaliacaoSimulacao"
  | "documentos"
  | "conjugeCitado"
  | "taxa"
  | "parcelaInclui"
  | "contatoCombinado"
  | "piloto"
  | "parcelas"
  | "minimoEmAberto"
  | "audio"
> & {
  /** Está no piloto agora (`piloto` vale também para quem saiu dele no meio da conversa). */
  noFluxo?: boolean;
  /** O áudio desta rodada, já no Meta. */
  mediaDoAudio?: string | null;
};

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
  const quem = consultor ? comArtigo(quemFala(consultor)) : "o consultor";
  const fecho = `Obrigada${nome ? `, ${nome}` : ""}! Deixei tudo anotado para ${quem} chegar preparado na reunião de ${reuniao.rotulo} 🙂`;
  const perguntar = ofertaDocs && !reprovacaoDispensaDocumentos(aval.reprovados);
  return {
    texto: perguntar ? `${fecho}\n\n${perguntaAdiantarDocumentos(true)}` : fecho,
    tag: perguntar ? { oferta_documentos: true } : undefined,
  };
}

// ── Piloto de atendimento por IA (src/lib/piloto/) ───────────────────────────

/** O consultor do lead passa a ser este (registra só se mudou). */
async function garantirConsultor(
  lead: Lead,
  consultor: { id: string; nome: string },
  porque: string,
  campos: Partial<typeof leads.$inferInsert> = {},
): Promise<void> {
  const mudou = lead.consultorId !== consultor.id;
  if (mudou || Object.keys(campos).length) {
    await db
      .update(leads)
      .set({
        ...campos,
        ...(mudou ? { consultorId: consultor.id, atribuidoEm: new Date() } : {}),
      })
      .where(eq(leads.id, lead.id));
  }
  if (!mudou) return;
  await db.insert(interacoes).values({
    leadId: lead.id,
    autorId: null,
    tipo: "mudanca_atribuicao",
    conteudo: `Atribuído a ${consultor.nome} pela Heloísa (${porque}).`,
    metadata: { canal: "whatsapp_ia", consultorId: consultor.id, automatico: true } as never,
  });
}

/** Escreve a passagem para os documentos com a conversa na mão (heloisa.ts, `seguir`). */
type EscreverPassagem = (seguir: NonNullable<OpcoesTurno["seguir"]>) => Promise<{ turn: HeloisaTurn; audio: string | null }>;

const escritorDaPassagem =
  (lead: Lead, phone: string, textoCliente: string, mensagens: Mensagem[], extra: ContextoExtra): EscreverPassagem =>
  async (seguir) => {
    // É aqui que ele quer saber como funciona: o áudio do Gabriel conta, e o
    // texto não precisa (owner, 29/12/2026).
    const som =
      seguir.envio === "comecar" || seguir.envio === "junto" || seguir.envio === "pedido"
        ? await audioDaRodada({ lead, phone, mensagens, textoCliente, momento: "conhecendo", passagem: true })
        : { audio: "nao" as const, mediaDoAudio: null };
    const usar = { ...extra, ...som };
    const turn = await conversarComHeloisa(lead, mensagens, { ...usar, faltando: undefined, seguir });
    // Quem está de saída não recebe áudio: a palavra final é de quem leu a conversa.
    const audio = turn.audio ? audioDoTurno({ ...turn, sinais: [], pedirDocumentos: null }, usar, turn.resposta) : null;
    return { turn, audio };
  };

/**
 * Qualificado e escolheu a Heloísa: em vez dos horários de reunião, ela conta o
 * que vem agora e oferece o link dos documentos. As dúvidas seguem na conversa
 * pós-qualificação.
 */
async function seguirComHeloisa(
  lead: Lead,
  docsCompletos: boolean,
  p: { escrever: EscreverPassagem; resposta?: string; aConferir?: string[]; pedirDocumentos?: boolean },
): Promise<Saida> {
  const consultor = await consultorParaLead(lead);
  if (consultor) await garantirConsultor(lead, consultor, "lead qualificado");
  await concluirQualif(lead.id);
  const pontos = p.aConferir?.length ? ` Para conferir nos documentos: ${p.aConferir.join("; ")}.` : "";
  await registrarEvento(
    lead.id,
    `Qualificado. No atendimento por IA, a conversa segue para os documentos, sem oferta de reunião.${pontos}`,
    { kind: "piloto_explicacao", ...(p.aConferir?.length ? { aConferir: p.aConferir } : {}) },
  );
  const envio: EnvioNaExplicacao = docsCompletos
    ? "completo"
    : p.pedirDocumentos
      ? "junto"
      : (await jaMandouArquivo(lead.id))
        ? "andamento"
        : (await jaMandouLink(lead.id))
          ? "pedido"
          : "comecar";
  const escrita = await p.escrever({ envio, ...(p.resposta ? { jaRespondeu: p.resposta } : {}) }).catch((e) => {
    console.error("[piloto] passagem para os documentos falhou — vai o texto pronto:", e);
    return null;
  });
  if (escrita?.turn.resposta || escrita?.audio) {
    return {
      // Vazio com o link junto: quem monta a mensagem ainda põe o link.
      texto: escrita.turn.resposta || (envio === "junto" ? "" : null),
      audio: escrita.audio,
      tag: { piloto_explicacao: true, ...(escrita.turn.ofereceuDocumentos ? { oferta_documentos: true } : {}) },
    };
  }
  return {
    texto: msgExplicacao({
      envio,
      quem: consultor ? comArtigo(quemFala(consultor)) : null,
      resposta: p.resposta,
      jaOuviu: pontosJaDitos([...(await textosEnviados(lead.id)), p.resposta ?? ""]),
    }),
    audio: null,
    tag: { piloto_explicacao: true, ...(envio === "comecar" ? { oferta_documentos: true } : {}) },
  };
}

/**
 * Escolheu a Heloísa e agora quer uma pessoa: sai do piloto e recebe os
 * horários do consultor. Null = sem horário para oferecer (ou ele já disse
 * quando quer ser chamado) → quem chamou promete o contato, como sempre.
 */
async function pessoaNoPiloto(lead: Lead, turn: HeloisaTurn, mensagemCliente: string): Promise<Saida | null> {
  await sairDoPiloto(lead, "pediu_pessoa");
  if (turn.horarioContato || !elegivelAgendaPublica(lead) || (await scoreBloqueiaReuniao(lead.id))) return null;
  if (avaliarQualificacao(montarFatos(lead, turn.qualificacao)).reprovados.length) return null;
  const consultor = await consultorParaLead(lead);
  if (!consultor) return null;
  const slots = await horariosDisponiveis(consultor.email).catch((e) => {
    console.error("[piloto] agenda indisponível:", e);
    return [];
  });
  if (!slots.length) return null;
  await garantirConsultor(lead, consultor, "o cliente pediu para falar com uma pessoa", {
    qualifWhatsappStatus: "agendando",
  });
  await alertarEquipe(
    { ...lead, consultorId: consultor.id },
    "pediu_atendente",
    mensagemCliente,
    turn.notaConsultor,
    { ouviu: "A Heloísa ofereceu os seus horários de reunião. Se ele preferir mensagem, você recebe outro aviso.", consultor },
  );
  return {
    texto: msgPessoaComHorarios({
      nome: primeiroNome(lead),
      quem: comArtigo(quemFala(consultor)),
      horarios: slots.map((s) => s.label),
      hoje: slots.some((s) => diaEmBrasilia(new Date(s.inicioISO)) === diaEmBrasilia(new Date())),
      resposta: turn.resposta,
    }),
    tag: { ofereceu_telefone: true },
    simulacao: "nao",
  };
}

/** Quer uma pessoa. Se pediu os documentos na mesma mensagem, eles vão junto. */
async function atenderPedidoDePessoa(
  lead: Lead,
  turn: HeloisaTurn,
  mensagemCliente: string,
  piloto: boolean,
  estilo: boolean,
): Promise<Saida> {
  const saida =
    (piloto ? await pessoaNoPiloto(lead, turn, mensagemCliente) : null) ??
    (await passarParaConsultor(
      lead,
      mensagemCliente,
      turn.notaConsultor,
      turn.horarioContato || null,
      estilo ? turn.resposta : "",
    ));
  if (!turn.pedirDocumentos || !saida.texto) return saida;
  return {
    ...saida,
    texto: await anexarPedidoDocumentos(lead, turn, saida.texto),
    tag: { ...(saida.tag ?? {}), oferta_documentos: true },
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
  textoCliente: string,
  reuniaoMarcada: ReuniaoConversa | null = null,
  piloto = false,
  mandouArquivo = false,
  /** Só no atendimento por IA (e em quem começou por ele). */
  escrever: EscreverPassagem | null = null,
): Promise<Saida> {
  const nome = primeiroNome(lead);
  // Passo 5 do atendimento: no fim da qualificação, pergunta se o cliente quer
  // adiantar a documentação essencial (em vez de soltar o link do portal).
  // Se ele já pediu nesta mensagem, o link vai junto: não perguntar.
  // Quem já recebeu o link também não: "já me mandou duas vezes" (29/12/2026).
  const ofertaDocs = !docsCompletos && !turn.pedirDocumentos && !(await jaMandouLink(lead.id));
  const tagDocs = ofertaDocs ? { oferta_documentos: true } : undefined;
  const respostaDela = escrever
    ? separarPergunta(turn.resposta).corpo
    : respostaAntesDoFecho(turn.resposta, { mensagemCliente: textoCliente, mandouArquivo });
  const pediuDocs = !!turn.pedirDocumentos;
  const fechoManual = (ofertar: boolean, contato: string): Pick<Saida, "texto" | "depois"> => {
    if (escrever) {
      const passo = [contato, ofertar ? perguntaAdiantarDocumentos(false) : ""].filter(Boolean).join("\n\n");
      return respostaEPasso(respostaDela, passo, pediuDocs);
    }
    return pediuDocs
      ? respostaEPasso(respostaDela, msgManual(nome, false, contato), true)
      : { texto: msgManual(nome, ofertar, contato, respostaDela) };
  };
  const fase = lead.qualifWhatsappStatus;

  // Já existe reunião (inclusive marcada pelo site no meio desta rodada): nunca
  // ofertar horários nem criar uma segunda.
  const reuniaoExistente = reuniaoMarcada ?? (await reuniaoDaConversa(lead.id));
  if (reuniaoExistente) return fluxoAntesDaReuniao(lead, turn, ofertaDocs, reuniaoExistente);

  // ── Fase de agendamento: o cliente escolheu um horário? ──
  // (escolheu a Heloísa depois de ver os horários → segue o caminho do piloto)
  if (fase === "agendando" && !piloto) {
    const consultor = lead.consultorId ? await consultorDaAgenda(lead.consultorId) : null;
    if (consultor && turn.agendar?.inicio) {
      // O que mais ele perguntou, antes da confirmação.
      const antes = respostaAlemDoHorario(turn.resposta);
      const confirmar = (m: string) => [antes, m].filter(Boolean).join("\n\n");
      const chk = await horarioEstaLivre(consultor.email, turn.agendar.inicio);
      if (chk.ok) {
        try {
          // Só quem recebeu a oferta "por vídeo ou telefone" (saiu do piloto).
          const porTelefone = prefereTelefone(textoCliente) && (await jaEnviouComTag(lead.id, "ofereceu_telefone"));
          const ag = await agendarReuniao({
            leadId: lead.id,
            leadNome: lead.nome ?? "",
            consultorId: consultor.id,
            consultorEmail: consultor.email,
            clienteEmail: lead.email,
            inicioISO: turn.agendar.inicio,
            fimISO: chk.fimISO,
            porTelefone,
          });
          await marcarReuniaoAgendada(lead, consultor.id);
          const docsUrl = await gerarPortalUrl(lead.id);
          if (lead.email) {
            await sendReuniaoConfirmadaEmail({
              to: lead.email,
              primeiroNome: nome,
              consultorNome: consultor.nome,
              quando: porTelefone ? `${ag.rotulo}, por telefone` : ag.rotulo,
              meetLink: porTelefone ? null : ag.meetLink,
              docsUrl,
            }).catch((e) => console.error("[sdr] email de confirmação falhou:", e));
          }
          // Email interno pro CONSULTOR — o Google não avisa o organizador do
          // próprio evento (só convidados), então sem isso ele não fica sabendo.
          await sendReuniaoConsultorEmail({
            to: consultor.email,
            consultorNome: consultor.nome,
            lead,
            quando: porTelefone ? `${ag.rotulo}, por TELEFONE (ele pediu ligação, não vídeo)` : ag.rotulo,
            meetLink: ag.meetLink,
            tipo: "agendada",
          }).catch((e) => console.error("[sdr] email pro consultor falhou:", e));
          if (porTelefone) return { texto: confirmar(msgConfirmacao(ag.rotulo, null, false, quemFala(consultor))) };
          return { texto: confirmar(msgConfirmacao(ag.rotulo, ag.meetLink, ofertaDocs)), tag: tagDocs };
        } catch (e) {
          console.error("[sdr] agendarReuniao falhou — reoferta:", e);
        }
      }
      // horário indisponível (ou erro ao criar) → reoferta horários
      return { texto: confirmar(msgReoferta(await horariosDisponiveis(consultor.email))) };
    }
    // Cliente RECUSOU a reunião (ex.: "prefiro por mensagem") e a IA encerrou →
    // fluxo manual, com hora para o consultor falar com ele.
    if (turn.encerrar) {
      await concluirQualif(lead.id);
      const c = await entregarAoConsultor(lead, {
        motivo: "recusou_reuniao",
        alerta: "analise_consultor",
        nota: turn.notaConsultor || "O cliente prefere não fazer reunião por vídeo.",
        mensagemCliente: textoCliente,
        pedido: turn.horarioContato || null,
        atribuirPor: "o cliente prefere falar sem reunião por vídeo",
      });
      const passo = [c.frase, ofertaDocs ? perguntaAdiantarDocumentos(false) : ""].filter(Boolean).join("\n\n");
      return {
        ...respostaEPasso(turn.resposta || "Sem problema!", passo, pediuDocs),
        tag: { ...tagDocs, contato_prometido: true },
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
  // No atendimento por IA, o que só a matrícula responde não para o cliente.
  const segueParaDocumentos = piloto && aval.aConferir.length > 0;

  // ── Imóvel fora da política → recusa + desqualifica ──
  if (aval.recusaDefinitiva) {
    await desqualificarPorImovel(lead, aval.reprovados.join("; "));
    return {
      texto: msgRecusaImovel(nome, aval.recusaDefinitiva),
      tag: { desqualificado_aviso: true },
    };
  }

  // ── Ainda faltam dados ──
  if (aval.faltando.length > 0 && !segueParaDocumentos) {
    // (link do portal, se pedido, é anexado uma vez só em decidirResposta)
    if (!turn.encerrar) return { texto: turn.resposta };
    // A IA considerou a conversa encerrada mas o motor não tem tudo → não
    // deixa a conversa pendurada: vai pra fila manual, com o motivo registrado.
    await concluirQualif(lead.id);
    const c = await entregarAoConsultor(lead, {
      motivo: "falta_dado",
      alerta: "qualificacao_incompleta",
      nota: `Faltou confirmar: ${aval.faltando.join("; ")}.`,
      mensagemCliente: textoCliente,
      pedido: turn.horarioContato || null,
      atribuirPor: "qualificação terminou com dado faltando",
    });
    return { ...fechoManual(ofertaDocs, c.frase), tag: { ...tagDocs, contato_prometido: true } };
  }

  // ── Qualificado → roteia por valor e oferta horários ──
  if (aval.qualificado || segueParaDocumentos) {
    // Valores confirmados na conversa + critérios aprovados → tenta marcar o
    // lead como validado (só marca com score ≥ 650). Não bloqueia a resposta.
    if (aval.qualificado) {
      await validarLead(lead, null).catch((e) => console.error("[sdr] validação falhou:", e));
    }
    // GATE DE SCORE: score consultado < corte → NÃO oferece reunião. A
    // qualificação conclui normalmente e o caso vai pra análise manual do
    // consultor (regra do owner; sem score = fail-open, oferta normal).
    if (await scoreBloqueiaReuniao(lead.id)) {
      const ultima = await ultimaConsultaScore(lead.id);
      if (ultima?.score != null) {
        await registrarSupressaoPorScore(lead.id, ultima.score, "heloisa").catch(() => {});
      }
      await concluirQualif(lead.id);
      const c = await entregarAoConsultor(lead, {
        motivo: "analise_consultor",
        alerta: "analise_consultor",
        nota: "Qualificado, sem oferta automática de reunião: a análise é sua.",
        mensagemCliente: textoCliente,
        pedido: turn.horarioContato || null,
        atribuirPor: "qualificado — análise manual",
      });
      return { ...fechoManual(ofertaDocs, c.frase), tag: { ...tagDocs, contato_prometido: true } };
    }

    if (piloto && escrever) {
      return seguirComHeloisa(lead, docsCompletos, {
        escrever,
        resposta: turn.resposta,
        aConferir: aval.aConferir,
        pedirDocumentos: !!turn.pedirDocumentos,
      });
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
        return respostaEPasso(respostaDela, msgOfertaHorarios(nome, slots), pediuDocs);
      }
    }
    console.warn("[sdr] qualificado mas sem consultor/horário disponível → manual");
  }

  // ── Reprovado (ou qualificado sem agenda) → fila MANUAL ──
  await concluirQualif(lead.id);
  const perguntar = ofertaDocs && !reprovacaoDispensaDocumentos(aval.reprovados);
  const c = await entregarAoConsultor(lead, {
    motivo: "analise_consultor",
    alerta: "analise_consultor",
    nota: aval.reprovados.length
      ? `Pontos de atenção: ${aval.reprovados.join("; ")}.`
      : "Qualificado, mas sem horário livre na agenda para oferecer.",
    mensagemCliente: textoCliente,
    pedido: turn.horarioContato || null,
    atribuirPor: "qualificação concluída",
  });
  return {
    ...fechoManual(perguntar, c.frase),
    tag: { ...(perguntar ? { oferta_documentos: true } : {}), contato_prometido: true },
  };
}

/**
 * Fluxo de REMARCAÇÃO/cancelamento (atrás do flag SDR). Roda quando o lead já tem
 * reunião futura e quer mexer nela. Injeta a agenda do consultor + a reunião atual
 * no contexto da Heloísa; conforme o turno:
 *  - cancelar → remove do Google + o lead volta a esperar resposta (etapaSemReuniao);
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

  const slots = await horariosDisponiveis(reuniao.consultorEmail, { propria: reuniao });
  const turn = await conversarComHeloisa(lead, mensagens, {
    slots,
    remarcacao: { reuniaoAtual: reuniao.rotulo },
    ...extra,
  });
  await checar();

  if (querPessoa(turn, textoCliente)) {
    return passarParaConsultor(lead, textoCliente, turn.notaConsultor, turn.horarioContato || null);
  }
  const dito = await tratarSinais(lead, turn, textoCliente, true, null, !!extra.piloto);
  if (dito?.sozinha) return { texto: dito.frase, tag: dito.tag };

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
    // Só REGRIDE se o lead ainda está em estágio pré-reunião — lead que já
    // avançou mantém o status.
    const deveVoltar = desfechoReuniaoMoveLead(lead.status);
    const etapa = etapaSemReuniao(lead.status);
    await db
      .update(leads)
      .set({
        ...(deveVoltar ? { status: etapa } : {}),
        qualifWhatsappStatus: "concluida",
        qualifWhatsappEm: new Date(),
      })
      .where(eq(leads.id, lead.id));
    if (deveVoltar) await aoMudarStatusCadencia(lead.id, etapa);
    if (deveVoltar && etapa !== lead.status) {
      await db.insert(interacoes).values({
        leadId: lead.id,
        autorId: null,
        tipo: "mudanca_status",
        conteudo: `Status alterado de ${lead.status} para ${etapa} (reunião cancelada pelo cliente)`,
        metadata: {
          de: lead.status,
          para: etapa,
          canal: "whatsapp_ia",
          automatico: true,
          reuniao_cancelada: true,
        } as never,
      });
      const [atualizado] = await db.select().from(leads).where(eq(leads.id, lead.id)).limit(1);
      if (atualizado) {
        await notifyPartnerPortal(atualizado, etapa).catch(() => {});
      }
    }
    return { texto: turn.resposta };
  }

  // Novo horário escolhido → PATCH no Google (mantém o Meet).
  if (turn.agendar?.inicio) {
    const antes = respostaAlemDoHorario(turn.resposta);
    const confirmar = (m: string) => [antes, m].filter(Boolean).join("\n\n");
    const chk = await horarioEstaLivre(reuniao.consultorEmail, turn.agendar.inicio, reuniao);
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
          texto: confirmar(
            `Pronto, remarcado! ✅ ${r.rotulo} (horário de Brasília). Atualizei o convite no seu calendário${r.meetLink ? ` — é o mesmo link do Meet: ${r.meetLink}` : ""}.`,
          ),
        };
      } catch (e) {
        console.error("[sdr] remarcar falhou — reoferta:", e);
      }
    }
    return { texto: confirmar(msgReoferta(await horariosDisponiveis(reuniao.consultorEmail, { propria: reuniao }))) };
  }

  // Manteve a reunião (ou só tirou dúvida) → volta pra fase de onde veio.
  if (turn.encerrar) {
    if (lead.qualifWhatsappStatus === "remarcando") await encerrarRemarcacao(lead.id);
    return { texto: turn.silenciar ? null : comFrase(turn.resposta, dito) || null, tag: dito?.tag };
  }
  // Mesma trava da fase de agendamento: "remarcado pra terça às 10h" sem payload.
  if (afirmaAgendamento(turn.resposta)) {
    console.warn("[sdr] remarcação afirmada SEM payload — pedindo confirmação");
    return { texto: msgConfirmarHorario(primeiroNome(lead), slots) };
  }
  return { texto: turn.silenciar ? null : comFrase(turn.resposta, dito) || null, tag: dito?.tag };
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
  const [consultor, reuniao, humanoAssumiu] = await Promise.all([
    lead.consultorId ? consultorDoLead(lead.consultorId) : Promise.resolve(null),
    reuniaoDaConversa(lead.id),
    // Só chega true aqui com a chave HELOISA_CEDE_VEZ desligada.
    consultorFezContato(lead.id),
  ]);
  const ultimoBot = humanoAssumiu ? await ultimaRespostaDaHeloisa(lead.id) : null;
  const fase: FasePosQualificacao = {
    consultorNome: consultor?.nome ?? null,
    reuniao: reuniao ? { rotulo: reuniao.rotulo, agoraEhAHora: reuniao.agoraEhAHora } : null,
    humanoAssumiu,
    statusLabel: SYSTEM_STATUS_LABEL[lead.status] ?? lead.status,
  };
  const lido = await conversarComHeloisa(lead, mensagens, { posQualificacao: fase, ...extra });
  await checar();
  const minimo = await conferirMinimo(lead, lido, mensagens, extra.minimoEmAberto ?? null);
  let turn = minimo.turn;
  // Valor novo dito depois da qualificação também atualiza o lead (e a
  // simulação, que sai de novo com o valor atualizado). Status não muda.
  await persistirQualificacao(lead, turn, false);
  await registrarExtrasDoTurno(lead, turn, textoCliente);
  if (leadSegurado(lead)) await liberarLeadSegurado(lead.id);

  if (querPessoa(turn, textoCliente)) {
    return atenderPedidoDePessoa(lead, turn, textoCliente, !!extra.noFluxo, !!extra.piloto);
  }
  if (minimo.passo === "encerrar") {
    // Reunião, contato combinado ou documento na mão: quem encerra é o consultor.
    const comConsultor =
      !!reuniao ||
      humanoAssumiu ||
      !!extra.contatoCombinado ||
      !!extra.documentos?.recebidos.length ||
      !desfechoReuniaoMoveLead(lead.status);
    if (!comConsultor) return encerrarPeloMinimo(lead, minimo.falouEm);
    turn = {
      ...turn,
      silenciar: false,
      sinais: [...turn.sinais.filter((s) => s !== "precisa_consultor"), "precisa_consultor"],
      notaConsultor: `Quer menos que o mínimo de R$ 100 mil${minimo.falouEm ? ` (falou em ${fmtBrl(minimo.falouEm * 100)})` : ""} e não aceitou o mínimo.`,
    };
  }
  const dito = await tratarSinais(lead, turn, textoCliente, true, reuniao, !!extra.noFluxo, !!extra.piloto);
  if (turn.sinais.includes("consultor_ausente") && reuniao) {
    // Marca na reunião também — quem lançar o desfecho depois vê que o cliente
    // estava lá (não é no-show do cliente).
    await registrarEvento(lead.id, "Reunião: o cliente compareceu e aguardou o consultor.", {
      kind: "reuniao_cliente_aguardou",
      reuniaoId: reuniao.id,
    });
  }

  if (dito?.sozinha) return { texto: dito.frase, tag: dito.tag };
  if (turn.silenciar) return { texto: null };
  // Consultor já atendendo: no máx. 1 resposta da Heloísa a cada 3h, salvo
  // quando há algo que o cliente precisa ouvir (sinal) — não falar por cima.
  const recente = !!ultimoBot && Date.now() - ultimoBot.getTime() < PAUSA_COM_HUMANO_MS;
  if (humanoAssumiu && recente && turn.sinais.length === 0 && !turn.pedirDocumentos) {
    await repassarAoConsultor(lead, textoCliente, !!reuniao?.agoraEhAHora);
    return { texto: null };
  }

  let texto = comFrase(turn.resposta, dito);
  // Sem nada a dizer (nem documentos para mandar): se não foi desistência, uma
  // pessoa responde.
  const audio = audioDoTurno(turn, extra, texto || null);
  if (!texto && !turn.pedirDocumentos && !audio) {
    if (turn.sinais.includes("desistiu")) return { texto: null };
    return semRespostaDaIA(lead, textoCliente);
  }
  if (turn.anexarLinkReuniao && reuniao?.meetLink) {
    texto = `${texto}\n\nLink da videochamada: ${reuniao.meetLink}`;
  }
  // A própria Heloísa ofereceu o link → registra, pra não oferecer de novo.
  const ofereceu = turn.ofereceuDocumentos || !!turn.pedirDocumentos;
  const momentoDaSimulacao =
    !reuniao?.agoraEhAHora &&
    turn.sinais.length === 0 &&
    desfechoReuniaoMoveLead(lead.status);
  return {
    texto: (await anexarPedidoDocumentos(lead, turn, texto)) || null,
    audio,
    simulacao: minimo.passo === "segue" ? "antes" : "nao",
    simulacaoSemConfirmacao: momentoDaSimulacao,
    simulacaoSoAtualizacao: !momentoDaSimulacao,
    tag: ofereceu || dito ? { ...(ofereceu ? { oferta_documentos: true } : {}), ...(dito?.tag ?? {}) } : undefined,
  };
}

/** Quando a Heloísa mandou a última mensagem automática a este cliente. */
async function ultimaRespostaDaHeloisa(leadId: string): Promise<Date | null> {
  const [r] = await db
    .select({ criadoEm: interacoes.criadoEm })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_enviado"),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  return r?.criadoEm ?? null;
}

/** A IA não respondeu (erro ou texto vazio): uma pessoa fala com ele, com hora. */
async function semRespostaDaIA(lead: Lead, textoCliente: string): Promise<Saida> {
  const c = await prometerContato(lead, {
    motivo: "falha_tecnica",
    assunto: "Escreveu e a Heloísa não conseguiu responder",
  });
  await alertarEquipe(
    c.lead,
    c.situacao === "atrasada" ? "cliente_cobrou" : "precisa_consultor",
    textoCliente,
    "A Heloísa não conseguiu responder automaticamente.",
    c,
  );
  const nome = primeiroNome(lead);
  const { frase, tag } = await dizerContato(c);
  return {
    texto: c.situacao === "atrasada" ? frase : `Oi${nome ? `, ${nome}` : ""}! Recebi a sua mensagem. ${frase}`,
    tag,
    simulacao: "nao",
  };
}

// ── "Pare" ───────────────────────────────────────────────────────────────────

/** O cliente pediu para não receber mais mensagens: grava, confirma uma vez e avisa a equipe. */
async function pararMensagens(lead: Lead, phone: string, textoCliente: string): Promise<Saida> {
  // Sem a tabela, quem segura o pedido é a marca `parada_confirmada` abaixo.
  await bloquearContato({ telefone: phone, leadId: lead.id, mensagem: textoCliente });
  if (lead.qualifWhatsappStatus !== "concluida") await concluirQualif(lead.id);
  await sairDoPiloto(lead, "pediu_parada");
  const reuniao = await reuniaoDaConversa(lead.id);
  await alertarEquipe(
    lead,
    "pediu_parada",
    textoCliente,
    reuniao ? `Há uma reunião marcada (${reuniao.rotulo}).` : "",
    { ouviu: "A Heloísa confirmou ao cliente que não escreve mais." },
  );
  const nome = primeiroNome(lead);
  return {
    texto: `Tudo bem${nome ? `, ${nome}` : ""}. Não vou mais te mandar mensagens por aqui. Se um dia quiser falar com a gente, é só escrever que uma pessoa da equipe responde. Um abraço!`,
    tag: { parada_confirmada: true },
    simulacao: "nao",
  };
}

/** Escreveu depois do "pare": quem responde é uma pessoa, o robô não volta sozinho. */
async function escreveuDepoisDoPare(lead: Lead, textoCliente: string): Promise<Saida> {
  if (ehCortesia(textoCliente)) return { texto: null };
  const c = await prometerContato(lead, {
    motivo: "voltou_a_escrever",
    assunto: "Pediu para não receber mensagens automáticas e agora escreveu de novo",
    silenciosa: true,
  });
  await alertarEquipe(
    c.lead,
    "escreveu_ao_consultor",
    textoCliente,
    "O cliente tinha pedido para não receber mensagens automáticas.",
    { ouviu: "", consultor: c.consultor },
  );
  return { texto: null };
}

// ── Consultor atendendo ──────────────────────────────────────────────────────

/**
 * O consultor já fez contato: a Heloísa não conduz mais nada (sem IA, sem
 * agenda, sem simulação). Avisa o cliente UMA vez, na próxima mensagem dele, com
 * o nome e o WhatsApp do consultor, e repassa por e-mail o que ele escrever.
 * Documentos que chegarem continuam sendo organizados (processarConversa).
 * Owner, 29/11/2026 e 25/12/2026.
 */
async function respostaComConsultor(lead: Lead, textoCliente: string): Promise<Saida> {
  if (lead.qualifWhatsappStatus !== "concluida") await concluirQualif(lead.id);
  // "Ok, obrigado" não pede resposta de ninguém: o aviso fica para quando ele
  // escrever de verdade.
  if (ehCortesia(textoCliente)) return { texto: null };
  const [consultor, reuniao, avisado, jaFalou] = await Promise.all([
    lead.consultorId ? consultorDoLead(lead.consultorId) : Promise.resolve(null),
    reuniaoDaConversa(lead.id),
    jaEnviouComTag(lead.id, "aviso_consultor_assumiu"),
    heloisaJaFalou(lead.id),
  ]);
  const quem = consultor ? quemFala(consultor) : null;
  const mudarReuniao =
    !!reuniao && !reuniao.comecou && !reuniao.agoraEhAHora && querMexerNaReuniao(textoCliente);
  await repassarAoConsultor(
    lead,
    textoCliente,
    !!reuniao?.agoraEhAHora,
    [
      avisado ? "" : "A Heloísa avisou o cliente de que o atendimento agora é com você.",
      mudarReuniao ? `Ele quer mudar a reunião de ${reuniao.rotulo}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
  );
  if (!avisado) {
    return {
      texto: msgConsultorAssumiu(primeiroNome(lead), quem, jaFalou),
      tag: { aviso_consultor_assumiu: true },
    };
  }
  // O lembrete da reunião convida a responder para mudar o horário: esse pedido
  // nunca fica sem resposta.
  if (mudarReuniao && !(await jaEnviouComTag(lead.id, "aviso_mudar_reuniao"))) {
    return { texto: msgMudarReuniaoComConsultor(quem), tag: { aviso_mudar_reuniao: true } };
  }
  return { texto: null };
}

/**
 * O cliente escreveu e quem responde é o consultor: e-mail com a mensagem e o
 * lembrete na mesa dele. O cliente não ouve hora nenhuma.
 */
async function repassarAoConsultor(lead: Lead, textoCliente: string, naReuniao: boolean, nota = ""): Promise<void> {
  await alertarEquipe(lead, naReuniao ? "escreveu_na_reuniao" : "escreveu_ao_consultor", textoCliente, nota);
  if (ehCortesia(textoCliente)) return;
  await prometerContato(lead, {
    motivo: "assunto_consultor",
    assunto: "Escreveu no número da Heloísa e espera a sua resposta",
    silenciosa: true,
  });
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

async function temBancoNaFicha(leadId: string): Promise<boolean> {
  const [banco] = await db.select({ id: leadBancos.id }).from(leadBancos).where(eq(leadBancos.leadId, leadId)).limit(1);
  return !!banco;
}

/** Em que pé está o atendimento: documentos entregues e instituições na ficha. */
async function momentoDoLead(
  lead: Lead,
  docs: { algumRecebido: boolean; completo: boolean },
): Promise<NonNullable<OpcoesTurno["momento"]>> {
  const [{ bancos } = { bancos: 0 }] = await db
    .select({ bancos: sql<number>`count(*)::int` })
    .from(leadBancos)
    .where(eq(leadBancos.leadId, lead.id));
  const qual = momentoDoAtendimento({
    status: lead.status,
    bancos,
    algumDocumento: docs.algumRecebido,
    documentosCompletos: docs.completo,
  });
  return { qual, bancos };
}

/** O link do cliente já saiu, no texto ou no botão de um lembrete? */
async function jaMandouLink(leadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_enviado"),
        sql`(${interacoes.conteudo} like '%/portal/%' or ${interacoes.metadata} ->> 'piloto_lembrete' is not null)`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

async function jaMandouArquivo(leadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(and(eq(interacoes.leadId, leadId), eq(interacoes.tipo, "documento_recebido")))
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

  if (await contatoBloqueado(phone)) return escreveuDepoisDoPare(lead, textoCliente);
  if (pendentes.some((p) => ehPedidoDeParada(p.conteudo))) {
    return pararMensagens(lead, phone, textoCliente);
  }

  if (!aceitaContatoAutomatizado(lead)) {
    // Outro produto (ex.: condomínio) ou cliente indicado por parceiro: sem
    // Heloísa. O cliente ouve UMA vez quem fala com ele e quando; depois disso,
    // silêncio, mas a equipe é sempre avisada.
    console.log("[whatsapp] outro produto ou cliente de parceiro → sem Heloísa");
    const avisado = await jaEnviouComTag(lead.id, "outro_produto_aviso");
    if (avisado && ehCortesia(textoCliente)) return { texto: null };
    const c = await prometerContato(lead, {
      motivo: "sem_heloisa",
      assunto: "Escreveu no número da Credios",
      silenciosa: avisado,
    });
    await alertarEquipe(
      c.lead,
      "sem_heloisa",
      textoCliente,
      "",
      avisado ? { ouviu: "O cliente ainda não teve resposta.", consultor: c.consultor } : c,
    );
    if (avisado) return { texto: null };
    return {
      texto: `Oi! Aqui é a Credios 👋 Recebemos a sua mensagem. ${c.frase}`,
      tag: { ...TAG_CONTATO, outro_produto_aviso: true },
    };
  }

  if (lead.status === "desqualificado") {
    // Cadastro encerrado como duplicado/teste: o crédito não foi recusado, então
    // nada de "não conseguimos seguir". Só chega aqui sem outro lead em andamento
    // no mesmo número (acharLead) ou se encerraram no meio da rodada.
    const administrativo = ehMotivoAdministrativo(lead.motivoDesqualificacao);
    const recusaDita = await jaEnviouComTag(lead.id, "desqualificado_aviso");
    // Fez reunião ou mandou documentos: a resposta é de uma pessoa, não daqui.
    const respostaEhDeUmaPessoa =
      administrativo || recusaDita || (await clienteEsperaResposta(lead.id));
    if (!respostaEhDeUmaPessoa) {
      return { texto: msgRecusa(primeiroNome(lead), lead), tag: { desqualificado_aviso: true } };
    }
    // Voltou a escrever (às vezes com fato novo, ex.: "tenho outro imóvel").
    if (ehCortesia(textoCliente)) return { texto: null };
    const c = await prometerContato(lead, {
      motivo: recusaDita || administrativo ? "voltou_a_escrever" : "resposta_pendente",
      assunto: administrativo
        ? `Escreveu num cadastro encerrado como "${lead.motivoDesqualificacao}"`
        : recusaDita
          ? "Voltou a escrever depois da recusa"
          : "Solicitação encerrada e ele ainda não recebeu a resposta",
    });
    await alertarEquipe(
      c.lead,
      c.situacao === "atrasada" ? "cliente_cobrou" : "desqualificado_voltou",
      textoCliente,
      administrativo ? `Cadastro encerrado como "${lead.motivoDesqualificacao}".` : "",
      c,
    );
    // Já sabe quem fala (e quando): não repete a cada mensagem.
    // Mas a primeira mensagem depois da promessa tem resposta: perguntar "quem é
    // o Rodrigo?" e ficar no vazio parecia descaso (conversa simulada, 27/12/2026).
    const jaOuviu = c.situacao === "mantida" || c.situacao === "sem_hora";
    if (jaOuviu && (await jaEnviouComTag(lead.id, "contato_prometido"))) {
      if (c.situacao !== "mantida" || (await jaEnviouComTag(lead.id, "contato_reforcado"))) return { texto: null };
      return { texto: c.frase, tag: { ...TAG_CONTATO, contato_reforcado: true } };
    }
    const { frase, tag } = await dizerContato(c);
    const nome = primeiroNome(lead);
    return {
      texto:
        c.situacao === "atrasada"
          ? frase
          : recusaDita && !administrativo && dividaLoteadoraConfirmada(lead.tipoImovelDetalhes) === "sim"
            ? `Entendo${nome ? `, ${nome}` : ""}. O motivo é mesmo a dívida com a loteadora: enquanto ela existir, o lote não pode entrar como garantia, nem se o crédito fosse para quitar essa dívida. ${frase}`
            : `Oi${nome ? `, ${nome}` : ""}! Recebi a sua mensagem. ${frase}`,
      tag: { ...tag, ...(administrativo ? { encerrado_administrativo_aviso: true } : {}) },
    };
  }

  // Consultor ativo → a Heloísa sai (vale pra qualquer perfil e fase).
  if (heloisaCedeVez(phone) && (await consultorFezContato(lead.id))) {
    return respostaComConsultor(lead, textoCliente);
  }

  // Piloto: o cliente escolheu ser atendido pela Heloísa. Quem já tem reunião
  // marcada continua com ela.
  if (sdrOn && pendentes.some((p) => escolheuHeloisa(p.conteudo)) && (await entrarNoPiloto(lead, "whatsapp"))) {
    await avisarEscolhaIa(lead, textoCliente);
  }
  const piloto = sdrOn && (await noPiloto(lead)) && !(await reuniaoDaConversa(lead.id));
  // Quem pediu uma pessoa ou marcou reunião no meio sai do piloto, mas a conversa
  // é a mesma: trocar de jeito de falar ali foi o pior trecho das simulações.
  const estilo = piloto || (sdrOn && (await falaComoPiloto(lead)));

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
  const simRoteiro = estadoNoRoteiro(lead, simEstado);
  const loteAConferir = simRoteiro === "prevista" && !!perguntaAntesDaSimulacao(lead);
  const docs = await situacaoDocumentos(lead.id);
  // Documento cita companheiro(a)/cônjuge e o cadastro não indica união →
  // a Heloísa pergunta (pode precisar assinar e mandar documentos).
  const conjugeCitado =
    docs.conjugeCitado &&
    !/casad|uni[aã]o/i.test(lead.estadoCivil ?? "") &&
    !(await estadoCivilJaInformado(lead.id))
      ? docs.conjugeCitado
      : null;
  const minimoAberto = await minimoEmAberto(lead.id);
  // Fora do atendimento por IA vai só a parcela de cada prazo; e nada enquanto
  // não se sabe se o lote serve ou se ele aceita o crédito mínimo.
  const contasDoLead = (c: Awaited<ReturnType<typeof configDaConversa>>) => {
    if (!elegivelSimulacaoIndicativa(lead)) return {};
    const t = tabelaDeParcelas((lead.valorCreditoCentavos ?? 0) / 100, (lead.valorImovelCentavos ?? 0) / 100, c);
    if (estilo) return { parcelas: t?.texto };
    return loteAConferir || minimoAberto ? {} : { parcelaPorPrazo: t?.curta };
  };
  const daSimulacao = await configDaConversa(lead.id)
    .then((c) => ({
      ...contasDoLead(c),
      taxa: textoTaxaAPartirDe(c),
      parcelaInclui: oQueAParcelaInclui({
        seguros: { mip: c.seguros.mipPctMes, dfi: c.seguros.dfiPctMes },
        despesasPct: c.despesasPct,
      }),
    }))
    .catch(() => ({}));
  const momento = estilo ? await momentoDoLead(lead, docs) : undefined;
  const extra: ContextoExtra = {
    piloto: estilo,
    noFluxo: piloto,
    ...(estilo
      ? {
          // Na qualificação ela ainda precisa perguntar do imóvel.
          ...(posQualificacao ? { momento } : {}),
          // Com o PDF da simulação a caminho, uma coisa de cada vez.
          ...(piloto && simEstado !== "prevista" && !minimoAberto
            ? await audioDaRodada({ lead, phone, mensagens, textoCliente, momento: momento?.qual ?? "conhecendo" })
            : {}),
          porDizer: pontosPorDizer(pontosJaDitos(await textosEnviados(lead.id))),
          quemConfere: await consultorParaLead(lead).then((c) => (c ? comArtigo(quemFala(c)) : null)),
        }
      : {}),
    conjugeCitado,
    minimoEmAberto: minimoAberto,
    ...daSimulacao,
    contatoCombinado: await contatoCombinado(lead.id),
    simulacao: loteAConferir ? "espera_lote" : simRoteiro,
    avaliacaoSimulacao: simEstado === "enviada" ? await avaliacaoDaSimulacao(lead.id) : null,
    documentos: {
      ofertada: await jaEnviouComTag(lead.id, "oferta_documentos"),
      linkEnviado: await jaMandouLink(lead.id),
      recebidos: docs.itens.filter((i) => i.ok && !i.dispensado && !i.dado).map((i) => i.rotulo),
      faltando: docs.faltando.filter((i) => !i.dado).map((i) => (i.pendencia ? `${i.rotulo} (${i.pendencia})` : i.rotulo)),
      // Já nos bancos, o cadastro foi feito: não se solicita mais.
      contatoFalta:
        docs.contatoFalta && !(await temBancoNaFicha(lead.id))
          ? `${docs.contatoFalta.rotulo}: ${docs.contatoFalta.pendencia ?? "falta"}. Ele escreve aqui mesmo. Ao solicitar, diga que é só para o cadastro: ${docs.contatoFalta.sossego}`
          : null,
      chegaramAgora: lidos.map((l) => `${l.destino}${l.legivel ? "" : " — ILEGÍVEL"}: ${l.resumo}`),
    },
  };
  // Fora do roteiro (pós-qualificação, remarcação) a simulação prevista sai
  // direto, antes da mensagem — a Heloísa não deve pedir confirmação de valores.
  const extraForaDoRoteiro: ContextoExtra = {
    ...extra,
    simulacao: simEstado !== "prevista" ? simEstado : minimoAberto ? "nao_prevista" : "enviando_agora",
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
    // Já estava qualificado quando escolheu a Heloísa: começa pela explicação.
    const jaAvaliado = avaliarQualificacao(montarFatos(lead, {}));
    if (
      piloto &&
      pendentes.every((p) => escolheuHeloisa(p.conteudo)) &&
      !(await jaEnviouComTag(lead.id, "piloto_explicacao")) &&
      podeSeguirNoPiloto(jaAvaliado) &&
      !(await scoreBloqueiaReuniao(lead.id))
    ) {
      return seguirComHeloisa(lead, docs.completo, {
        escrever: escritorDaPassagem(lead, phone, textoCliente, mensagens, extraForaDoRoteiro),
        aConferir: jaAvaliado.aConferir,
      });
    }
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
    await sairDoPiloto(lead, "desistiu");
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
  if (sdrOn && status === "agendando" && lead.consultorId && !piloto) {
    const c = await consultorDaAgenda(lead.consultorId);
    if (c) slots = await horariosDisponiveis(c.email);
  }
  const opts: OpcoesTurno = { slots, ...extra };
  if (antesDaReuniao) {
    const c = lead.consultorId ? await consultorDoLead(lead.consultorId) : null;
    opts.reuniaoMarcada = { consultor: c?.nome ?? null, rotulo: antesDaReuniao.rotulo };
  }
  if (!slots?.length) {
    opts.faltando = [
      ...(lead.qualifObjetivo ? [] : ["objetivo do crédito"]),
      ...(lead.qualifTitularidade ? [] : ["em nome de quem está o imóvel"]),
      ...avaliarQualificacao(montarFatos(lead, {})).faltando,
    ];
  }

  const lido = await conversarComHeloisa(lead, mensagens, opts);
  await checar();
  const minimo = await conferirMinimo(lead, lido, mensagens, minimoAberto);
  const turn = minimo.turn;
  await persistirQualificacao(lead, turn, !sdrOn && !antesDaReuniao);
  await registrarExtrasDoTurno(lead, turn, textoCliente);
  if (leadSegurado(lead)) await liberarLeadSegurado(lead.id);
  console.log(
    "[whatsapp] heloisa:",
    sdrOn ? "(sdr)" : turn.encerrar ? "ENCERROU" : "em andamento",
    "| qualif:",
    JSON.stringify(turn.qualificacao),
    turn.sinais.length ? `| sinais=${turn.sinais.join(",")}` : "",
    turn.agendar ? `| agendar=${turn.agendar.inicio}` : "",
  );

  if (querPessoa(turn, textoCliente)) {
    return atenderPedidoDePessoa(lead, turn, textoCliente, piloto, estilo);
  }
  if (minimo.passo === "encerrar") return encerrarPeloMinimo(lead, minimo.falouEm);
  // No meio do roteiro o caso ainda é da Heloísa: só promete contato se ela não
  // tem mais nada a perguntar (senão a conversa terminaria no ar).
  const semProximoPasso =
    !turn.resposta.includes("?") &&
    !turn.encerrar &&
    !turn.valoresConfirmados &&
    !turn.agendar &&
    !turn.pedirDocumentos &&
    simRoteiro !== "prevista";
  const dito = await tratarSinais(lead, turn, textoCliente, semProximoPasso, null, piloto, estilo);
  if (dito?.sozinha) return { texto: dito.frase, tag: dito.tag, simulacao: "nao" };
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
  // Abaixo do mínimo e sem resposta dele: nem simulação, nem documentos, nem
  // consultor até ele dizer se o mínimo serve.
  if (minimo.passo !== "segue") {
    const link =
      turn.anexarLinkReuniao && antesDaReuniao?.meetLink ? `Link da videochamada: ${antesDaReuniao.meetLink}` : "";
    const texto = turn.silenciar ? "" : [comFrase(turn.resposta, dito) || textoDoMinimo(""), link].filter(Boolean).join("\n\n");
    return { texto: texto || null, tag: dito?.tag, simulacao: "nao" };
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
  const jaFalou = simRoteiro === "prevista" ? await heloisaJaFalou(lead.id) : true;
  const confirmou =
    turn.valoresConfirmados || (!turn.silenciar && !!turn.resposta && !turn.resposta.includes("?"));
  // Terreno: primeiro se sabe se fica em condomínio e se está quitado com a
  // loteadora. A resposta que faltava solta o PDF no mesmo turno.
  const faltaDoLote =
    simRoteiro === "prevista" ? perguntaAntesDaSimulacao((await carregarLead(lead.id)) ?? lead) : null;
  const simulacao: Saida["simulacao"] =
    simRoteiro !== "prevista"
      ? "antes"
      : faltaDoLote
        ? "nao"
        : loteAConferir && turn.resposta.includes("?")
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
    saida = await fluxoSdr(
      atual,
      turn,
      docs.completo,
      textoCliente,
      antesDaReuniao,
      piloto,
      lidos.length > 0,
      estilo ? escritorDaPassagem(atual, phone, textoCliente, mensagens, extra) : null,
    );
    // Silêncio de cortesia só vale enquanto a Heloísa não tem nada a dizer.
    if (turn.silenciar && !saida.depois && saida.texto === turn.resposta) saida = { texto: null };
  } else if (turn.silenciar) {
    saida = { texto: null };
  } else {
    // Fluxo sem SDR: no encerramento pergunta dos documentos.
    saida = {
      texto: turn.encerrar && !docs.completo ? `${turn.resposta}\n\n${perguntaAdiantarDocumentos(false)}` : turn.resposta,
      tag: turn.encerrar && !docs.completo ? { oferta_documentos: true } : undefined,
    };
  }
  // Contou agora que é lote: a Heloísa contava com o PDF e não perguntou nada.
  if (faltaDoLote && jaFalou && saida.texto && saida.texto === turn.resposta && !saida.texto.includes("?")) {
    saida = { ...saida, texto: `${saida.texto} ${faltaDoLote}` };
  }
  if (dito && !saida.depois && saida.texto === turn.resposta) {
    saida = { ...saida, texto: comFrase(turn.resposta, dito), tag: { ...(saida.tag ?? {}), ...dito.tag } };
  }
  if (saida.texto != null) {
    if (antesDaReuniao?.meetLink && turn.anexarLinkReuniao && !saida.tag?.desqualificado_aviso) {
      saida.texto = `${saida.texto}\n\nLink da videochamada: ${antesDaReuniao.meetLink}`;
    }
    if (turn.pedirDocumentos || (turn.ofereceuDocumentos && saida.texto.includes(turn.resposta))) {
      saida.tag = { ...(saida.tag ?? {}), oferta_documentos: true };
    }
    saida.texto = (await anexarPedidoDocumentos(lead, turn, saida.texto)) || null;
  }
  // Mudou o valor e perguntou algo na mesma mensagem: primeiro a resposta, depois
  // o PDF novo ("meu pai corre risco de perder a casa?" recebia o PDF antes).
  const respondeAntes = simulacao === "antes" && simRoteiro === "enviada" && textoCliente.includes("?");
  return {
    ...saida,
    audio: saida.audio ?? (saida.tag?.desqualificado_aviso ? null : audioDoTurno(turn, extra, saida.texto)),
    simulacao: saida.simulacao ?? (respondeAntes ? "depois" : simulacao),
    // Junto de uma mensagem que já termina em pergunta: uma pergunta só.
    simulacaoComPergunta: simulacao !== "antes" || !`${saida.texto ?? ""}${saida.depois ?? ""}`.includes("?"),
    seSimulacaoFalhar,
  };
}

// ── Crédito abaixo do mínimo (credito-minimo.ts) ─────────────────────────────

const KIND_MINIMO = "credito_abaixo_minimo";
const KIND_MINIMO_RESPONDIDO = "credito_minimo_respondido";

/** Falou em menos que o mínimo e ainda não disse se ele serve: o valor que falou, em reais. */
async function minimoEmAberto(leadId: string): Promise<number | null> {
  const [r] = await db
    .select({ metadata: interacoes.metadata })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        sql`${interacoes.metadata} ->> 'kind' in (${KIND_MINIMO}, ${KIND_MINIMO_RESPONDIDO})`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  const m = (r?.metadata ?? null) as { kind?: string; valor?: number } | null;
  return m?.kind === KIND_MINIMO ? Number(m.valor) || null : null;
}

/**
 * O que ele disse sobre o valor, antes de qualquer gravação: menos que o mínimo
 * não vai para o cadastro, e a resposta dela conta o mínimo e pergunta.
 */
async function conferirMinimo(
  lead: Lead,
  turn: HeloisaTurn,
  mensagens: Mensagem[],
  aberto: number | null,
): Promise<{ turn: HeloisaTurn; passo: PassoDoMinimo; falouEm: number | null }> {
  const dito = turn.qualificacao.valor_credito_reais;
  const { passo, valor } = decidirMinimo({
    dito,
    resposta: turn.respostaAoMinimo,
    emAberto: aberto != null,
    jaOuviu: mensagens.some((m) => m.role === "assistant" && typeof m.content === "string" && contaOMinimo(m.content)),
    imovelCentavos: Math.round((turn.qualificacao.valor_imovel_reais ?? 0) * 100) || lead.valorImovelCentavos,
  });
  const ajustado: HeloisaTurn = { ...turn, qualificacao: { ...turn.qualificacao, valor_credito_reais: valor } };
  const falouEm = dito != null && dito < CREDITO_MINIMO_REAIS ? dito : aberto;

  if (passo === "segue") {
    if (aberto != null && valor != null) {
      await registrarEvento(lead.id, `O cliente quer seguir com ${fmtBrl(valor * 100)}.`, { kind: KIND_MINIMO_RESPONDIDO });
      // Era a confirmação que faltava para a simulação sair.
      ajustado.valoresConfirmados = true;
    }
    return { turn: ajustado, passo, falouEm };
  }
  if (passo === "explicar") {
    if (aberto !== dito) {
      await registrarEvento(
        lead.id,
        `O cliente falou em ${fmtBrl(dito! * 100)} de crédito. A Heloísa explicou que o mínimo é ${fmtBrl(CREDITO_MINIMO_REAIS * 100)} e perguntou se esse valor interessa.`,
        { kind: KIND_MINIMO, valor: dito },
      );
    }
    ajustado.resposta = textoDoMinimo(turn.resposta);
    ajustado.silenciar = false;
    ajustado.pedirDocumentos = null;
    ajustado.ofereceuDocumentos = false;
    // O valor quem resolve é ela: o consultor não entra por isso.
    ajustado.sinais = turn.sinais.filter((s) => s !== "precisa_consultor");
  }
  return { turn: { ...ajustado, encerrar: false, valoresConfirmados: false }, passo, falouEm };
}

/** Já sabe do mínimo e não quer: agradece e encerra, sem passar ao consultor. */
async function encerrarPeloMinimo(lead: Lead, falouEm: number | null): Promise<Saida> {
  await desqualificar(
    lead,
    MOTIVO_ABAIXO_DO_MINIMO,
    `${falouEm ? `queria ${fmtBrl(falouEm * 100)}` : "queria menos"} e não aceitou o mínimo de ${fmtBrl(CREDITO_MINIMO_REAIS * 100)}`,
    { kind: KIND_MINIMO_RESPONDIDO },
  );
  await sairDoPiloto(lead, "desistiu");
  const cancelou = await cancelarReuniaoDoLead(lead);
  const texto = msgAbaixoDoMinimo(primeiroNome(lead));
  return {
    texto: cancelou ? `${texto}\n\nPor isso, cancelei a reunião que estava marcada.` : texto,
    tag: { desqualificado_aviso: true },
    simulacao: "nao",
  };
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
async function registrarExtrasDoTurno(lead: Lead, turn: HeloisaTurn, textoCliente: string): Promise<void> {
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
  if (turn.valoresConfirmados && !(await ultimoDoTipo("cliente_confirmou_valores"))) {
    await registrarEvento(lead.id, "O cliente confirmou os valores da simulação no WhatsApp.", {
      kind: "cliente_confirmou_valores",
    });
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
  if (turn.ocupacaoInformada && normOcupacao(lead.ocupacao) !== normOcupacao(turn.ocupacaoInformada)) {
    // Vale a fala do cliente: dono de empresa não tem holerite para mandar.
    await db.update(leads).set({ ocupacao: turn.ocupacaoInformada }).where(eq(leads.id, lead.id));
    await registrarEvento(
      lead.id,
      `O cliente contou no WhatsApp como trabalha: ${turn.ocupacaoInformada}${lead.ocupacao ? ` (cadastro dizia ${lead.ocupacao})` : ""}. A lista de documentos mudou junto.`,
      { kind: "ocupacao_informada", ocupacao: turn.ocupacaoInformada, anterior: lead.ocupacao ?? null },
    );
  }
  if (turn.naoDeclaraIr) await registrarNaoDeclaraIr(lead.id, turn.naoDeclaraIr);
  await registrarContatoConjuge(lead.id, contatoDitoPeloCliente(turn.contatoConjuge, textoCliente, lead), "whatsapp");
}

/**
 * O cliente aceitou enviar os documentos → o LINK da página (a lista está lá,
 * pronta para o caso dele). Preferiu mandar por aqui → a lista curta. Quem já
 * mandou o necessário para começar recebe o link só para acrescentar algo.
 */
async function anexarPedidoDocumentos(lead: Lead, turn: HeloisaTurn, texto: string): Promise<string> {
  if (!turn.pedirDocumentos) return texto;
  const { itens, faltando } = await situacaoDocumentos(lead.id);
  const juntar = (corpo: string, abertura = "Claro!") => `${semAnuncioDaLista(texto) || abertura}\n\n${corpo}`;
  const piloto = await noPiloto(lead);
  if (turn.pedirDocumentos === "whatsapp" && faltando.length) return juntar(msgListaWhatsApp(itens, piloto));
  const comLink = async (lista: typeof itens, endereco: string) => {
    const { corpo, pergunta: dela } = separarPergunta(semAnuncioDaLista(texto));
    // A matrícula está na lista: perguntar se ela existe, logo embaixo, era
    // pergunta de roteiro (simulações de 29/12/2026). Fora do atendimento por
    // IA a resposta ainda é critério para oferecer a reunião.
    const pergunta = piloto && /matr[íi]cula|cart[óo]rio|registrad/i.test(dela) ? "" : dela;
    const mensagem = msgLinkDocumentos(lista, endereco, { pergunta, jaTemLink: await jaMandouLink(lead.id) });
    return `${corpo || "Claro!"}\n\n${mensagem}`;
  };
  let url: string | null = null;
  try {
    url = (await linkJaEnviado(lead.id)) ?? (await gerarPortalUrl(lead.id, piloto ? DIAS_LINK_PILOTO : undefined));
  } catch (e) {
    console.error("[whatsapp] link de documentos falhou:", e);
  }
  if (!url?.startsWith("http")) return faltando.length ? juntar(msgListaWhatsApp(itens, piloto)) : texto;
  return faltando.length
    ? comLink(itens, url)
    : juntar(`Já recebemos o que precisamos para começar. Se quiser incluir mais alguma coisa, o seu link é este:\n${url}`);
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

/** Escolheu a Heloísa, mesmo que depois tenha pedido uma pessoa ou marcado reunião. */
async function falaComoPiloto(lead: Lead): Promise<boolean> {
  return pilotoLigado(lead.whatsapp) && !!(await estadoDoPiloto(lead));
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
    !isSystemTerminal(lead.status) &&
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
    saida = await pedirPaginasDaMatricula(lead, lidos, saida);
  } catch (e) {
    if (e instanceof RodadaSuperada && e.motivo === "mais_nova") {
      console.log("[whatsapp] rodada superada por mensagem nova — lote devolvido");
      await liberar(rodada);
      return;
    }
    if (e instanceof RodadaSuperada) {
      // O consultor fez contato durante a rodada: a resposta da IA é
      // descartada. Com a chave ligada entra o aviso de que o atendimento é
      // dele; desligada, silêncio (não falar por cima).
      console.log("[whatsapp] consultor agiu durante a rodada — Heloísa sai");
      if (!heloisaCedeVez(phone)) {
        await marcarTratadas(ids, true);
        return;
      }
      const atual = (await carregarLead(lead.id)) ?? lead;
      saida = await respostaComConsultor(atual, pendentes.map((p) => p.conteudo).join("\n"));
    } else {
      console.error("[whatsapp] heloisa falhou — uma pessoa responde:", e);
      saida = await semRespostaDaIA(lead, pendentes.map((p) => p.conteudo).join("\n"));
    }
  }

  const podeSimulacao =
    !saida.tag?.desqualificado_aviso && !saida.tag?.outro_produto_aviso && !saida.tag?.parada_confirmada;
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
        piloto: await noPiloto(lead),
      })) || enviouAlgo;
  }
  // Primeiro link dos documentos: logo depois da lista, o áudio do Gabriel conta
  // o que acontece quando eles chegarem (owner, 29/12/2026).
  if (
    podeSimulacao &&
    !saida.audio &&
    saida.texto?.includes("/portal/") &&
    !saida.tag?.contato_prometido &&
    (await noPiloto(lead)) &&
    !(await jaMandouLink(lead.id)) &&
    !(await jaMandouArquivo(lead.id))
  ) {
    const { mediaDoAudio } = await audioDaRodada({
      lead,
      phone,
      mensagens: [],
      textoCliente: pendentes.map((p) => p.conteudo).join("\n"),
      momento: "conhecendo",
      passagem: true,
      comTexto: saida.texto,
    });
    saida = { ...saida, audio: mediaDoAudio };
  }
  // Com o PDF da simulação nesta rodada, o áudio fica para depois: uma coisa de cada vez.
  const pdfDepois = saida.simulacao === "depois" && !!saida.audio && (await temSimulacaoParaMandar(lead.id));
  const mediaId = podeSimulacao && !enviouAlgo && !pdfDepois ? (saida.audio ?? null) : null;
  const partes = mediaId
    ? partesComAudio(semAnuncioDoAudio(saida.texto ?? ""), {
        apresentar: true,
        // Link ou lista de documentos: não esperam o áudio.
        comLink: /\/portal\/|\n\s*(?:[-•✅☐]|\d+[.)])\s/.test(saida.texto ?? ""),
      })
    : null;
  const texto = partes ? partes.antes : saida.texto;
  if (texto) {
    const mensagens = separarPedidoDeDocumentos(texto);
    for (const [i, m] of mensagens.entries()) {
      if (i) await dormir(2_000);
      await enviarTexto(m, saida.tag);
    }
    enviouAlgo = true;
  }
  if (partes) {
    await dormir(2_000);
    if (partes.anuncio) {
      await enviarTexto(partes.anuncio);
      await dormir(1_000);
    }
    await enviarAudioDaHeloisa(lead.id, phone, mediaId!);
    if (partes.depois) {
      await dormir(2_000);
      await enviarTexto(partes.depois);
    }
  }
  if (saida.depois) {
    if (enviouAlgo) await dormir(2_000);
    await enviarTexto(saida.depois, saida.tag);
    enviouAlgo = true;
  }
  // Simulação "depois": logo após a confirmação dos valores, com a pergunta
  // se faz sentido na legenda. Se não sair, a conversa segue com a próxima
  // pergunta do roteiro.
  if (podeSimulacao && saida.simulacao === "depois") {
    const foi = await talvezEnviarSimulacao(phone, lead.id, {
      comPergunta: saida.simulacaoComPergunta ?? true,
      piloto: await noPiloto(lead),
    });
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
    await devolverConferencia(lead.id);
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
  status: "delivered" | "read" | "played" | "failed",
  erro?: string,
): Promise<boolean> {
  const patch: Record<string, unknown> = { entrega: status };
  if (erro) patch.entrega_erro = erro;
  const rows = await db
    .update(interacoes)
    .set({
      metadata: sql`coalesce(${interacoes.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`,
    })
    .where(
      and(
        sql`${interacoes.metadata} ->> 'wamid' = ${wamid}`,
        // Áudio ouvido não volta para "lido" (o Meta pode mandar fora de ordem).
        status === "read" || status === "delivered"
          ? sql`${interacoes.metadata} ->> 'entrega' IS DISTINCT FROM 'played'`
          : undefined,
      ),
    )
    .returning({ id: interacoes.id });
  return rows.length > 0;
}
