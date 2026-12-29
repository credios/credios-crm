import "server-only";

import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";

import { interacoes, leadBancos, leadDocumentos, leads, users, whatsappAvulsas, whatsappConversas } from "../../../../db/schema";
import { db } from "@/lib/db";
import { msgDocumentosDoConsultor, separarPedidoDeDocumentos } from "@/lib/documentos/essenciais";
import { contatoDitoPeloCliente } from "@/lib/documentos/contato";
import { registrarContatoConjuge } from "@/lib/documentos/contato-conjuge";
import { faltaAntesDosDocumentos } from "@/lib/whatsapp/base-credios";
import { leiturasDosArquivos, lerDocumentosPendentes, situacaoDocumentos } from "@/lib/documentos/leitura";
import { sendAlertaHeloisaEmail } from "@/lib/notifications/email";
import { generatePortalToken, portalUrl } from "@/lib/portal/token";
import { ehCgi } from "@/lib/produtos";
import { isSystemTerminal } from "@/lib/status/canonical";
import { avisarSeDocumentosCompletos, registrarEvento, registrarNaoDeclaraIr } from "@/lib/whatsapp/alertas";
import { decidirAudio, partesComAudio, rodadasDoCliente, type DecisaoAudio } from "@/lib/whatsapp/audios/regras";
import { AUDIO, vozDoDono } from "@/lib/whatsapp/audios/roteiros";
import { jaMandouAudio, subirAudio, vozLigada } from "@/lib/whatsapp/audios/servidor";
import { bloquearContato, contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { ehPedidoDeParada } from "@/lib/whatsapp/guardas";
import { marcarResolvida, responderPeloProprioNumero } from "@/lib/whatsapp/inbox/enviar";
import { autorDoNumero } from "@/lib/whatsapp/inbox/ficha";
import { numerosMonitorados } from "@/lib/whatsapp/inbox/numeros";
import { janelaAberta } from "@/lib/whatsapp/inbox/regras";
import { jaFoiAosBancos, momentoDoAtendimento, type Momento } from "@/lib/whatsapp/momento";

import { caminhoNaFicha, levarArquivosParaFicha } from "./arquivos";
import {
  mensagensDaConversa,
  montarContexto,
  paraIA,
  tabelaDeParcelas,
  valoresPorConferir,
  type MensagemDaConversa,
} from "./contexto";
import {
  assistenteDisponivel,
  estadoDaConversa,
  estadosDoAssistente,
  pausarAssistente,
  type EstadoAssistente,
} from "./estado";
import { gerarTurno, TextoRecusado, type PedidoDeTurno, type Turno } from "./ia";
import {
  DESISTE_DEPOIS_MS,
  ESPERA_RESPOSTA_MS,
  idDaResposta,
  KIND_PERGUNTA_ABERTA,
  MAX_MENSAGENS_24H,
  perguntaSeEhRobo,
  aceitouOLink,
  querMandarDocumentos,
  respostaNaoSaiu,
  RETOMA_DEPOIS_MS,
  normalizar,
  ROTULO_PAUSA,
  semResposta,
  SEM_EMAIL,
  type MotivoPausa,
} from "./regras";

// O assistente que responde em nome do consultor, pelo número dele, SÓ nas
// conversas que ele ligou na caixa de entrada (owner, 28/12/2026). Nunca abre
// conversa: só responde o que o cliente escreveu. Pergunta que só o consultor
// sabe fica em aberto: ele recebe um e-mail, o cliente ouve que ele vai confirmar
// e a conversa segue (29/12/2026; antes ela parava e o cliente ficava no vazio).
//
// Roda no after() do webhook, com o cron sla-check de rede de segurança. A
// mensagem nunca sai duas vezes: o id do envio vem da mensagem do cliente e é
// único no banco.

type Lead = typeof leads.$inferSelect;
type Dono = { id: string; nome: string; email: string };

/** De 3 em 3 segundos, até um minuto e meio. */
const ESPERAS_LEITURA = 30;

/** A partir de qual vez dele a conversa engatou e o áudio que explica a Credios já cabe. */
const AUDIO_A_PARTIR_DE = 2;
/** Ninguém manda 49 segundos de voz 2 segundos depois: espera o tempo de gravar (com teto). */
const GRAVAR_MS = Math.min(AUDIO.segundos * 1000, 45_000);
/** Pergunta em aberto há mais que isto não volta ao contexto. */
const ABERTA_POR_DIAS = 7;

const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function donoDoNumero(numero: string): Promise<Dono | null> {
  if (!numerosMonitorados().some((n) => n.id === numero)) return null;
  const id = await autorDoNumero(numero);
  if (!id) return null;
  const [u] = await db
    .select({ id: users.id, nome: users.nome, email: users.email })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return u ?? null;
}

/** Para e, quando não foi ele mesmo que parou, avisa o dono por e-mail. */
async function parar(
  numero: string,
  chave: string,
  motivo: MotivoPausa,
  o: { nota?: string; mensagemCliente?: string; avisar?: boolean; /** O que o cliente ouviu antes da parada. */ ouviu?: string } = {},
): Promise<void> {
  const estado = await pausarAssistente(numero, chave, motivo, o.nota);
  if (!estado || !(o.avisar ?? !SEM_EMAIL.includes(motivo))) return;
  const [dono, [lead]] = await Promise.all([
    donoDoNumero(numero),
    db.select().from(leads).where(eq(leads.id, estado.leadId)).limit(1),
  ]);
  if (!dono || !lead) return;
  const rotulo = ROTULO_PAUSA[motivo];
  await sendAlertaHeloisaEmail({
    to: dono.email,
    lead,
    assunto: `Sua vez na conversa: ${lead.nome}`,
    titulo: "O assistente parou nesta conversa",
    intro: [
      `${rotulo.charAt(0).toUpperCase()}${rotulo.slice(1)}.`,
      o.nota,
      o.ouviu ? `O assistente respondeu: "${o.ouviu}"` : "O cliente ainda não recebeu resposta desta última mensagem.",
      "Responda pelo seu WhatsApp ou pela sua aba na caixa de entrada do CRM; lá você também religa o assistente.",
    ]
      .filter(Boolean)
      .join(" "),
    mensagemCliente: o.mensagemCliente ?? "",
    urgente: motivo !== "desistiu",
  }).catch((e) => console.error("[assistente] e-mail de pausa falhou:", e));
}

async function resolvidaEm(numero: string, chave: string): Promise<Date | null> {
  const [r] = await db
    .select({ em: whatsappConversas.resolvidaEm })
    .from(whatsappConversas)
    .where(and(eq(whatsappConversas.numero, numero), eq(whatsappConversas.chave, chave)))
    .limit(1);
  return r?.em ?? null;
}

async function enviadasPeloAssistente24h(numero: string, chave: string): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(whatsappAvulsas)
    .where(
      and(
        eq(whatsappAvulsas.numero, numero),
        eq(whatsappAvulsas.chave, chave),
        eq(whatsappAvulsas.direcao, "enviada"),
        eq(whatsappAvulsas.ecoada, false),
        isNull(whatsappAvulsas.autorId),
        gte(whatsappAvulsas.criadoEm, new Date(Date.now() - 24 * 3_600_000)),
      ),
    );
  return Number(r?.n ?? 0);
}

