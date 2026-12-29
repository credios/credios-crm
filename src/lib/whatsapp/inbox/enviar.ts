import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { interacoes, leads, parceiroConversas, whatsappAvulsas, whatsappConversas } from "../../../../db/schema";
import { avancarPasso, reagendarPorInteracao } from "@/lib/cadencia/engine";
import { db } from "@/lib/db";
import { erroSemDados } from "@/lib/parceiros/cadastro";
import { envioRecente, mensagemReconhecida, tarefaDaMensagem } from "@/lib/mensagens/envio";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { pausarAssistente } from "@/lib/whatsapp/assistente/estado";
import { AUDIO_ID, CONTEUDO_DO_AUDIO } from "@/lib/whatsapp/audios/roteiros";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";
import { enviarArquivoWhatsApp, enviarTextoWhatsApp, enviarVozWhatsApp } from "@/lib/whatsapp/meta";
import { removerMidiaAvulsa, removerMidiasAvulsas } from "@/lib/whatsapp/midia";
import { assumirConversaParceiro } from "@/lib/whatsapp/parceiros";

import { leadsDaChave, listarMensagens, type MensagemInbox } from "./consultas";
import { registrarEnvioNaFicha } from "./ficha";
import { NUMERO_PRINCIPAL } from "./numeros";
import { prepararAnexo, type AnexoPronto, type AnexoRecebido } from "./preparar-anexo";
import { destinoMeta, ehChaveValida, janelaAberta, marcadorDeAnexo, motivoFalhaEnvio } from "./regras";

// Resposta escrita pelo admin na caixa de entrada do WhatsApp, pelo número da
// Heloísa ou pelo dele mesmo (owner, 28/12/2026; ver `responderPeloProprioNumero`
// no fim). Número de outra pessoa é só leitura. Regras (owner, 04/12/2026):
//  1. Só dentro da janela de 24h do Meta (última mensagem do cliente).
//  2. Em conversa de lead, a resposta conta como contato do consultor
//     (CLAUDE.md §16): a Heloísa sai da conversa.
//  3. Vai texto, ou uma foto ou PDF com legenda opcional (28/12/2026). O arquivo
//     já está no armazenamento quando chega aqui (rota .../anexo).
//
// Ordem (revisão de 04/12): a Heloísa sai e a mensagem é gravada como
// "enviando" ANTES de ir ao Meta. Assim uma rodada da Heloísa em andamento vê o
// humano e desiste (sem resposta dupla), e o id do navegador é único no banco
// (pedido repetido nunca envia duas vezes). Se o Meta recusar, o registro sai.

export type ResultadoEnvio =
  | { ok: true; mensagem: MensagemInbox | null; leadId: string | null }
  | { ok: false; status: number; erro: string };

/**
 * Última mensagem do cliente nesse telefone (leads + número sem cadastro) e o
 * número exato de onde ela veio (wa_id) — é para ele que a resposta vai, como
 * a Heloísa faz.
 */
async function ultimaEntrada(
  chave: string,
  leadIds: string[],
  numero: string = NUMERO_PRINCIPAL,
): Promise<{ em: Date; waId: string | null } | null> {
  const [daAvulsa] = await db
    .select({ em: whatsappAvulsas.criadoEm, waId: whatsappAvulsas.telefone })
    .from(whatsappAvulsas)
    .where(
      and(
        eq(whatsappAvulsas.numero, numero),
        eq(whatsappAvulsas.chave, chave),
        eq(whatsappAvulsas.direcao, "recebida"),
      ),
    )
    .orderBy(desc(whatsappAvulsas.criadoEm))
    .limit(1);
  let maisRecente: { em: Date; waId: string | null } | null = daAvulsa ?? null;
  if (leadIds.length) {
    const [doLead] = await db
      .select({ em: interacoes.criadoEm, waId: sql<string | null>`${interacoes.metadata} ->> 'telefone'` })
      .from(interacoes)
      .where(
        and(
          inArray(interacoes.leadId, leadIds),
          eq(interacoes.tipo, "whatsapp_recebido"),
          sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
        ),
      )
      .orderBy(desc(interacoes.criadoEm))
      .limit(1);
    if (doLead && (!maisRecente || doLead.em > maisRecente.em)) maisRecente = doLead;
  }
  return maisRecente;
}

