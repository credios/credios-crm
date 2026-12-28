import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { whatsappAvulsas, whatsappConversas } from "../../../../db/schema";
import { db } from "@/lib/db";
import { pausarAssistente } from "@/lib/whatsapp/assistente/estado";
import { enviarTextoWhatsApp } from "@/lib/whatsapp/meta";
import { midiaGuardavel, removerMidiaAvulsa, salvarMidiaAvulsa } from "@/lib/whatsapp/midia";
import type { MidiaRecebida } from "@/lib/whatsapp/responder";

import { registrarEnvioNaFicha } from "./ficha";
import { NUMERO_PRINCIPAL } from "./numeros";
import { AUTO_RESPOSTA_INTERVALO_MS, chaveWhatsapp, podeResponderAutomatico } from "./regras";

// Mensagens que não vão para a timeline do lead (caixa de entrada do WhatsApp):
//  - no número da Heloísa, as de números SEM cadastro. Antes elas só iam para o
//    log da Vercel: a Heloísa respondia "faça a simulação" a cada mensagem e
//    ninguém da equipe via a conversa;
//  - nos números acompanhados (ex.: o do Rodrigo), todas: as recebidas e as que
//    ele manda pelo celular. Daqui nada é enviado por esses números; o dono
//    responde pelo dele na caixa de entrada (enviar.ts), ele mesmo ou, nas
//    conversas que ele ligar, o assistente (assistente/responder.ts).

type Entrada = {
  telefone: string;
  wamid?: string;
  texto: string;
  eraAudio?: boolean;
  midia?: MidiaRecebida;
  nomePerfil?: string | null;
};

export type EntradaAvulsa = Entrada;

/** Texto da mensagem na tela (a foto/PDF salvo aparece como arquivo). */
function conteudoAvulsa(e: Entrada, arquivoSalvo: boolean): string | null {
  const legenda = e.midia?.legenda?.trim() || null;
  if (e.midia) {
    if (arquivoSalvo) return legenda;
    switch (e.midia.tipo) {
      case "image":
        return `📷 Foto que não deu para guardar${legenda ? `: ${legenda}` : ""}`;
      case "document":
        return `📄 Arquivo${e.midia.nomeArquivo ? ` ${e.midia.nomeArquivo}` : ""} que não deu para guardar${legenda ? `: ${legenda}` : ""}`;
      case "video":
        return `🎬 Vídeo (abra no celular para ver)${legenda ? `: ${legenda}` : ""}`;
      case "sticker":
        return "Figurinha";
    }
  }
  const texto = e.texto.trim();
  if (e.eraAudio) return texto ? `🎤 ${texto}` : "🎤 Áudio (não deu para transcrever)";
  return texto || null;
}

/**
 * Grava uma mensagem (recebida, ou enviada pelo celular do consultor no número
 * acompanhado). `nova: false` = reentrega do Meta (mesmo wamid) ou nada para
 * guardar — nada mais deve acontecer (nem resposta automática).
 */
async function gravar(
  e: Entrada,
  o: { numero: string; direcao: "recebida" | "enviada"; ecoada: boolean },
): Promise<{ nova: boolean; chave: string; id?: string } | null> {
  const chave = chaveWhatsapp(e.telefone);
  if (!chave) return null;

  // Reentrega: checa antes de baixar o arquivo de novo.
  if (e.wamid) {
    const [ja] = await db
      .select({ id: whatsappAvulsas.id })
      .from(whatsappAvulsas)
      .where(eq(whatsappAvulsas.wamid, e.wamid))
      .limit(1);
    if (ja) return { nova: false, chave };
  }

  let salvo: { storagePath: string; mime: string } | null = null;
  if (e.midia && (e.midia.tipo === "image" || e.midia.tipo === "document")) {
    if (!e.midia.mime || midiaGuardavel(e.midia.mime)) {
      salvo = await salvarMidiaAvulsa(`${o.numero}/${chave}`, e.midia.id).catch((err) => {
        console.error("[whatsapp/avulsa] salvar mídia falhou:", err);
        return null;
      });
    }
  }

  const conteudo = conteudoAvulsa(e, !!salvo);
  if (!conteudo && !salvo) return { nova: false, chave };

  const rows = await db
    .insert(whatsappAvulsas)
    .values({
      numero: o.numero,
      chave,
      telefone: e.telefone.replace(/[^0-9]/g, ""),
      direcao: o.direcao,
      ecoada: o.ecoada,
      conteudo,
      nomePerfil: e.nomePerfil?.trim().slice(0, 200) || null,
      wamid: e.wamid ?? null,
      midia: salvo
        ? { storagePath: salvo.storagePath, mime: salvo.mime, nome: e.midia?.nomeArquivo ?? null }
        : null,
    })
    // Dois webhooks com o mesmo wamid ao mesmo tempo: só um grava.
    .onConflictDoNothing()
    .returning({ id: whatsappAvulsas.id });

  if (rows.length === 0) {
    if (salvo) await removerMidiaAvulsa(salvo.storagePath);
    return { nova: false, chave };
  }
  return { nova: true, chave, id: rows[0]!.id };
}