/** Lê os arquivos que ainda não foram lidos e diz, em palavras, o que eram os desta vez. */
async function lerArquivosNovos(leadId: string, abertas: MensagemDaConversa[]): Promise<string[]> {
  await lerDocumentosPendentes(leadId, "whatsapp", { reservar: true }).catch((e) =>
    console.error("[assistente] leitura falhou:", e),
  );
  const caminhos = abertas.flatMap((m) => (m.arquivo ? [caminhoNaFicha(leadId, m.arquivo)] : []));
  if (!caminhos.length) return [];
  // Outra resposta pode estar lendo um destes agora: espera, para não dizer que falta.
  for (let i = 0; i < ESPERAS_LEITURA; i++) {
    const [lendo] = await db
      .select({ id: leadDocumentos.id })
      .from(leadDocumentos)
      .where(
        and(
          eq(leadDocumentos.leadId, leadId),
          eq(leadDocumentos.tipo, "whatsapp"),
          inArray(leadDocumentos.storagePath, caminhos),
        ),
      )
      .limit(1);
    if (!lendo) break;
    await dormir(3_000);
  }
  const lidos = await leiturasDosArquivos(leadId, caminhos);
  const semLeitura = caminhos.length - lidos.length;
  return [
    ...lidos.map((l) => `${l.destino}${l.legivel ? "" : " (ILEGÍVEL)"}: ${l.resumo}`),
    ...(semLeitura > 0
      ? [`${semLeitura === 1 ? "um arquivo" : `${semLeitura} arquivos`} sem leitura ainda (diga só que recebeu; não peça de novo)`]
      : []),
  ];
}

