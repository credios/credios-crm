// Cliente mínimo da WhatsApp Cloud API (Meta) — envio de mensagem de texto.
// Sem limite de 80 chars (isso era do handler `show` do Kommo); o WhatsApp
// aceita até ~4096 chars por mensagem.

const GRAPH = "https://graph.facebook.com/v21.0";
// Indicador de "digitando" saiu depois da v21 — chamada isolada numa versão
// que o suporta, sem mexer no resto do cliente.
const GRAPH_DIGITANDO = "https://graph.facebook.com/v23.0";
/** A mensagem de voz (`voice: true`) é de depois da v21. */
const GRAPH_VOZ = "https://graph.facebook.com/v23.0";

/**
 * Marca a mensagem do cliente como LIDA e mostra "digitando…" enquanto a
 * Heloísa prepara a resposta (o Meta tira o indicador quando a resposta sai,
 * ou em 25s). Best-effort: falha só loga — nunca atrasa nem quebra a resposta.
 */
export async function marcarLidaEDigitando(messageId: string): Promise<void> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId || !messageId) return;
  try {
    const resp = await fetch(`${GRAPH_DIGITANDO}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
        typing_indicator: { type: "text" },
      }),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      console.warn("[whatsapp] digitando falhou:", resp.status, body.slice(0, 200));
    }
  } catch (e) {
    console.warn("[whatsapp] digitando erro:", e);
  }
}

/**
 * Baixa uma mídia (áudio, imagem, etc.) recebida no WhatsApp. São 2 passos: o
 * media_id devolve uma URL temporária; a URL devolve os bytes (ambos exigem o
 * Bearer da WABA). Usado pra transcrever áudios. Retorna null em qualquer falha.
 */
export async function baixarMidiaWhatsApp(
  mediaId: string,
): Promise<{ data: ArrayBuffer; mime: string } | null> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) {
    console.error("[whatsapp] credenciais ausentes (mídia não baixada)");
    return null;
  }
  try {
    const metaResp = await fetch(`${GRAPH}/${mediaId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!metaResp.ok) {
      console.error("[whatsapp] media meta falhou:", metaResp.status);
      return null;
    }
    const { url, mime_type } = (await metaResp.json()) as {
      url?: string;
      mime_type?: string;
    };
    if (!url) return null;
    const bin = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!bin.ok) {
      console.error("[whatsapp] media download falhou:", bin.status);
      return null;
    }
    return { data: await bin.arrayBuffer(), mime: mime_type ?? "audio/ogg" };
  } catch (e) {
    console.error("[whatsapp] media erro:", e);
    return null;
  }
}

/**
 * Envia uma mensagem de TEMPLATE aprovado (WABA) — obrigatório pra INICIAR uma
 * conversa (cliente ainda não falou; fora da janela de 24h). `variaveis` mapeia
 * os {{1}}, {{2}}... do corpo do template, na ordem.
 */
export async function enviarTemplateWhatsApp(
  to: string,
  templateName: string,
  languageCode: string,
  variaveis: string[] = [],
  opts: { botaoUrlSufixo?: string; botoesUrlSufixo?: string[] } = {},
): Promise<{ ok: boolean; status: number; error?: string; id?: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) {
    console.error("[whatsapp] credenciais ausentes (template não enviado)");
    return {
      ok: false,
      status: 0,
      error: "credenciais ausentes (WHATSAPP_ACCESS_TOKEN/WHATSAPP_PHONE_NUMBER_ID)",
    };
  }
  const components: Record<string, unknown>[] =
    variaveis.length > 0
      ? [{ type: "body", parameters: variaveis.map((v) => ({ type: "text", text: v })) }]
      : [];
  // Botões de link dinâmico: o Meta completa a URL de cada um com o sufixo, na
  // ordem em que aparecem no modelo.
  const sufixos = opts.botoesUrlSufixo ?? (opts.botaoUrlSufixo ? [opts.botaoUrlSufixo] : []);
  sufixos.forEach((sufixo, i) =>
    components.push({
      type: "button",
      sub_type: "url",
      index: String(i),
      parameters: [{ type: "text", text: sufixo }],
    }),
  );
  try {
    const resp = await fetch(`${GRAPH}/${phoneId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: { name: templateName, language: { code: languageCode }, components },
      }),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      console.error("[whatsapp] template falhou:", resp.status, body.slice(0, 400));
      return { ok: false, status: resp.status, error: `${resp.status} ${body.slice(0, 300)}` };
    }
    const data = (await resp.json().catch(() => null)) as { messages?: { id?: string }[] } | null;
    return { ok: true, status: resp.status, id: data?.messages?.[0]?.id };
  } catch (e) {
    console.error("[whatsapp] template erro:", e);
    return { ok: false, status: 0, error: e instanceof Error ? e.message : "erro de rede" };
  }
}

export async function enviarTextoWhatsApp(
  to: string,
  texto: string,
  /** De qual número sai (phone_number_id). Sem ele, o da Heloísa. */
  de?: string,
): Promise<{ ok: boolean; status: number; id?: string; error?: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = de || process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) {
    console.error(
      "[whatsapp] credenciais ausentes (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID)",
    );
    return { ok: false, status: 0, error: "credenciais ausentes" };
  }
  try {
    const resp = await fetch(`${GRAPH}/${phoneId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body: texto.slice(0, 4096) },
      }),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      console.error("[whatsapp] envio falhou:", resp.status, body.slice(0, 300));
      return { ok: false, status: resp.status, error: body.slice(0, 500) };
    }
    const data = (await resp.json().catch(() => null)) as { messages?: { id?: string }[] } | null;
    return { ok: true, status: resp.status, id: data?.messages?.[0]?.id };
  } catch (e) {
    console.error("[whatsapp] envio erro:", e);
    return { ok: false, status: 0, error: e instanceof Error ? e.message : "erro de rede" };
  }
}

