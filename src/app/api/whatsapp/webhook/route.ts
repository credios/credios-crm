import crypto from "node:crypto";

import { ehNumeroDaEquipe } from "@/lib/notifications/aviso-lead-consultor";
import { after, NextResponse, type NextRequest } from "next/server";

import { enviarTextoWhatsApp, marcarLidaEDigitando } from "@/lib/whatsapp/meta";
import {
  msgNaoIdentificado,
  processarConversa,
  registrarEntrada,
  registrarEntregaStatus,
  registrarFalhaEntrega,
  type EntradaRegistrada,
  type EntradaWhatsApp,
  type MidiaRecebida,
} from "@/lib/whatsapp/responder";
import { transcreverAudioWhatsapp } from "@/lib/whatsapp/transcrever";

// Espera antes de responder, pra juntar mensagens seguidas do cliente numa
// resposta só (antes: 426 respostas atropeladas, uma por mensagem). O cliente
// vê "digitando…" nesse meio-tempo.
const ESPERA_AGRUPAR_MS = 8_000;
// Cabe a espera (8s) + eventual espera pela rodada anterior (até 75s) +
// transcrição + IA (com retries) + agenda/e-mails + envio.
export const maxDuration = 120;

/**
 * Webhook do WhatsApp (Meta Cloud API) — Objetivo 3, arquitetura direta.
 *
 * GET  → verificação do webhook (handshake do Meta).
 * POST → mensagens entrantes do cliente → Heloísa responde via Meta.
 *
 * O número automático da Credios aponta o webhook pra cá. Sem Kommo no caminho:
 * o cérebro identifica o lead no nosso CRM, qualifica e responde direto pelo Meta.
 */

// Tipos mínimos do payload do Meta (evita `any`).
type MetaMessage = {
  from?: string;
  id?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string }; // resposta de botão de template
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  audio?: { id?: string; mime_type?: string }; // nota de voz / áudio
  image?: { id?: string; mime_type?: string; caption?: string };
  document?: { id?: string; mime_type?: string; caption?: string; filename?: string };
  video?: { id?: string; mime_type?: string; caption?: string };
  sticker?: { id?: string; mime_type?: string };
  location?: { name?: string; address?: string };
};
type MetaStatus = {
  id?: string;
  status?: string; // sent | delivered | read | failed
  recipient_id?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
};
type MetaChange = { value?: { messages?: MetaMessage[]; statuses?: MetaStatus[] } };
type MetaEntry = { changes?: MetaChange[] };
type MetaPayload = { entry?: MetaEntry[] };

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(challenge ?? "", { status: 200 });
  }
  return new NextResponse("forbidden", { status: 403 });
}

