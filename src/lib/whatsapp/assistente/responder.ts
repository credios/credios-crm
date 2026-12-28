import "server-only";

import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";

import { interacoes, leadBancos, leadDocumentos, leads, users, whatsappAvulsas, whatsappConversas } from "../../../../db/schema";
import { db } from "@/lib/db";
import { msgDocumentosDoConsultor } from "@/lib/documentos/essenciais";
import { faltaAntesDosDocumentos } from "@/lib/whatsapp/base-credios";
import { leiturasDosArquivos, lerDocumentosPendentes, situacaoDocumentos } from "@/lib/documentos/leitura";
import { sendAlertaHeloisaEmail } from "@/lib/notifications/email";
import { generatePortalToken, portalUrl } from "@/lib/portal/token";
import { ehCgi } from "@/lib/produtos";
import { isSystemTerminal } from "@/lib/status/canonical";
import { avisarSeDocumentosCompletos, registrarNaoDeclaraIr } from "@/lib/whatsapp/alertas";
import { audioACobrar, audiosDisponiveis, cabeProximosPassos, partesComAudio, rodadasDoCliente } from "@/lib/whatsapp/audios/regras";
import { AUDIOS, vozDoDono, type AudioId } from "@/lib/whatsapp/audios/roteiros";
import { audiosEnviados, subirAudio, vozLigada } from "@/lib/whatsapp/audios/servidor";
import { bloquearContato, contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { ehPedidoDeParada } from "@/lib/whatsapp/guardas";
import { marcarResolvida, responderPeloProprioNumero } from "@/lib/whatsapp/inbox/enviar";
import { autorDoNumero } from "@/lib/whatsapp/inbox/ficha";
import { numerosMonitorados } from "@/lib/whatsapp/inbox/numeros";
import { janelaAberta } from "@/lib/whatsapp/inbox/regras";
import { momentoDoAtendimento, type Momento } from "@/lib/whatsapp/momento";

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
import { gerarTurno, TextoRecusado, type Turno } from "./ia";
import {
  DESISTE_DEPOIS_MS,
  ESPERA_RESPOSTA_MS,
  idDaResposta,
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
// conversa: só responde o que o cliente escreveu. Na dúvida, para, não manda
// nada ao cliente e avisa o consultor por e-mail.
//
// Roda no after() do webhook, com o cron sla-check de rede de segurança. A
// mensagem nunca sai duas vezes: o id do envio vem da mensagem do cliente e é
// único no banco.

type Lead = typeof leads.$inferSelect;
type Dono = { id: string; nome: string; email: string };

/** De 3 em 3 segundos, até um minuto e meio. */
const ESPERAS_LEITURA = 30;

/** A partir de qual mensagem dele o "como funciona" deixa de ser escolha da IA. */
const COBRA_COMO_FUNCIONA_NA = 3;
/** Ninguém manda 44 segundos de voz 2 segundos depois: espera o tempo de gravar (com teto). */
const GRAVAR_MAX_MS = 45_000;

/** O que o áudio "chegou tudo" diz, para quando ele não puder sair. */
const CHEGOU_TUDO =
  "Chegou tudo, obrigado! Agora eu confiro os documentos e levo o seu caso para as instituições que combinam com ele. A resposta costuma sair em cerca de 7 dias, e eu te aviso por aqui.";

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
  o: { nota?: string; mensagemCliente?: string; avisar?: boolean; respondeu?: boolean; respondeuParte?: boolean } = {},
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
      o.respondeu
        ? ""
        : o.respondeuParte
          ? "O assistente já respondeu o que sabia. Falta você responder o ponto acima."
          : "O cliente ainda não recebeu resposta desta última mensagem.",
      "Responda pelo seu WhatsApp ou pela sua aba na caixa de entrada do CRM; lá você também religa o assistente.",
    ]
      .filter(Boolean)
      .join(" "),
    mensagemCliente: o.mensagemCliente ?? "",
    urgente: !o.respondeu,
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

/** O que a voz do consultor pode fazer nesta rodada. */
async function audiosDaRodada(
  r: Rodada,
  msgs: MensagemDaConversa[],
  abertas: MensagemDaConversa[],
  momento: Momento,
  completa: boolean,
): Promise<{ disponiveis: AudioId[]; cobrar: AudioId | null; proximosPassos: boolean }> {
  if (!vozLigada(r.chave) || !vozDoDono(r.dono.nome)) return { disponiveis: [], cobrar: null, proximosPassos: false };
  const vistas = msgs.filter((m) => !m.naoSaiu);
  const situacao = {
    momento,
    enviados: await audiosEnviados({ leadId: r.lead.id, telefone: r.chave }),
    rodadas: rodadasDoCliente(vistas.map((m) => m.entrada)),
    doCliente: abertas.map((m) => m.conteudo).join("\n"),
    tudoDele: vistas.filter((m) => m.entrada).map((m) => m.conteudo).join("\n"),
    nossas: vistas.filter((m) => !m.entrada).map((m) => m.conteudo),
    acabouDeOuvir: acabouDeOuvir(vistas, abertas[0]),
    orientacao: r.estado.orientacao,
    agora: new Date(),
  };
  const disponiveis = audiosDisponiveis(situacao);
  return {
    disponiveis,
    cobrar: audioACobrar(situacao, disponiveis, COBRA_COMO_FUNCIONA_NA),
    proximosPassos:
      completa && cabeProximosPassos(situacao) && !(await documentosJaAvisados(r.lead.id)),
  };
}

/** A última coisa que mandamos antes desta mensagem dele levou um áudio? */
function acabouDeOuvir(msgs: MensagemDaConversa[], primeiraAberta: MensagemDaConversa | undefined): boolean {
  const ate = primeiraAberta ? msgs.findIndex((m) => m.id === primeiraAberta.id) : msgs.length;
  for (let i = (ate < 0 ? msgs.length : ate) - 1; i >= 0 && !msgs[i]!.entrada; i--) {
    if (msgs[i]!.audio) return true;
  }
  return false;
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
  const documentos = await situacaoDocumentos(r.lead.id);
  const linkEnviado = msgs.some((m) => !m.entrada && m.conteudo.includes("/portal/"));
  const nossas = msgs.filter((m) => !m.entrada && !m.naoSaiu).map((m) => m.conteudo);
  const dele = abertas.map((m) => m.conteudo).join("\n");
  const pediu = querMandarDocumentos(dele) || aceitouOLink(nossas.at(-1), dele);
  const [{ bancos } = { bancos: 0 }] = await db
    .select({ bancos: sql<number>`count(*)::int` })
    .from(leadBancos)
    .where(eq(leadBancos.leadId, r.lead.id));
  const momento = momentoDoAtendimento({
    status: r.lead.status,
    bancos,
    algumDocumento: documentos.algumRecebido,
    documentosCompletos: documentos.completo,
  });
  const audios = await audiosDaRodada(r, msgs, abertas, momento, documentos.completo && documentos.algumRecebido);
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
    audios: audios.disponiveis,
    avisaQueChegouTudo: audios.proximosPassos,
  });
  const pedido = {
    momento,
    audios,
    podeCalar: audios.proximosPassos,
    doCliente: dele,
    contexto: ctx.texto,
    mensagens: paraIA(msgs, abertas),
    permitidos: ctx.permitidos,
    primeiroNome: r.lead.nome.split(/\s+/)[0] ?? "",
    anterior: [...msgs].reverse().find((m) => !m.entrada && !m.naoSaiu && !m.audio)?.conteudo ?? null,
    pediuDocumentos: pediu,
    // Quem pede para seguir recebe o link já, com o essencial na mesma mensagem.
    // Quem já tem o link ou já mandou documento não espera mais nada.
    faltaAntesDoLink: (resposta: string) =>
      linkEnviado || documentos.algumRecebido ? [] : faltaAntesDosDocumentos([...nossas, ...(pediu ? [resposta] : [])]),
  };
  let turno = await gerarTurno(pedido);
  if (turno.simularCreditoReais && !turno.parar) {
    const imovel = (r.lead.valorImovelCentavos ?? 0) / 100;
    if (valoresPorConferir(r.lead)) {
      return { turno: { ...turno, parar: "fora_da_base" as const, nota: "Quer ver parcelas, mas os valores do cadastro estão marcados para você conferir." }, documentos, linkEnviado, audios };
    }
    const tabela = tabelaDeParcelas(turno.simularCreditoReais, imovel, ctx.cfg);
    if (!tabela) {
      return { turno: { ...turno, parar: "condicao_especial" as const, nota: turno.nota || "Quer ver outro valor de crédito, fora do que dá para simular com este imóvel." }, documentos, linkEnviado, audios };
    }
    turno = await gerarTurno({
      ...pedido,
      contexto: `${ctx.texto}\n\n# Outro valor, que o cliente acabou de pedir\n${tabela.texto}\nUse esta tabela na resposta. simular_credito_reais agora é null.`,
      permitidos: {
        ...ctx.permitidos,
        reais: [...ctx.permitidos.reais, ...tabela.numeros.reais],
        percentuais: [...ctx.permitidos.percentuais, ...tabela.numeros.percentuais],
      },
    });
    if (turno.simularCreditoReais) throw new TextoRecusado("Pediu a mesma simulação duas vezes.");
  }
  return { turno, documentos, linkEnviado, audios };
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
  const { turno, linkEnviado } = r;

  // Enquanto gerava: ele respondeu, desligou, mudou a orientação, ou o cliente
  // escreveu mais (o webhook da mensagem nova responde as duas).
  const [agora, depois] = await Promise.all([estadoDaConversa(numero, chave), mensagensDaConversa(numero, chave)]);
  if (agora?.acao !== "ligado" || agora.em.getTime() !== estado.em.getTime()) return null;
  if (semResposta(depois).at(-1)?.id !== ultima.id) return null;

  let documentos = r.documentos;
  if (turno.naoDeclaraIr) {
    await registrarNaoDeclaraIr(lead.id, "titular");
    documentos = await situacaoDocumentos(lead.id);
  }
  // Documentação que ficou completa agora: o e-mail é o dela, uma vez por lead.
  const completou = async () =>
    documentos.completo && documentos.algumRecebido && (await avisarSeDocumentosCompletos(lead));

  if (turno.parar) {
    // O que ela sabia responder vai agora; o resto é com o consultor.
    const parte = turno.resposta
      ? await responderPeloProprioNumero({ numero, chave, texto: turno.resposta, clientId: idDaResposta(ultima.id), usuario: null })
      : null;
    await parar(numero, chave, turno.parar, {
      nota: turno.nota,
      mensagemCliente: doCliente,
      respondeuParte: parte?.ok === true,
    });
    return (await completou()) ? { preAnalise: lead.id } : null;
  }
  const docs = await textoDosDocumentos(lead.id, turno, documentos, linkEnviado);
  // Sobe o áudio antes de escrever: sem ele, a resposta sai só em texto.
  const audio = turno.audio ?? (r.audios.proximosPassos ? ("proximos_passos" as const) : null);
  const mediaId = audio ? await subirAudio(audio, "consultor", numero) : null;
  const inteiro = [turno.resposta, docs, audio === "proximos_passos" && !mediaId ? CHEGOU_TUDO : ""]
    .filter(Boolean)
    .join("\n\n");
  const partes =
    audio && mediaId ? partesComAudio(inteiro, audio, { versao: "consultor", comLink: !!docs }) : null;
  const texto = partes ? partes.antes : inteiro;
  if (!texto && !partes) {
    // Só tinha o áudio, e ele não subiu: quem responde é o consultor.
    if (turno.audio) return pausa("envio_falhou", "Era para sair um áudio seu, e o WhatsApp não aceitou o arquivo.");
    await marcarResolvida(numero, chave, null, true, ultima.em);
    return (await completou()) ? { preAnalise: lead.id } : null;
  }

  if (texto) {
    const env = await responderPeloProprioNumero({
      numero,
      chave,
      texto,
      clientId: idDaResposta(ultima.id),
      usuario: null,
    });
    if (!env.ok) {
      if (env.status !== 409) await pausa("envio_falhou", env.erro);
      return null;
    }
  }
  if (partes) {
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
        audio: partes.audio,
        mediaId: mediaId!,
        antes: async () => {
          await dormir(Math.min(AUDIOS[partes.audio].segundos.consultor * 1000, GRAVAR_MAX_MS));
          return segueLigado();
        },
      },
      clientId: idDaResposta(ultima.id, "audio"),
      usuario: null,
    });
    if (!voz.ok) {
      console.error("[assistente] áudio não saiu:", partes.audio, voz.status, voz.erro);
      if (!(await segueLigado())) return null;
      if (partes.audio === "proximos_passos") partes.depois = CHEGOU_TUDO;
      else if (!texto) return voz.status === 409 ? null : pausa("envio_falhou", voz.erro);
    }
    // A pergunta fecha a mensagem, a não ser que ele já tenha escrito de novo
    // (quem responde é a rodada da mensagem nova). O endereço vai sempre.
    if (partes.depois) {
      const nova = semResposta(await mensagensDaConversa(numero, chave)).length > 0;
      if (!nova || partes.audio === "confianca" || partes.audio === "proximos_passos") {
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
  }

  // Completou nesta rodada: daqui em diante é com ele, conferir e enviar aos
  // bancos. Religado com tudo já entregue, o assistente segue tirando dúvidas.
  if (await completou()) {
    await parar(numero, chave, "documentos_completos", { mensagemCliente: doCliente, respondeu: true });
    return { preAnalise: lead.id };
  }
  return null;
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
