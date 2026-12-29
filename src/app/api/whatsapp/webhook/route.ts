import crypto from "node:crypto";

import { ehNumeroDaEquipe } from "@/lib/notifications/aviso-lead-consultor";
import { after, NextResponse, type NextRequest } from "next/server";

import { erroSemDados } from "@/lib/parceiros/cadastro";
import { preAnaliseAutomatica } from "@/lib/pre-analise/gerar";
import { ESPERA_RESPOSTA_MS, responderComoConsultor } from "@/lib/whatsapp/assistente/responder";
import {
  registrarAcompanhada,
  registrarAvulsaRecebida,
  registrarEntregaAvulsa,
  responderNaoIdentificadoSePreciso,
  type AcompanhadaWebhook,
} from "@/lib/whatsapp/inbox/avulsas";
import { papelDoNumero } from "@/lib/whatsapp/inbox/numeros";
import { marcarLidaEDigitando } from "@/lib/whatsapp/meta";
import { processarConversaParceiro, registrarEntradaParceiro } from "@/lib/whatsapp/parceiros";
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
import { bloquearContato, contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { ehPedidoDeParada } from "@/lib/whatsapp/guardas";
import { transcreverAudioWhatsapp } from "@/lib/whatsapp/transcrever";

// Espera antes de responder, pra juntar mensagens seguidas do cliente numa
// resposta só (antes: 426 respostas atropeladas, uma por mensagem). O cliente
// vê "digitando…" nesse meio-tempo.
const ESPERA_AGRUPAR_MS = 8_000;
// Cabe a espera (8s) + eventual espera pela rodada anterior (até 75s) +
// transcrição + IA (com retries) + agenda/e-mails + envio. Conversas de parceiro
// correm em paralelo e têm trava própria de 4 min; o que não couber, o cron
// heloisa-parceiros retoma.
export const maxDuration = 300;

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
  // Cartão de contato: é como muita gente manda o telefone do cônjuge.
  contacts?: {
    name?: { formatted_name?: string };
    phones?: { phone?: string; wa_id?: string }[];
    emails?: { email?: string }[];
  }[];
};
type MetaStatus = {
  id?: string;
  status?: string; // sent | delivered | read | failed
  recipient_id?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
};
// Quem mandou: nome do perfil no WhatsApp (vai para a caixa de entrada).
type MetaContact = { wa_id?: string; profile?: { name?: string } };
// Cópia do que o consultor mandou pelo app do celular (número em coexistência,
// campo `smb_message_echoes`): `from` é o número da Credios, `to` o cliente.
type MetaEcho = MetaMessage & {
  to?: string;
  edit?: { original_message_id?: string; message?: MetaMessage };
  revoke?: { original_message_id?: string };
};
type MetaChange = {
  field?: string;
  value?: {
    messages?: MetaMessage[];
    message_echoes?: MetaEcho[];
    statuses?: MetaStatus[];
    contacts?: MetaContact[];
    // Número da Credios que recebeu/enviou (a conta pode ter mais de um).
    metadata?: { phone_number_id?: string; display_phone_number?: string };
  };
};

type Conteudo = { text: string; audioId?: string; midia?: MidiaRecebida };

type Entrega = { wamid: string; status: "delivered" | "read" | "played" | "failed"; to?: string; erro?: string };

/**
 * Status de ENTREGA do Meta. Rastreamos delivered/read/failed (o 'sent' já
 * sabemos do envio). 'failed' carrega o motivo (ex.: 131026 = nº inválido).
 */
function lerEntregas(statuses: MetaStatus[] | undefined): Entrega[] {
  const saida: Entrega[] = [];
  for (const st of statuses ?? []) {
    if (!st.id || !st.status) continue;
    // "played": ele deu o play num áudio nosso.
    if (st.status === "delivered" || st.status === "read" || st.status === "played" || st.status === "failed") {
      const err = st.errors?.[0];
      const erro =
        st.status === "failed"
          ? [err?.code, err?.title].filter(Boolean).join(" — ") +
            (err?.error_data?.details ? ` (${err.error_data.details})` : "")
          : undefined;
      saida.push({ wamid: st.id, status: st.status, to: st.recipient_id, erro });
    }
  }
  return saida;
}