/** Mensagem de número sem cadastro no número da Heloísa. */
export async function registrarAvulsaRecebida(e: EntradaAvulsa): Promise<{ nova: boolean; chave: string } | null> {
  return gravar(e, { numero: NUMERO_PRINCIPAL, direcao: "recebida", ecoada: false });
}

/** O que o webhook tira de um evento de número acompanhado. */
export type AcompanhadaWebhook = {
  numero: string;
  /** recebida (cliente) · enviada (consultor, pelo celular) · edicao · apagada */
  direcao: "recebida" | "enviada" | "edicao" | "apagada";
  /** O cliente (de quem veio, ou para quem o consultor mandou). */
  telefone: string;
  /** Da própria mensagem; em edição/apagada, o da mensagem original. */
  wamid?: string;
  text: string;
  audioId?: string;
  midia?: MidiaRecebida;
  nomePerfil?: string;
};

/**
 * Número acompanhado (somente leitura): grava a mensagem recebida ou a cópia do
 * que o consultor mandou pelo celular; aplica edição e "apagada para todos".
 * O que ele manda também soma no registro do dia na ficha do lead (ficha.ts) e
 * tira o assistente da conversa. Devolve a mensagem nova do cliente, para o
 * assistente ver se a conversa está ligada (assistente/responder.ts).
 */
export async function registrarAcompanhada(
  m: AcompanhadaWebhook & { texto: string; eraAudio: boolean },
): Promise<{ id: string; chave: string } | null> {
  if (m.direcao === "edicao" || m.direcao === "apagada") {
    if (!m.wamid) return null;
    const conteudo =
      m.direcao === "apagada" ? "🚫 Mensagem apagada" : m.texto.trim() ? `${m.texto.trim()} (editada)` : null;
    if (!conteudo) return null;
    await db
      .update(whatsappAvulsas)
      .set(m.direcao === "apagada" ? { conteudo, midia: null } : { conteudo })
      .where(and(eq(whatsappAvulsas.numero, m.numero), eq(whatsappAvulsas.wamid, m.wamid)));
    return null;
  }
  const r = await gravar(
    { telefone: m.telefone, wamid: m.wamid, texto: m.texto, eraAudio: m.eraAudio, midia: m.midia, nomePerfil: m.nomePerfil },
    { numero: m.numero, direcao: m.direcao, ecoada: m.direcao === "enviada" },
  );
  // Reentrega do Meta (mesmo wamid) não soma de novo.
  if (m.direcao === "enviada" && r?.nova) {
    await pausarAssistente(m.numero, r.chave, "voce_respondeu").catch((e) =>
      console.error("[assistente] pausa pelo celular falhou:", e),
    );
    // Áudio transcrito e legenda de arquivo não são mensagem pronta.
    await registrarEnvioNaFicha(m.numero, r.chave, m.eraAudio || m.midia ? null : m.texto);
  }
  return m.direcao === "recebida" && r?.nova && r.id ? { id: r.id, chave: r.chave } : null;
}