type Rodada = { numero: string; chave: string; dono: Dono; estado: EstadoAssistente; lead: Lead };

/** O áudio que explica a Credios entra nesta resposta? Só na voz de quem gravou. */
async function audioDaRodada(
  r: Rodada,
  msgs: MensagemDaConversa[],
  abertas: MensagemDaConversa[],
  momento: Momento,
  /** O link dos documentos vai agora, com este texto: o áudio conta o que acontece depois. */
  comLink?: string,
): Promise<{ decisao: DecisaoAudio; mediaId: string | null }> {
  const nao = { decisao: "nao" as const, mediaId: null };
  if (!vozLigada(r.chave) || !vozDoDono(r.dono.nome)) return nao;
  const vistas = msgs.filter((m) => !m.naoSaiu);
  const decisao = decidirAudio({
    momento,
    jaMandou: await jaMandouAudio({ leadId: r.lead.id, telefone: r.chave }),
    rodadas: rodadasDoCliente(vistas.map((m) => m.entrada)),
    aPartirDe: AUDIO_A_PARTIR_DE,
    doCliente: abertas.map((m) => m.conteudo).join("\n"),
    tudoDele: vistas.filter((m) => m.entrada).map((m) => m.conteudo).join("\n"),
    nossas: [...vistas.filter((m) => !m.entrada).map((m) => m.conteudo), comLink ?? ""],
    orientacao: r.estado.orientacao,
    passagem: comLink != null,
    agora: new Date(),
  });
  if (decisao === "nao") return nao;
  // Sobe antes de escrever: sem o arquivo, a resposta é toda em texto.
  const mediaId = await subirAudio(r.numero);
  return mediaId ? { decisao, mediaId } : nao;
}

/** O que ele já disse que ia confirmar e ainda espera o consultor (que não escreveu depois). */
async function perguntasEmAberto(r: Rodada, msgs: MensagemDaConversa[]): Promise<string[]> {
  const desde = new Date(
    Math.max(Date.now() - ABERTA_POR_DIAS * 86_400_000, ...msgs.filter((m) => m.aMao).map((m) => m.em.getTime())),
  );
  const rows = await db
    .select({ pergunta: sql<string | null>`${interacoes.metadata} ->> 'pergunta'` })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, r.lead.id),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = ${KIND_PERGUNTA_ABERTA}`,
        sql`${interacoes.metadata} ->> 'numero' = ${r.numero}`,
        gte(interacoes.criadoEm, desde),
      ),
    )
    .orderBy(interacoes.criadoEm);
  return rows.map((x) => x.pergunta ?? "").filter(Boolean);
}

/** O cliente já ouviu que ele vai confirmar: registra na ficha e avisa por e-mail. A conversa segue. */
async function deixarEmAberto(r: Rodada, pergunta: string, mensagemCliente: string): Promise<void> {
  await registrarEvento(r.lead.id, `🤖 Falta você responder ao cliente: ${pergunta}`, {
    kind: KIND_PERGUNTA_ABERTA,
    numero: r.numero,
    chave: r.chave,
    pergunta,
  });
  await sendAlertaHeloisaEmail({
    to: r.dono.email,
    lead: r.lead,
    assunto: `Falta você responder: ${r.lead.nome}`,
    titulo: "O cliente perguntou algo que só você sabe",
    intro: `${pergunta} O assistente disse que você vai confirmar esse ponto e continua na conversa com os outros assuntos. Responda pelo seu WhatsApp ou pela sua aba na caixa de entrada do CRM. Quando você escreve, ele sai da conversa; para ele continuar, é só religar.`,
    mensagemCliente,
    urgente: true,
  }).catch((e) => console.error("[assistente] e-mail da pergunta em aberto falhou:", e));
}

async function documentosJaAvisados(leadId: string): Promise<boolean> {
  const [r] = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'alerta_documentos_completos'`,
      ),
    )
    .limit(1);
  return !!r;
}