type EstadoDoPedido = "nenhum" | "enviando" | "enviada";

/** O que já existe com esse id do navegador (pedido repetido)? */
async function estadoDoPedido(leadIds: string[], clientId: string): Promise<EstadoDoPedido> {
  const [avulsa] = await db
    .select({ entrega: whatsappAvulsas.entrega })
    .from(whatsappAvulsas)
    .where(eq(whatsappAvulsas.clientId, clientId))
    .limit(1);
  if (avulsa) return avulsa.entrega === "enviando" ? "enviando" : "enviada";
  if (!leadIds.length) return "nenhum";
  const [doLead] = await db
    .select({ entrega: sql<string | null>`${interacoes.metadata} ->> 'entrega'` })
    .from(interacoes)
    .where(sql`${interacoes.metadata} ->> 'client_id' = ${clientId}`)
    .limit(1);
  if (!doLead) return "nenhum";
  return doLead.entrega === "enviando" ? "enviando" : "enviada";
}

/** A mensagem recém-gravada, no formato da tela. */
async function mensagemGravada(
  chave: string,
  leadIds: string[],
  id: string,
  numero: string = NUMERO_PRINCIPAL,
): Promise<MensagemInbox | null> {
  const { mensagens } = await listarMensagens(chave, leadIds, { limite: 10, numero });
  return mensagens.find((m) => m.id === id) ?? null;
}

const REPETIDO: ResultadoEnvio = {
  ok: false,
  status: 409,
  erro: "Essa mensagem ainda está sendo enviada. Espere alguns segundos.",
};

const JANELA_FECHADA: ResultadoEnvio = {
  ok: false,
  status: 409,
  erro: "Já passaram 24h da última mensagem do cliente: o WhatsApp só deixa responder quando ele escrever de novo.",
};

/** O último número exato desta conversa no número acompanhado, de qualquer lado. */
async function ultimoTelefone(chave: string, numero: string): Promise<string | null> {
  const [r] = await db
    .select({ telefone: whatsappAvulsas.telefone })
    .from(whatsappAvulsas)
    .where(and(eq(whatsappAvulsas.numero, numero), eq(whatsappAvulsas.chave, chave)))
    .orderBy(desc(whatsappAvulsas.criadoEm))
    .limit(1);
  return r?.telefone || null;
}

/** Texto, ou o arquivo com o texto de legenda. Sem o número, sai pelo da Heloísa. */
function mandar(destino: string, texto: string, anexo: AnexoPronto | null, de?: string) {
  return anexo
    ? enviarArquivoWhatsApp(destino, { bytes: anexo.bytes, mime: anexo.mime, nome: anexo.nome, legenda: texto }, de)
    : enviarTextoWhatsApp(destino, texto, de);
}

function midiaDoAnexo(a: AnexoPronto) {
  return { storagePath: a.storagePath, mime: a.mime, nome: a.nome };
}

/** Recusado antes de sair: o arquivo que a tela subiu não fica guardado à toa. */
async function recusarComAnexo(r: ResultadoEnvio, anexo: AnexoRecebido | null | undefined): Promise<ResultadoEnvio> {
  if (anexo) await removerMidiaAvulsa(anexo.caminho);
  return r;
}