/**
 * Resposta automática da Heloísa a número sem cadastro ("não localizei seu
 * cadastro, faça a simulação"): no máximo uma a cada 24h por número e nunca
 * quando alguém da equipe respondeu esse número nos últimos 7 dias. Antes saía
 * a cada mensagem — quem mandava três recebia o mesmo texto três vezes.
 */
export async function responderNaoIdentificadoSePreciso(
  telefone: string,
  chave: string,
  texto: string,
): Promise<void> {
  const [equipe] = await db
    .select({ em: whatsappAvulsas.criadoEm })
    .from(whatsappAvulsas)
    .where(
      and(
        eq(whatsappAvulsas.numero, NUMERO_PRINCIPAL),
        eq(whatsappAvulsas.chave, chave),
        eq(whatsappAvulsas.direcao, "enviada"),
        eq(whatsappAvulsas.automatica, false),
      ),
    )
    .orderBy(desc(whatsappAvulsas.criadoEm))
    .limit(1);
  if (!podeResponderAutomatico({ autoRespostaEm: null, ultimaRespostaEquipeEm: equipe?.em ?? null })) {
    return;
  }

  // Reserva atômica: dois webhooks do mesmo número ao mesmo tempo (o Meta manda
  // um por mensagem) → só um passa daqui.
  const limite = new Date(Date.now() - AUTO_RESPOSTA_INTERVALO_MS).toISOString();
  const reservou = await db.execute<{ chave: string }>(sql`
    INSERT INTO public.whatsapp_conversas (numero, chave, auto_resposta_em, updated_at)
    VALUES (${NUMERO_PRINCIPAL}, ${chave}, now(), now())
    ON CONFLICT (numero, chave) DO UPDATE
      SET auto_resposta_em = now(), updated_at = now()
      WHERE public.whatsapp_conversas.auto_resposta_em IS NULL
         OR public.whatsapp_conversas.auto_resposta_em < ${limite}::timestamptz
    RETURNING chave
  `);
  if ((reservou as unknown as unknown[]).length === 0) return;

  const env = await enviarTextoWhatsApp(telefone, texto);
  if (!env.ok) {
    // Não saiu: libera para a próxima mensagem tentar de novo.
    await db
      .update(whatsappConversas)
      .set({ autoRespostaEm: null, updatedAt: new Date() })
      .where(and(eq(whatsappConversas.numero, NUMERO_PRINCIPAL), eq(whatsappConversas.chave, chave)))
      .catch(() => {});
  }
  await db.insert(whatsappAvulsas).values({
    numero: NUMERO_PRINCIPAL,
    chave,
    telefone: telefone.replace(/[^0-9]/g, ""),
    direcao: "enviada",
    conteudo: texto,
    automatica: true,
    wamid: env.id ?? null,
    entrega: env.ok ? null : "failed",
    entregaErro: env.ok ? null : `envio ${env.status}`,
  });
}

const ORDEM_ENTREGA: Record<string, number> = { delivered: 1, read: 2, played: 3 };

/**
 * Status de entrega do Meta (delivered/read/failed) de mensagem enviada pelo
 * número da Heloísa a número sem cadastro. Retorna true se o wamid é daqui.
 * Nunca rebaixa "lido" para "entregue" (o Meta pode mandar fora de ordem).
 */
export async function registrarEntregaAvulsa(
  wamid: string,
  status: "delivered" | "read" | "played" | "failed",
  erro?: string,
): Promise<boolean> {
  const [m] = await db
    .select({ id: whatsappAvulsas.id, entrega: whatsappAvulsas.entrega })
    .from(whatsappAvulsas)
    .where(eq(whatsappAvulsas.wamid, wamid))
    .limit(1);
  if (!m) return false;
  const atual = m.entrega ? (ORDEM_ENTREGA[m.entrega] ?? 0) : 0;
  const nova = ORDEM_ENTREGA[status] ?? 0;
  if (status !== "failed" && (m.entrega === "failed" || atual >= nova)) return true;
  await db
    .update(whatsappAvulsas)
    .set({ entrega: status, entregaErro: status === "failed" ? (erro ?? null) : null })
    .where(eq(whatsappAvulsas.id, m.id));
  return true;
}