/** Sobe um arquivo ao Meta (/media) e devolve o id que vai na mensagem. */
export async function subirMidiaWhatsApp(
  arquivo: { bytes: Uint8Array; mime: string; nome: string },
  /** De qual número sai (phone_number_id). Sem ele, o da Heloísa. */
  de?: string,
): Promise<{ ok: true; mediaId: string } | { ok: false; status: number; error: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = de || process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) {
    console.error("[whatsapp] credenciais ausentes (arquivo não enviado)");
    return { ok: false, status: 0, error: "credenciais ausentes" };
  }
  try {
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", arquivo.mime);
    form.append("file", new Blob([new Uint8Array(arquivo.bytes)], { type: arquivo.mime }), arquivo.nome);
    const up = await fetch(`${GRAPH}/${phoneId}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (!up.ok) {
      const body = await up.text().catch(() => "");
      console.error("[whatsapp] upload de mídia falhou:", up.status, body.slice(0, 300));
      return { ok: false, status: up.status, error: `upload ${up.status} ${body.slice(0, 500)}` };
    }
    const { id } = (await up.json()) as { id?: string };
    return id ? { ok: true, mediaId: id } : { ok: false, status: up.status, error: "upload sem id" };
  } catch (e) {
    console.error("[whatsapp] upload erro:", e);
    return { ok: false, status: 0, error: e instanceof Error ? e.message : "erro de rede" };
  }
}

/** Manda uma mensagem que usa um arquivo já no Meta. */
async function enviarMidia(
  to: string,
  corpo: Record<string, unknown>,
  de?: string,
  versao = GRAPH,
): Promise<{ ok: boolean; status: number; id?: string; error?: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = de || process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return { ok: false, status: 0, error: "credenciais ausentes" };
  try {
    const resp = await fetch(`${versao}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, ...corpo }),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      console.error("[whatsapp] envio de arquivo falhou:", resp.status, body.slice(0, 300));
      return { ok: false, status: resp.status, error: `envio ${resp.status} ${body.slice(0, 500)}` };
    }
    const data = (await resp.json().catch(() => null)) as { messages?: { id?: string }[] } | null;
    return { ok: true, status: resp.status, id: data?.messages?.[0]?.id };
  } catch (e) {
    console.error("[whatsapp] arquivo erro:", e);
    return { ok: false, status: 0, error: e instanceof Error ? e.message : "erro de rede" };
  }
}

/**
 * Envia uma foto ou um PDF, com legenda opcional. Dois passos: sobe os bytes
 * pro Meta (/media → id) e manda a mensagem com esse id. Foto (JPG, PNG) vai
 * como imagem; o resto, como documento. Só dentro da janela de 24h (é mensagem
 * de atendimento, não template).
 */
export async function enviarArquivoWhatsApp(
  to: string,
  arquivo: { bytes: Uint8Array; mime: string; nome: string; legenda?: string },
  /** De qual número sai (phone_number_id). Sem ele, o da Heloísa. */
  de?: string,
): Promise<{ ok: boolean; status: number; id?: string; error?: string }> {
  const { mime, nome } = arquivo;
  const imagem = mime === "image/jpeg" || mime === "image/png";
  const legenda = arquivo.legenda?.trim().slice(0, 1024);
  const up = await subirMidiaWhatsApp(arquivo, de);
  if (!up.ok) return up;
  const comLegenda = legenda ? { caption: legenda } : {};
  return enviarMidia(
    to,
    imagem
      ? { type: "image", image: { id: up.mediaId, ...comLegenda } }
      : { type: "document", document: { id: up.mediaId, filename: nome, ...comLegenda } },
    de,
  );
}

/**
 * Mensagem de voz (com o microfone e a foto do perfil, como a gravada no
 * aplicativo). O arquivo, .ogg com codec OPUS e mono, já subiu por
 * `subirMidiaWhatsApp`. Não leva legenda.
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/audio-messages
 */
export function enviarVozWhatsApp(to: string, mediaId: string, de?: string) {
  return enviarMidia(to, { type: "audio", audio: { id: mediaId, voice: true } }, de, GRAPH_VOZ);
}