export async function enviarRespostaManual(p: {
  chave: string;
  /** Com arquivo, é a legenda e pode vir vazio. */
  texto: string;
  anexo?: AnexoRecebido | null;
  clientId: string;
  usuario: { id: string; nome: string };
}): Promise<ResultadoEnvio> {
  if (!ehChaveValida(p.chave)) return { ok: false, status: 404, erro: "Conversa não encontrada." };

  const leadsDoNumero = await leadsDaChave(p.chave);
  const leadIds = leadsDoNumero.map((l) => l.id);
  const lead = leadsDoNumero[0] ?? null;

  const estado = await estadoDoPedido(leadIds, p.clientId);
  if (estado === "enviando") return REPETIDO;
  // Pedido repetido de algo que já saiu (rede caiu depois do envio): não manda de novo.
  if (estado === "enviada") return { ok: true, mensagem: null, leadId: lead?.id ?? null };

  const entrada = await ultimaEntrada(p.chave, leadIds);
  if (!entrada || !janelaAberta(entrada.em)) return recusarComAnexo(JANELA_FECHADA, p.anexo);
  // O número exato que escreveu; mensagem antiga (antes de guardarmos o wa_id) → o do lead.
  const destino = entrada.waId || destinoMeta(lead?.whatsapp);
  if (!destino) return recusarComAnexo({ ok: false, status: 404, erro: "Conversa não encontrada." }, p.anexo);
  // Antes de tirar a Heloísa: um arquivo que não serve não muda nada na conversa.
  const preparo = p.anexo ? await prepararAnexo(p.anexo) : null;
  if (preparo && "erro" in preparo) return { ok: false, ...preparo };
  const anexo = preparo?.anexo ?? null;

  // Conversa de parceiro: a Heloísa se cala antes de a resposta sair. A falha
  // não segura o envio, mas fica no log: ela pode falar junto.
  await assumirConversaParceiro(p.chave).catch((e) =>
    console.error("[whatsapp/inbox] a Heloísa segue ativa na conversa de parceiro:", erroSemDados(e)),
  );

  if (lead) {
    // 1) A Heloísa sai — `assumiu`: quem responde pelo próprio número da Credios
    //    assumiu o atendimento (vale também para Perfil A, em que mensagem
    //    enviada sozinha não a desliga); 2) grava "enviando" (id do navegador único).
    await cederVezAoHumano(lead.id, "contato_manual", { assumiu: true });
    const [criada] = await db
      .insert(interacoes)
      .values({
        leadId: lead.id,
        autorId: p.usuario.id,
        tipo: "whatsapp_enviado",
        // Na ficha (aba Conversa) só aparece o texto: o marcador diz que foi arquivo.
        conteudo: anexo ? marcadorDeAnexo(anexo.nome, p.texto) : p.texto,
        metadata: {
          canal: "whatsapp_ia",
          origem: "caixa_whatsapp",
          ...(anexo ? { midia: midiaDoAnexo(anexo) } : {}),
          client_id: p.clientId,
          entrega: "enviando",
          assumiu: true,
          // A pessoa já está falando com alguém da equipe neste mesmo número:
          // a Heloísa não precisa avisar que "o atendimento agora é com o
          // consultor" (respostaComConsultor só manda esse aviso uma vez).
          aviso_consultor_assumiu: true,
        } as never,
      })
      .onConflictDoNothing()
      .returning({ id: interacoes.id });
    if (!criada) return REPETIDO; // outro pedido com o mesmo id chegou junto

    const env = await mandar(destino, p.texto, anexo);
    if (!env.ok) {
      await db.delete(interacoes).where(eq(interacoes.id, criada.id));
      if (anexo) await removerMidiaAvulsa(anexo.storagePath);
      return { ok: false, status: 502, erro: motivoFalhaEnvio({ status: env.status, corpo: env.error }) };
    }
    // Saiu: guarda o wamid (status de entrega casa por ele). Se o "entregue" do
    // Meta chegou antes, não volta para "enviado".
    await db
      .update(interacoes)
      .set({
        metadata: sql`CASE WHEN ${interacoes.metadata} ->> 'entrega' = 'enviando'
          THEN (${interacoes.metadata} - 'entrega') ELSE ${interacoes.metadata} END
          || jsonb_build_object('wamid', ${env.id ?? null}::text)`,
      })
      .where(eq(interacoes.id, criada.id));

    // Mesmos efeitos de registrar um contato na ficha (api/leads/[id]/interacoes).
    // Falha aqui não desfaz o envio — a mensagem já saiu.
    try {
      const [atual] = await db
        .update(leads)
        .set({ ultimoContato: new Date() })
        .where(eq(leads.id, lead.id))
        .returning();
      await resolveSlaAlertsForLead(lead.id);
      // Era a mensagem pronta da tarefa: está feita. Outra coisa: mais 2 dias.
      const pronta = atual ? await mensagemReconhecida(anexo ? null : p.texto, atual.produto) : null;
      const repetida = pronta ? (await envioRecente(lead.id, pronta.id)) !== null : false;
      const tarefa = atual && pronta && !repetida ? await tarefaDaMensagem(atual, pronta.id) : null;
      const avancou = atual && tarefa ? await avancarPasso(atual, "executou") : false;
      if (!avancou) await reagendarPorInteracao(lead.id);
      if (pronta) {
        await db
          .update(interacoes)
          .set({
            metadata: sql`${interacoes.metadata} || jsonb_build_object('template_id', ${pronta.id}::text, 'template_nome', ${pronta.nome}::text, 'cadencia', ${avancou}::boolean)`,
          })
          .where(eq(interacoes.id, criada.id));
      }
    } catch (e) {
      console.error("[whatsapp/inbox] efeitos do contato falharam:", e);
    }
    await marcarLida(NUMERO_PRINCIPAL, p.chave).catch(() => {});
    return {
      ok: true,
      mensagem: await mensagemGravada(p.chave, leadIds, `i:${criada.id}`).catch(() => null),
      leadId: lead.id,
    };
  }

  return enviarAvulsa({ ...p, anexo, numero: NUMERO_PRINCIPAL, destino });
}