async function gerar(r: Rodada, msgs: MensagemDaConversa[], abertas: MensagemDaConversa[]) {
  const chegaram = await lerArquivosNovos(r.lead.id, abertas);
  const [{ bancos } = { bancos: 0 }] = await db
    .select({ bancos: sql<number>`count(*)::int` })
    .from(leadBancos)
    .where(eq(leadBancos.leadId, r.lead.id));
  const nosBancos = jaFoiAosBancos({ status: r.lead.status, bancos });
  const lerSituacao = () => situacaoDocumentos(r.lead.id).then((d) => (nosBancos ? semContato(d) : d));
  let documentos = await lerSituacao();
  const linkEnviado = msgs.some((m) => !m.entrada && m.conteudo.includes("/portal/"));
  const nossas = msgs.filter((m) => !m.entrada && !m.naoSaiu).map((m) => m.conteudo);
  const dele = abertas.map((m) => m.conteudo).join("\n");
  const pediu = querMandarDocumentos(dele) || aceitouOLink(nossas.at(-1), dele);
  const emAberto = await perguntasEmAberto(r, msgs);
  // "Chegou tudo" é notícia uma vez, na hora em que o último documento chega.
  const completouAgora = async (chegouAlgo: boolean) =>
    chegouAlgo && !nosBancos && documentos.completo && documentos.algumRecebido && !(await documentosJaAvisados(r.lead.id));

  const rodada = async (completou: boolean) => {
    const momento = momentoDoAtendimento({
      status: r.lead.status,
      bancos,
      algumDocumento: documentos.algumRecebido,
      documentosCompletos: documentos.completo,
    });
    const audio = await audioDaRodada(r, msgs, abertas, momento);
    const ctx = await montarContexto({
      lead: r.lead,
      consultor: r.dono.nome,
      orientacao: r.estado.orientacao,
      msgs,
      documentos,
      linkEnviado,
      chegaram,
      momento,
      bancos,
      audio: audio.decisao,
      completou,
      emAberto,
    });
    const pedido: PedidoDeTurno = {
      momento,
      completou,
      comAudio: audio.decisao === "vai",
      doCliente: dele,
      contexto: ctx.texto,
      mensagens: paraIA(msgs, abertas),
      permitidos: ctx.permitidos,
      primeiroNome: r.lead.nome.split(/\s+/)[0] ?? "",
      anterior: [...msgs].reverse().find((m) => !m.entrada && !m.naoSaiu && !m.audio)?.conteudo ?? null,
      pediuDocumentos: pediu,
      // Quem já tem o link ou já mandou documento não espera mais nada.
      faltaAntesDoLink: (resposta) =>
        linkEnviado || documentos.algumRecebido ? [] : faltaAntesDosDocumentos([...nossas, resposta]),
    };
    return { audio, ctx, pedido, turno: await gerarTurno(pedido) };
  };

  let { audio, ctx, pedido, turno } = await rodada(await completouAgora(chegaram.length > 0));
  if (await registrarContatoConjuge(r.lead.id, contatoDitoPeloCliente(turno.contatoConjuge, dele, r.lead), "whatsapp")) {
    documentos = await lerSituacao();
  }
  if (turno.naoDeclaraIr) {
    await registrarNaoDeclaraIr(r.lead.id, "titular");
    documentos = await lerSituacao();
    // Era o que faltava: a resposta certa é outra.
    if (await completouAgora(true)) ({ audio, ctx, pedido, turno } = await rodada(true));
  }
  const pronto = (t: Turno) => ({ turno: t, documentos, linkEnviado, nosBancos, audio });
  if (turno.simularCreditoReais && !turno.parar) {
    const imovel = (r.lead.valorImovelCentavos ?? 0) / 100;
    if (valoresPorConferir(r.lead)) {
      return pronto({ ...turno, resposta: "", parar: "fora_da_base", nota: "Quer ver parcelas, mas os valores do cadastro estão marcados para você conferir." });
    }
    if (!ctx.cfg.prazos.length) {
      return pronto({ ...turno, resposta: "", parar: "fora_da_base", nota: "Quer ver parcelas, mas nenhum prazo termina até os 80 anos." });
    }
    const tabela = tabelaDeParcelas(turno.simularCreditoReais, imovel, ctx.cfg);
    turno = await gerarTurno({
      ...pedido,
      contexto: `${ctx.texto}\n\n# Outro valor, que o cliente acabou de pedir\n${
        tabela?.texto ??
        "Não dá para simular esse valor: passa de 60% do imóvel (o máximo está em \"Taxa e parcelas\") ou falta o valor do imóvel. Explique isso e diga até quanto dá."
      }\nResponda com isto. simular_credito_reais agora é null.`,
      permitidos: tabela
        ? {
            ...ctx.permitidos,
            reais: [...ctx.permitidos.reais, ...tabela.numeros.reais],
            percentuais: [...ctx.permitidos.percentuais, ...tabela.numeros.percentuais],
          }
        : ctx.permitidos,
    });
    if (turno.simularCreditoReais) throw new TextoRecusado("Pediu a mesma simulação duas vezes.");
  }
  return pronto(turno);
}