/**
 * Texto, áudio (transcrito depois) ou arquivo de uma mensagem do Meta. Null
 * para o que não pede registro (reação, evento de sistema, tipo desconhecido).
 */
function lerConteudo(m: MetaMessage): Conteudo | null {
  if (m.type === "text") return { text: m.text?.body ?? "" };
  if (m.type === "button") return { text: m.button?.text ?? m.button?.payload ?? "" };
  if (m.type === "interactive")
    return { text: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "" };
  if (m.type === "audio") return m.audio?.id ? { text: "", audioId: m.audio.id } : null;
  if (m.type === "image" && m.image?.id)
    return { text: "", midia: { id: m.image.id, tipo: "image", mime: m.image.mime_type, legenda: m.image.caption } };
  if (m.type === "document" && m.document?.id)
    return {
      text: "",
      midia: {
        id: m.document.id,
        tipo: "document",
        mime: m.document.mime_type,
        nomeArquivo: m.document.filename,
        legenda: m.document.caption,
      },
    };
  if (m.type === "video" && m.video?.id)
    return { text: "", midia: { id: m.video.id, tipo: "video", mime: m.video.mime_type, legenda: m.video.caption } };
  if (m.type === "sticker" && m.sticker?.id)
    return { text: "", midia: { id: m.sticker.id, tipo: "sticker", mime: m.sticker.mime_type } };
  if (m.type === "location")
    return { text: `📍 [o cliente enviou uma localização${m.location?.address ? `: ${m.location.address}` : ""}]` };
  if (m.type === "contacts" && m.contacts?.length) {
    const cartoes = m.contacts.slice(0, 5).map((c) =>
      [c.name?.formatted_name, ...(c.phones ?? []).map((t) => t.phone ?? t.wa_id), ...(c.emails ?? []).map((e) => e.email)]
        .filter(Boolean)
        .join(", "),
    );
    return { text: `👤 [contato enviado: ${cartoes.filter(Boolean).join("; ")}]` };
  }
  return null;
}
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
  const mensagens: ({ from: string; wamid?: string; nomePerfil?: string } & Conteudo)[] = [];
  // Números de consultores que o admin acompanha: nada de Heloísa, "lido" ou
  // "digitando…". Resposta, só do assistente e só nas conversas que o dono ligou.
  const doMonitorado: AcompanhadaWebhook[] = [];
  const statusEntrega: Entrega[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const papel = papelDoNumero(change.value?.metadata?.phone_number_id);
      if (papel.tipo === "desconhecido") {
        // Outro número da conta do Meta que ninguém configurou para acompanhar:
        // ignorado — senão a Heloísa responderia, do número dela, os clientes dele.
        console.warn(
          "[whatsapp] evento de outro número da conta ignorado:",
          change.value?.metadata?.display_phone_number ?? change.value?.metadata?.phone_number_id,
        );
        continue;
      }
      const nomes = new Map<string, string>();
      for (const c of change.value?.contacts ?? []) {
        if (c.wa_id && c.profile?.name) nomes.set(c.wa_id, c.profile.name);
      }

      if (papel.tipo === "monitorado") {
        for (const m of change.value?.messages ?? []) {
          const c = m.from ? lerConteudo(m) : null;
          if (!c || !m.from) continue;
          doMonitorado.push({
            numero: papel.numero.id,
            direcao: "recebida",
            telefone: m.from,
            wamid: m.id,
            nomePerfil: nomes.get(m.from),
            ...c,
          });
        }
        for (const m of change.value?.message_echoes ?? []) {
          if (!m.to) continue;
          if (m.type === "edit" && m.edit?.original_message_id) {
            const novo = m.edit.message ? lerConteudo(m.edit.message) : null;
            doMonitorado.push({
              numero: papel.numero.id,
              direcao: "edicao",
              telefone: m.to,
              wamid: m.edit.original_message_id,
              text: novo?.text ?? "",
            });
            continue;
          }
          if (m.type === "revoke" && m.revoke?.original_message_id) {
            doMonitorado.push({
              numero: papel.numero.id,
              direcao: "apagada",
              telefone: m.to,
              wamid: m.revoke.original_message_id,
              text: "",
            });
            continue;
          }
          const c = lerConteudo(m);
          if (!c) continue;
          doMonitorado.push({ numero: papel.numero.id, direcao: "enviada", telefone: m.to, wamid: m.id, ...c });
        }
        // Entrega do que o dono respondeu pela caixa de entrada. Sem `to`: o que
        // ele manda pelo celular ou pelo Kommo não casa com nada nosso, e a falha
        // não pode ir para o lead pelo telefone, como na Heloísa.
        for (const s of lerEntregas(change.value?.statuses)) statusEntrega.push({ ...s, to: undefined });
        continue;
      }

      for (const m of change.value?.messages ?? []) {
        if (!m.from) {
          // Usuário com username do WhatsApp sem telefone no payload (BSUID):
          // ainda não dá pra achar o lead — fica visível no log.
          console.warn("[whatsapp] mensagem sem telefone (só BSUID) — ignorada:", m.id);
          continue;
        }
        const c = lerConteudo(m);
        if (!c) continue; // reaction, system, unsupported…
        mensagens.push({ from: m.from, wamid: m.id, nomePerfil: nomes.get(m.from), ...c });
      }
      statusEntrega.push(...lerEntregas(change.value?.statuses));
    }
  }

  // Ack rápido (<5s, senão o Meta re-envia). Processamento pesado no after():
  // 1) registra cada mensagem na hora (+ "digitando…"); 2) espera pra juntar
  // mensagens seguidas; 3) responde uma vez por lead, a partir da última — se
  // outra chegar nesse meio-tempo (em outro webhook), quem responde é ela.
  after(async () => {
    const ultimaPorTelefone = new Map<string, EntradaRegistrada>();
    // Conversa de parceiro → a última mensagem dela neste webhook.
    const ultimaPorParceiro = new Map<string, string>();
    for (const msg of mensagens) {
      try {
        const texto = msg.audioId ? await transcreverAudioWhatsapp(msg.audioId) : msg.text;
        // Sem o conteúdo nem o telefone inteiro: por aqui passam CPF, CNPJ e e-mail.
        console.log(
          `[whatsapp] recebido: ${msg.audioId ? "áudio" : (msg.midia?.tipo ?? "texto")},`,
          `${texto.length} caracteres, final ${msg.from.slice(-4)}`,
        );
        const entrada: EntradaWhatsApp = {
          texto,
          wamid: msg.wamid,
          eraAudio: !!msg.audioId,
          midia: msg.midia,
        };
        // Parceiro, ou quem quer ser, conversa com a Heloísa dos parceiros. Na
        // dúvida, na falha ou com a chave desligada, segue como sempre foi.
        const parceiro = await registrarEntradaParceiro({
          telefone: msg.from,
          wamid: msg.wamid,
          texto,
          eraAudio: !!msg.audioId,
          midia: msg.midia,
          nomePerfil: msg.nomePerfil,
        }).catch((e) => {
          console.error("[whatsapp] entrada de parceiro falhou:", erroSemDados(e));
          return { tipo: "nao_e_parceiro" as const };
        });
        if (parceiro.tipo === "ignorada") continue;
        if (parceiro.tipo === "registrada") {
          if (msg.wamid) void marcarLidaEDigitando(msg.wamid);
          ultimaPorParceiro.set(parceiro.conversaId, parceiro.mensagemId);
          continue;
        }
        const r = await registrarEntrada(msg.from, entrada);
        if (r.tipo === "sem_lead") {
          // Consultor respondendo ao aviso de lead não é cliente: silêncio.
          if (!(await ehNumeroDaEquipe(msg.from))) {
            // Número sem cadastro: a mensagem fica na caixa de entrada do
            // WhatsApp (/admin/whatsapp) e a Heloísa responde no máximo uma
            // vez a cada 24h (antes: a cada mensagem, e nada ficava gravado).
            const av = await registrarAvulsaRecebida({
              telefone: msg.from,
              wamid: msg.wamid,
              texto,
              eraAudio: !!msg.audioId,
              midia: msg.midia,
              nomePerfil: msg.nomePerfil,
            });
            // "Pare" de quem não tem cadastro: grava e não responde mais.
            const parou = ehPedidoDeParada(texto);
            if (parou) await bloquearContato({ telefone: msg.from, mensagem: texto });
            if (av?.nova && !parou && !(await contatoBloqueado(msg.from))) {
              await responderNaoIdentificadoSePreciso(msg.from, av.chave, msgNaoIdentificado(texto));
            }
          }
        } else if (r.tipo === "registrada") {
          // "Lido" + "digitando…" só para lead: é a Heloísa que vai responder.
          // (Número sem cadastro recebe no máximo uma resposta a cada 24h —
          // mostrar "digitando…" e não responder seria pior.)
          if (msg.wamid) void marcarLidaEDigitando(msg.wamid);
          ultimaPorTelefone.set(msg.from, { leadId: r.leadId, interacaoId: r.interacaoId });
        }
      } catch (e) {
        console.error("[whatsapp] erro registrando mensagem:", e);
      }
    }
    // Números acompanhados: grava (recebidas e o que o consultor mandou pelo
    // celular). Só nas conversas que o dono ligou o assistente responde, abaixo.
    const paraOAssistente: Parameters<typeof responderComoConsultor>[0][] = [];
    for (const m of doMonitorado) {
      try {
        const nova = await registrarAcompanhada({
          ...m,
          texto: m.audioId ? await transcreverAudioWhatsapp(m.audioId) : m.text,
          eraAudio: !!m.audioId,
        });
        if (nova) {
          paraOAssistente.push({
            numero: m.numero,
            chave: nova.chave,
            mensagemId: nova.id,
            espera: ESPERA_RESPOSTA_MS,
          });
        }
      } catch (e) {
        console.error("[whatsapp] erro gravando número acompanhado:", e);
      }
    }
    if (ultimaPorTelefone.size > 0 || ultimaPorParceiro.size > 0) {
      await new Promise((ok) => setTimeout(ok, ESPERA_AGRUPAR_MS));
    }
    // Em paralelo com os clientes: a demora de um lado não segura o outro.
    const parceiros = Promise.all(
      [...ultimaPorParceiro].map(async ([conversaId, mensagemId]) => {
        try {
          await processarConversaParceiro(conversaId, mensagemId);
        } catch (e) {
          console.error("[whatsapp] erro processando conversa de parceiro:", erroSemDados(e));
        }
      }),
    );
    const preAnalises: string[] = [];
    for (const [phone, ref] of ultimaPorTelefone) {
      try {
        const r = await processarConversa(phone, ref);
        if (r) preAnalises.push(r.preAnalise);
      } catch (e) {
        console.error("[whatsapp] erro processando conversa:", e);
      }
    }
    // Status de entrega do Meta → atualiza a mensagem (casa por wamid). 'failed'
    // sem wamid casado cai no registro por telefone (não perde a falha).
    for (const s of statusEntrega) {
      try {
        const casou =
          (await registrarEntregaStatus(s.wamid, s.status, s.erro)) ||
          (await registrarEntregaAvulsa(s.wamid, s.status, s.erro));
        if (!casou && s.status === "failed" && s.to) {
          await registrarFalhaEntrega(s.to, { detalhe: s.erro });
        }
      } catch (e) {
        console.error("[whatsapp] erro registrando status de entrega:", e);
      }
    }
    const doAssistente = await Promise.all(
      paraOAssistente.map((m) =>
        responderComoConsultor(m).catch((e) => {
          console.error("[assistente] falhou:", e);
          return null;
        }),
      ),
    );
    for (const r of doAssistente) if (r) preAnalises.push(r.preAnalise);
    // Por último (leitura de minutos): pré-análise de quem acabou de completar
    // os documentos. Se estourar o tempo, o cron pega em até 30 min.
    for (const leadId of preAnalises) {
      await preAnaliseAutomatica(leadId).catch((e) => console.error("[pre-analise] falhou:", e));
    }
    await parceiros;
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