/** O áudio com a voz do Gabriel (src/lib/whatsapp/audios), já no Meta. */
export type Voz = {
  mediaId: string;
  /** Roda com o áudio já registrado e antes de ele sair. False = desiste e apaga o registro. */
  antes?: () => Promise<boolean>;
};

/**
 * Envia e grava em `whatsapp_avulsas` (número sem cadastro no da Heloísa, ou
 * qualquer conversa no número de quem responde). "enviando" antes do Meta; o
 * Meta recusou, o registro sai.
 */
async function enviarAvulsa(p: {
  numero: string;
  chave: string;
  destino: string;
  texto: string;
  anexo: AnexoPronto | null;
  /** O áudio pronto, no lugar do texto. */
  voz?: Voz;
  clientId: string;
  /** Null: quem escreveu foi o assistente ligado pelo dono (assistente/responder.ts). */
  usuario: { id: string } | null;
}): Promise<ResultadoEnvio> {
  const [criada] = await db
    .insert(whatsappAvulsas)
    .values({
      numero: p.numero,
      chave: p.chave,
      telefone: p.destino,
      direcao: "enviada",
      conteudo: p.voz ? CONTEUDO_DO_AUDIO : p.texto || null,
      midia: p.voz ? { audio: AUDIO_ID } : p.anexo ? midiaDoAnexo(p.anexo) : null,
      autorId: p.usuario?.id ?? null,
      clientId: p.clientId,
      entrega: "enviando",
    })
    .onConflictDoNothing()
    .returning({ id: whatsappAvulsas.id });
  if (!criada) return REPETIDO;

  const de = p.numero === NUMERO_PRINCIPAL ? undefined : p.numero;
  if (p.voz?.antes && !(await p.voz.antes().catch(() => false))) {
    await db.delete(whatsappAvulsas).where(eq(whatsappAvulsas.id, criada.id));
    return { ok: false, status: 409, erro: "O áudio não foi enviado: a conversa mudou antes." };
  }
  const env = p.voz
    ? await enviarVozWhatsApp(p.destino, p.voz.mediaId, de)
    : await mandar(p.destino, p.texto, p.anexo, de);
  if (!env.ok) {
    await db.delete(whatsappAvulsas).where(eq(whatsappAvulsas.id, criada.id));
    if (p.anexo) await removerMidiaAvulsa(p.anexo.storagePath);
    return { ok: false, status: 502, erro: motivoFalhaEnvio({ status: env.status, corpo: env.error }) };
  }
  await db
    .update(whatsappAvulsas)
    .set({
      wamid: env.id ?? null,
      entrega: sql`CASE WHEN ${whatsappAvulsas.entrega} = 'enviando' THEN NULL ELSE ${whatsappAvulsas.entrega} END`,
    })
    .where(eq(whatsappAvulsas.id, criada.id));
  // O assistente respondeu: para o dono do número, a mensagem do cliente segue não lida.
  if (p.usuario) await marcarLida(p.numero, p.chave).catch(() => {});
  return {
    ok: true,
    mensagem: await mensagemGravada(p.chave, [], `a:${criada.id}`, p.numero).catch(() => null),
    leadId: null,
  };
}