/** Solicitação já nos bancos: o cadastro foi feito, e o contato do cônjuge não se solicita mais. */
function semContato(d: Awaited<ReturnType<typeof situacaoDocumentos>>): typeof d {
  const tirar = (l: typeof d.itens) => l.filter((i) => i.ok || !i.dado);
  return { ...d, itens: tirar(d.itens), faltando: tirar(d.faltando), contatoFalta: null };
}

/** O que o sistema acrescenta depois da resposta: o link com a lista, ou só a lista. */
async function textoDosDocumentos(
  leadId: string,
  turno: Turno,
  documentos: Awaited<ReturnType<typeof situacaoDocumentos>>,
  linkEnviado: boolean,
): Promise<string> {
  // O que não é para pedir agora (orientação do consultor, ou o cliente deixou para depois).
  const fora = new Set(turno.foraDaLista.map(normalizar));
  const itens = documentos.itens.filter((i) => i.ok || !fora.has(normalizar(i.rotulo)));
  if (turno.documentos === "link") {
    const { token } = await generatePortalToken(leadId);
    return msgDocumentosDoConsultor(itens, portalUrl(token), linkEnviado);
  }
  return turno.documentos === "lista" ? msgDocumentosDoConsultor(itens, null) : "";
}

/**
 * Responde a conversa, se estiver ligada e houver mensagem do cliente sem
 * resposta. `mensagemId`: a mensagem deste webhook; com outra mais nova, quem
 * responde é o webhook dela. Devolve o lead cuja pré-análise pode sair agora
 * (documentação completa).
 */
