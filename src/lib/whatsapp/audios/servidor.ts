import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import { and, eq, sql } from "drizzle-orm";

import { interacoes } from "../../../../db/schema";
import { db } from "@/lib/db";
import { chaveLigadaPara } from "@/lib/whatsapp/chaves";
import { enviarVozWhatsApp, subirMidiaWhatsApp } from "@/lib/whatsapp/meta";

import { ARQUIVO_DO_AUDIO, AUDIO_ID, CONTEUDO_DO_AUDIO } from "./roteiros";

/**
 * Áudio com a voz do Gabriel. Ligado para todos desde 28/12/2026 (owner).
 * AUDIOS_VOZ=off desliga; uma lista de telefones limita a esses números.
 */
export function vozLigada(telefone: string): boolean {
  const v = (process.env.AUDIOS_VOZ ?? "").trim();
  return !v || chaveLigadaPara(v, telefone);
}

/** Manda a mensagem de voz pelo número da Heloísa e guarda na conversa do lead. */
export async function enviarAudioDaHeloisa(leadId: string, telefone: string, mediaId: string): Promise<boolean> {
  const env = await enviarVozWhatsApp(telefone, mediaId);
  if (!env.ok) {
    console.error("[audios] não saiu:", env.status, env.error);
    return false;
  }
  await db.insert(interacoes).values({
    leadId,
    autorId: null,
    tipo: "whatsapp_enviado",
    conteudo: CONTEUDO_DO_AUDIO,
    metadata: { canal: "whatsapp_ia", automatico: true, audio: AUDIO_ID, wamid: env.id ?? null } as never,
  });
  return true;
}

export function bytesDoAudio(): Promise<Buffer> {
  return readFile(path.join(process.cwd(), "assets/audios", ARQUIVO_DO_AUDIO));
}

/**
 * Sobe o áudio ao Meta ANTES de escrever ao cliente: se não der, a conversa sai
 * só em texto e ninguém fica esperando um áudio que não vem.
 */
export async function subirAudio(de?: string): Promise<string | null> {
  try {
    const bytes = await bytesDoAudio();
    const r = await subirMidiaWhatsApp({ bytes, mime: "audio/ogg", nome: ARQUIVO_DO_AUDIO }, de);
    return r.ok ? r.mediaId : null;
  } catch (e) {
    console.error("[audios] não deu para preparar:", e);
    return null;
  }
}

/** Tudo o que ele escreveu (ou falou) para a Heloísa. */
export async function textosDoCliente(leadId: string): Promise<string> {
  const rows = await db
    .select({ conteudo: interacoes.conteudo })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_recebido"),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
      ),
    );
  return rows.map((r) => r.conteudo ?? "").join("\n");
}

/** Este cliente já recebeu áudio nosso (deste ou dos retirados), por qualquer número? */
export async function jaMandouAudio(p: { leadId: string; telefone?: string | null }): Promise<boolean> {
  const chave = (p.telefone ?? "").replace(/\D/g, "").slice(-8);
  const rows = (await db.execute(sql`
    SELECT 1 FROM public.interacoes
    WHERE lead_id = ${p.leadId}::uuid AND tipo = 'whatsapp_enviado'
      AND (metadata ->> 'canal') = 'whatsapp_ia'
      AND metadata ->> 'audio' IS NOT NULL
      AND coalesce(metadata ->> 'entrega', '') <> 'failed'
    UNION ALL
    SELECT 1 FROM public.whatsapp_avulsas
    WHERE chave = ${chave} AND direcao = 'enviada'
      AND midia ->> 'audio' IS NOT NULL
      AND coalesce(entrega, '') <> 'failed'
    LIMIT 1
  `)) as unknown as unknown[];
  return rows.length > 0;
}