/**
 * Resposta pelo número de quem está usando (o de trabalho dele, em
 * coexistência): sai como se fosse do celular. A rota confere que o número é
 * dele (`numeroParaEnviar`). O Meta não manda cópia do que sai pela API, então
 * o registro do dia na ficha é feito aqui, igual ao que ele manda pelo celular:
 * conta como contato do consultor, e a Heloísa sai da conversa.
 */
export async function responderPeloProprioNumero(p: {
  numero: string;
  chave: string;
  /** Com arquivo, é a legenda e pode vir vazio. */
  texto: string;
  anexo?: AnexoRecebido | null;
  voz?: Voz;
  clientId: string;
  usuario: { id: string } | null;
  /**
   * Primeira mensagem, ao ligar o assistente. Sem nenhuma mensagem do cliente
   * no CRM (ele respondeu antes de o número ser conectado, ou nunca), não
   * sabemos se a janela está aberta: quem decide é o Meta.
   */
  abertura?: { whatsappDoLead: string | null };
}): Promise<ResultadoEnvio> {
  if (!ehChaveValida(p.chave)) return { ok: false, status: 404, erro: "Conversa não encontrada." };
  const estado = await estadoDoPedido([], p.clientId);
  if (estado === "enviando") return REPETIDO;
  if (estado === "enviada") return { ok: true, mensagem: null, leadId: null };

  const entrada = await ultimaEntrada(p.chave, [], p.numero);
  if (entrada ? !janelaAberta(entrada.em) : !p.abertura) return recusarComAnexo(JANELA_FECHADA, p.anexo);
  const destino =
    entrada?.waId ||
    (p.abertura ? (await ultimoTelefone(p.chave, p.numero)) || destinoMeta(p.abertura.whatsappDoLead) : null);
  if (!destino) return recusarComAnexo({ ok: false, status: 404, erro: "Conversa não encontrada." }, p.anexo);
  const preparo = p.anexo ? await prepararAnexo(p.anexo) : null;
  if (preparo && "erro" in preparo) return { ok: false, ...preparo };
  const anexo = preparo?.anexo ?? null;

  // Ele mesmo respondeu: o assistente sai ANTES do envio, para uma resposta em
  // preparo desistir.
  if (p.usuario && !p.abertura) {
    await pausarAssistente(p.numero, p.chave, "voce_respondeu").catch((e) =>
      console.error("[assistente] pausa pela tela falhou:", e),
    );
  }
  const r = await enviarAvulsa({ ...p, anexo, destino });
  // Legenda de arquivo não é mensagem pronta (igual ao que ele manda pelo celular).
  if (r.ok) await registrarEnvioNaFicha(p.numero, p.chave, anexo || p.voz ? null : p.texto);
  return r;
}

/** Marca a conversa como lida agora (zera as não lidas). */
export async function marcarLida(numero: string, chave: string): Promise<void> {
  if (!ehChaveValida(chave)) return;
  // Relógio do banco (o mesmo das mensagens): uma mensagem gravada um instante
  // antes não fica "não lida" por diferença de relógio.
  const agora = sql`now()`;
  await db
    .insert(whatsappConversas)
    .values({ numero, chave, lidaEm: agora, updatedAt: agora })
    .onConflictDoUpdate({
      target: [whatsappConversas.numero, whatsappConversas.chave],
      set: { lidaEm: agora, updatedAt: agora },
    });
}

/**
 * "Resolvida": a conversa sai de "Esperando resposta" sem precisar responder
 * (ex.: "ok, obrigado"). Mensagem nova do cliente faz voltar a esperar.
 */