export async function responderComoConsultor(p: {
  numero: string;
  chave: string;
  mensagemId?: string;
  espera?: number;
}): Promise<{ preAnalise: string } | null> {
  const { numero, chave } = p;
  if (!assistenteDisponivel()) return null;
  const estado = await estadoDaConversa(numero, chave);
  if (estado?.acao !== "ligado") return null;
  const dono = await donoDoNumero(numero);
  if (!dono) return null;

  const guardar = (mensagemId?: string) =>
    levarArquivosParaFicha({ numero, chave, leadId: estado.leadId, mensagemId }).catch((e) =>
      console.error("[assistente] arquivos da conversa falharam:", e),
    );
  // O desta mensagem vai já (a conversa pode parar antes da resposta).
  if (p.mensagemId) await guardar(p.mensagemId);
  if (p.espera) await dormir(p.espera);

  let msgs = await mensagensDaConversa(numero, chave);
  // Um áudio nosso ainda vai sair: espera, para a resposta não passar na frente dele.
  for (let i = 0; i < 20 && msgs.some((m) => m.saindo); i++) {
    await dormir(3_000);
    msgs = await mensagensDaConversa(numero, chave);
  }
  const abertas = semResposta(msgs);
  const ultima = abertas[abertas.length - 1];
  if (!ultima || (p.mensagemId && ultima.id !== p.mensagemId)) return null;
  const resolvida = await resolvidaEm(numero, chave);
  if (resolvida && resolvida >= ultima.em) return null;
  if (!janelaAberta(ultima.em)) return null;

  const doCliente = abertas.map((m) => m.conteudo).join("\n");
  const pausa = (motivo: MotivoPausa, nota = "") =>
    parar(numero, chave, motivo, { nota, mensagemCliente: doCliente }).then(() => null);

  const [lead] = await db.select().from(leads).where(eq(leads.id, estado.leadId)).limit(1);
  if (!lead || isSystemTerminal(lead.status)) return pausa("lead_encerrado");
  if (!ehCgi(lead)) return pausa("fora_da_base", "O lead não é mais de crédito com garantia de imóvel.");
  if (abertas.some((m) => ehPedidoDeParada(m.conteudo))) {
    await bloquearContato({ telefone: lead.whatsapp ?? chave, leadId: lead.id, mensagem: doCliente });
    return pausa("pediu_parada");
  }
  if (await contatoBloqueado(lead.whatsapp)) return pausa("pediu_parada");
  // A resposta desta mensagem já foi tentada e não chegou: não manda de novo sozinho.
  if (respostaNaoSaiu(msgs, ultima.id)) {
    return pausa("envio_falhou", "Confira no seu WhatsApp se a última resposta chegou ao cliente.");
  }
  if (abertas.some((m) => perguntaSeEhRobo(m.conteudo, dono.nome))) return pausa("pergunta_robo");
  if ((await enviadasPeloAssistente24h(numero, chave)) >= MAX_MENSAGENS_24H) return pausa("muitas_mensagens");

  // E o que ficou para trás: chegou antes de ligar, ou a cópia falhou.
  await guardar();
  let r: Awaited<ReturnType<typeof gerar>>;
  try {
    r = await gerar({ numero, chave, dono, estado, lead }, msgs, abertas);
  } catch (e) {
    if (e instanceof TextoRecusado) return pausa("texto_recusado", e.message);
    // Serviço fora do ar: o cron tenta de novo e, sem conseguir, pausa e avisa.
    console.error("[assistente] resposta falhou:", e);
    return null;
  }
  const { turno, documentos, linkEnviado } = r;

  // Enquanto gerava: ele respondeu, desligou, mudou a orientação, ou o cliente
  // escreveu mais (o webhook da mensagem nova responde as duas).
  const [agora, depois] = await Promise.all([estadoDaConversa(numero, chave), mensagensDaConversa(numero, chave)]);
  if (agora?.acao !== "ligado" || agora.em.getTime() !== estado.em.getTime()) return null;
  if (semResposta(depois).at(-1)?.id !== ultima.id) return null;

  // Documentação que ficou completa: o e-mail dela sai uma vez por lead, e a
  // conversa segue (ele ainda tem dúvidas para tirar).
  const completou = async () =>
    !r.nosBancos && documentos.completo && documentos.algumRecebido && (await avisarSeDocumentosCompletos(lead))
      ? { preAnalise: lead.id }
      : null;

  if (turno.parar) {
    const parte = turno.resposta
      ? await responderPeloProprioNumero({ numero, chave, texto: turno.resposta, clientId: idDaResposta(ultima.id), usuario: null })
      : null;
    await parar(numero, chave, turno.parar, {
      nota: turno.nota,
      mensagemCliente: doCliente,
      ouviu: parte?.ok ? turno.resposta : "",
    });
    return completou();
  }

  const docs = await textoDosDocumentos(lead.id, turno, documentos, linkEnviado);
  const inteiro = [turno.resposta, docs].filter(Boolean).join("\n\n");
  // Com o primeiro link: ele recebe a lista na hora e, depois, o áudio que conta
  // o que acontece quando os documentos chegarem.
  const primeiroLink = !!docs && !linkEnviado && !documentos.algumRecebido && !r.nosBancos;
  const audio = docs
    ? primeiroLink
      ? await audioDaRodada({ numero, chave, dono, estado, lead }, msgs, abertas, "conhecendo", inteiro)
      : null
    : r.audio;
  const mediaId =
    !turno.silenciar && audio && (audio.decisao === "vai" || (audio.decisao === "pode" && turno.audio)) ? audio.mediaId : null;
  const partes = mediaId ? partesComAudio(inteiro, { apresentar: false, comLink: !!docs }) : { antes: inteiro, depois: "" };
  if (!partes.antes && !mediaId) {
    await marcarResolvida(numero, chave, null, true, ultima.em);
    return completou();
  }

  if (partes.antes) {
    // A resposta e o link com a lista saem em duas mensagens, como uma pessoa faria.
    const [primeira = "", link] = separarPedidoDeDocumentos(partes.antes);
    const env = await responderPeloProprioNumero({
      numero,
      chave,
      texto: primeira,
      clientId: idDaResposta(ultima.id),
      usuario: null,
    });
    if (!env.ok) {
      if (env.status !== 409) await pausa("envio_falhou", env.erro);
      return null;
    }
    if (link) {
      await dormir(2_000);
      const l = await responderPeloProprioNumero({ numero, chave, texto: link, clientId: idDaResposta(ultima.id, "link"), usuario: null });
      if (!l.ok) {
        if (l.status !== 409) await pausa("envio_falhou", l.erro);
        return null;
      }
    }
    if (turno.emAberto) await deixarEmAberto({ numero, chave, dono, estado, lead }, turno.emAberto, doCliente);
  }
  if (mediaId) {
    // Enquanto "grava", ele pode ter respondido ou desligado o assistente.
    const segueLigado = async () => {
      const e = await estadoDaConversa(numero, chave);
      return e?.acao === "ligado" && e.em.getTime() === estado.em.getTime();
    };
    const voz = await responderPeloProprioNumero({
      numero,
      chave,
      texto: "",
      voz: {
        mediaId,
        antes: async () => {
          await dormir(GRAVAR_MS);
          return segueLigado();
        },
      },
      clientId: idDaResposta(ultima.id, "audio"),
      usuario: null,
    });
    if (!voz.ok) {
      console.error("[assistente] áudio não saiu:", voz.status, voz.erro);
      if (!(await segueLigado())) return null;
      if (!partes.antes) return voz.status === 409 ? null : pausa("envio_falhou", voz.erro);
    }
    // A pergunta fecha a mensagem, a não ser que ele já tenha escrito de novo
    // (quem responde é a rodada da mensagem nova).
    if (partes.depois && !semResposta(await mensagensDaConversa(numero, chave)).length) {
      await dormir(3_000);
      await responderPeloProprioNumero({
        numero,
        chave,
        texto: partes.depois,
        clientId: idDaResposta(ultima.id, "depois"),
        usuario: null,
      });
    }
  }
  return completou();
}