export async function POST(request: NextRequest) {
  const raw = await request.text();

  // Verifica a assinatura do Meta (X-Hub-Signature-256). Sem o app secret o
  // endpoint fica FAIL-OPEN (qualquer POST forja mensagem de cliente) — loga
  // erro alto a cada request até o secret ser configurado na Vercel. Não
  // bloqueamos pra não derrubar o bot, mas isto precisa aparecer nos logs.
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret && process.env.NODE_ENV === "production") {
    console.error(
      "[whatsapp] ⚠️ WHATSAPP_APP_SECRET AUSENTE — webhook aceitando POSTs sem assinatura. Configure o App Secret (Meta → App settings → Basic) na Vercel.",
    );
  }
  if (appSecret) {
    const sig = request.headers.get("x-hub-signature-256") ?? "";
    const expected =
      "sha256=" + crypto.createHmac("sha256", appSecret).update(raw).digest("hex");
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      console.warn("[whatsapp] assinatura inválida");
      return new NextResponse("invalid signature", { status: 401 });
    }
  }

  let body: MetaPayload;
  try {
    body = JSON.parse(raw) as MetaPayload;
  } catch {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  // Extrai mensagens entrantes: texto, resposta de botão, áudio (transcrito no
  // after()), foto/PDF (vão pros documentos do lead e a Heloísa lê), vídeo e
  // figurinha (viram aviso em texto). Reação a mensagem e eventos de sistema
  // são ignorados — não pedem resposta.
  const mensagens: { from: string; wamid?: string; text: string; audioId?: string; midia?: MidiaRecebida }[] = [];
  const statusEntrega: {
    wamid: string;
    status: "delivered" | "read" | "failed";
    to?: string;
    erro?: string;
  }[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const m of change.value?.messages ?? []) {
        if (!m.from) {
          // Usuário com username do WhatsApp sem telefone no payload (BSUID):
          // ainda não dá pra achar o lead — fica visível no log.
          console.warn("[whatsapp] mensagem sem telefone (só BSUID) — ignorada:", m.id);
          continue;
        }
        let text = "";
        let audioId: string | undefined;
        let midia: MidiaRecebida | undefined;
        if (m.type === "text") text = m.text?.body ?? "";
        else if (m.type === "button") text = m.button?.text ?? m.button?.payload ?? "";
        else if (m.type === "interactive")
          text = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
        else if (m.type === "audio") audioId = m.audio?.id;
        else if (m.type === "image" && m.image?.id)
          midia = { id: m.image.id, tipo: "image", mime: m.image.mime_type, legenda: m.image.caption };
        else if (m.type === "document" && m.document?.id)
          midia = {
            id: m.document.id,
            tipo: "document",
            mime: m.document.mime_type,
            nomeArquivo: m.document.filename,
            legenda: m.document.caption,
          };
        else if (m.type === "video" && m.video?.id)
          midia = { id: m.video.id, tipo: "video", mime: m.video.mime_type, legenda: m.video.caption };
        else if (m.type === "sticker" && m.sticker?.id)
          midia = { id: m.sticker.id, tipo: "sticker", mime: m.sticker.mime_type };
        else if (m.type === "location")
          text = `📍 [o cliente enviou uma localização${m.location?.address ? `: ${m.location.address}` : ""}]`;
        else continue; // reaction, system, unsupported…
        mensagens.push({ from: m.from, wamid: m.id, text, audioId, midia });
      }
      // Status de ENTREGA do Meta. Rastreamos delivered/read/failed (o 'sent' já
      // sabemos do envio). 'failed' carrega o motivo (ex.: 131026 = nº inválido).
      for (const s of change.value?.statuses ?? []) {
        if (!s.id || !s.status) continue;
        if (s.status === "delivered" || s.status === "read" || s.status === "failed") {
          const err = s.errors?.[0];
          const erro =
            s.status === "failed"
              ? [err?.code, err?.title].filter(Boolean).join(" — ") +
                (err?.error_data?.details ? ` (${err.error_data.details})` : "")
              : undefined;
          statusEntrega.push({ wamid: s.id, status: s.status, to: s.recipient_id, erro });
        }
      }
    }
  }

  // Ack rápido (<5s, senão o Meta re-envia). Processamento pesado no after():
  // 1) registra cada mensagem na hora (+ "digitando…"); 2) espera pra juntar
  // mensagens seguidas; 3) responde uma vez por lead, a partir da última — se
  // outra chegar nesse meio-tempo (em outro webhook), quem responde é ela.
  after(async () => {
    const ultimaPorTelefone = new Map<string, EntradaRegistrada>();
    for (const msg of mensagens) {
      try {
        if (msg.wamid) void marcarLidaEDigitando(msg.wamid);
        const texto = msg.audioId ? await transcreverAudioWhatsapp(msg.audioId) : msg.text;
        console.log(
          "[whatsapp] recebido de",
          msg.from,
          msg.audioId ? "| (áudio) " : msg.midia ? `| (${msg.midia.tipo}) ` : "| texto:",
          texto.slice(0, 200),
        );
        const entrada: EntradaWhatsApp = {
          texto,
          wamid: msg.wamid,
          eraAudio: !!msg.audioId,
          midia: msg.midia,
        };
        const r = await registrarEntrada(msg.from, entrada);
        if (r.tipo === "sem_lead") {
          // Consultor respondendo ao aviso de lead não é cliente: silêncio.
          if (!(await ehNumeroDaEquipe(msg.from))) {
            await enviarTextoWhatsApp(msg.from, msgNaoIdentificado());
          }
        } else if (r.tipo === "registrada") {
          ultimaPorTelefone.set(msg.from, { leadId: r.leadId, interacaoId: r.interacaoId });
        }
      } catch (e) {
        console.error("[whatsapp] erro registrando mensagem:", e);
      }
    }
    if (ultimaPorTelefone.size > 0) {
      await new Promise((ok) => setTimeout(ok, ESPERA_AGRUPAR_MS));
      for (const [phone, ref] of ultimaPorTelefone) {
        try {
          await processarConversa(phone, ref);
        } catch (e) {
          console.error("[whatsapp] erro processando conversa:", e);
        }
      }
    }
    // Status de entrega do Meta → atualiza a mensagem (casa por wamid). 'failed'
    // sem wamid casado cai no registro por telefone (não perde a falha).
    for (const s of statusEntrega) {
      try {
        const casou = await registrarEntregaStatus(s.wamid, s.status, s.erro);
        if (!casou && s.status === "failed" && s.to) {
          await registrarFalhaEntrega(s.to, { detalhe: s.erro });
        }
      } catch (e) {
        console.error("[whatsapp] erro registrando status de entrega:", e);
      }
    }
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