export async function marcarResolvida(
  numero: string,
  chave: string,
  /** Null: o assistente viu que a mensagem não pede resposta (e ela segue não lida). */
  usuarioId: string | null,
  resolvida: boolean,
  /** A última mensagem que a pessoa viu. Sem ela, vale agora. */
  ate?: Date,
): Promise<void> {
  if (!ehChaveValida(chave)) return;
  const agora = sql`now()`;
  // +1 ms: o banco guarda microssegundos, que a data do JavaScript perde.
  const valores = resolvida
    ? { resolvidaEm: ate ? new Date(ate.getTime() + 1) : agora, resolvidaPor: usuarioId, ...(usuarioId ? { lidaEm: agora } : {}), updatedAt: agora }
    : { resolvidaEm: null, resolvidaPor: null, updatedAt: agora };
  await db
    .insert(whatsappConversas)
    .values({ numero, chave, ...valores })
    .onConflictDoUpdate({ target: [whatsappConversas.numero, whatsappConversas.chave], set: valores });
}

/**
 * Arquivar: a conversa sai da lista principal (vai para "Arquivadas") e deixa
 * de contar em "Esperando" — até o cliente escrever de novo, quando volta
 * sozinha (como no WhatsApp). Arquivar também marca como lida.
 */
export async function marcarArquivada(numero: string, chave: string, arquivar: boolean): Promise<void> {
  if (!ehChaveValida(chave)) return;
  const agora = sql`now()`;
  const valores = arquivar
    ? { arquivadaEm: agora, lidaEm: agora, updatedAt: agora }
    : { arquivadaEm: null, updatedAt: agora };
  await db
    .insert(whatsappConversas)
    .values({ numero, chave, ...valores })
    .onConflictDoUpdate({ target: [whatsappConversas.numero, whatsappConversas.chave], set: valores });
}

/**
 * Excluir da caixa de entrada. Grava o corte (só o que vier depois aparece) e
 * apaga de vez as mensagens anteriores de número sem cadastro e dos números
 * acompanhados, com os arquivos. Mensagens de lead NÃO são apagadas: continuam
 * na ficha do lead (aba Conversa) e no histórico que a Heloísa usa — só somem
 * da caixa. Se a pessoa escrever de novo, a conversa volta só com o que é novo.
 * Na conversa de parceiro, os dados que a Heloísa coletou também saem.
 */
export async function excluirConversa(numero: string, chave: string): Promise<{ apagadas: number }> {
  if (!ehChaveValida(chave)) return { apagadas: 0 };
  const { apagadas, arquivos } = await db.transaction(async (tx) => {
    // Um relógio só para o corte e para o que é apagado (now() é o mesmo na transação).
    const agora = sql`now()`;
    const valores = {
      excluidaEm: agora,
      arquivadaEm: null,
      resolvidaEm: null,
      resolvidaPor: null,
      lidaEm: agora,
      updatedAt: agora,
    };
    await tx
      .insert(whatsappConversas)
      .values({ numero, chave, ...valores })
      .onConflictDoUpdate({ target: [whatsappConversas.numero, whatsappConversas.chave], set: valores });
    const removidas = await tx
      .delete(whatsappAvulsas)
      .where(
        and(
          eq(whatsappAvulsas.numero, numero),
          eq(whatsappAvulsas.chave, chave),
          sql`${whatsappAvulsas.criadoEm} <= now()`,
        ),
      )
      .returning({ midia: whatsappAvulsas.midia });
    // O que a Heloísa coletou nela (CPF, CNPJ, e-mail) vai junto. O cadastro do
    // parceiro, se já existe, fica; o "pare" fica em contatos_bloqueados.
    if (numero === NUMERO_PRINCIPAL) {
      await tx.delete(parceiroConversas).where(eq(parceiroConversas.chave, chave));
    }
    return {
      apagadas: removidas.length,
      arquivos: removidas.flatMap((r) => (r.midia?.storagePath ? [r.midia.storagePath] : [])),
    };
  });
  if (arquivos.length) await removerMidiasAvulsas(arquivos);
  return { apagadas };
}