/**
 * Acabou de ligar: leva para a ficha e lê os arquivos que o cliente já tinha
 * mandado e, se houver mensagem dele esperando, responde.
 */
export async function comecarAssistente(numero: string, chave: string): Promise<{ preAnalise: string } | null> {
  const estado = await estadoDaConversa(numero, chave);
  if (estado?.acao !== "ligado") return null;
  await levarArquivosParaFicha({ numero, chave, leadId: estado.leadId });
  // A leitura vai por rodadas: segue até ler tudo (com teto, por segurança).
  for (let i = 0; i < 4 && (await lerDocumentosPendentes(estado.leadId, "whatsapp", { reservar: true })) > 0; i++);
  const r = await responderComoConsultor({ numero, chave });
  if (r) return r;
  // Os arquivos que já estavam na conversa podem ter completado a documentação.
  const [lead] = await db.select().from(leads).where(eq(leads.id, estado.leadId)).limit(1);
  return lead && ehCgi(lead) && !isSystemTerminal(lead.status) && (await avisarSeDocumentosCompletos(lead))
    ? { preAnalise: lead.id }
    : null;
}

/** Espera padrão antes de responder uma mensagem que acabou de chegar. */
export { ESPERA_RESPOSTA_MS };

/**
 * Rede de segurança (cron sla-check): conversa ligada com mensagem do cliente
 * que ficou sem resposta. Tenta de novo; passado meia hora, para e avisa.
 */
export async function varrerAssistente(): Promise<number> {
  if (!assistenteDisponivel()) return 0;
  let tratadas = 0;
  for (const { id: numero } of numerosMonitorados()) {
    const ligadas = (await estadosDoAssistente(numero)).filter((e) => e.acao === "ligado");
    for (const e of ligadas) {
      try {
        const abertas = semResposta(await mensagensDaConversa(numero, e.chave));
        const ultima = abertas[abertas.length - 1];
        // Janela fechada: nada pode sair até o cliente escrever de novo.
        if (!ultima || !janelaAberta(ultima.em)) continue;
        const resolvida = await resolvidaEm(numero, e.chave);
        if (resolvida && resolvida >= ultima.em) continue;
        const idade = Date.now() - Math.max(ultima.em.getTime(), e.em.getTime());
        if (idade < RETOMA_DEPOIS_MS) continue;
        tratadas++;
        if (idade > DESISTE_DEPOIS_MS) {
          await parar(numero, e.chave, "sem_resposta", {
            mensagemCliente: abertas.map((m) => m.conteudo).join("\n"),
          });
        } else {
          await responderComoConsultor({ numero, chave: e.chave });
        }
      } catch (err) {
        console.error("[assistente] varredura falhou:", numero, e.chave, err);
      }
    }
  }
  return tratadas;
}
