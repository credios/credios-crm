import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { extractRequestMeta, logAction } from "@/lib/audit";
import { AUDIO_IDS, vozDoDono } from "@/lib/whatsapp/audios/roteiros";
import { subirAudio } from "@/lib/whatsapp/audios/servidor";
import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { ehAnexoDaConversa, LIMITE_LEGENDA } from "@/lib/whatsapp/inbox/anexos";
import { enviarRespostaManual, responderPeloProprioNumero } from "@/lib/whatsapp/inbox/enviar";
import { NUMERO_PRINCIPAL, numeroParaEnviar } from "@/lib/whatsapp/inbox/numeros";
import { ehChaveValida, normalizarTexto } from "@/lib/whatsapp/inbox/regras";

type Ctx = { params: Promise<{ chave: string }> };

const corpo = z.object({
  texto: z.string(),
  clientId: z.uuid(),
  /** De qual número sai. Sem ele, o da Heloísa. */
  numero: z.string().max(40).optional(),
  /** Foto ou PDF já no armazenamento (../anexo). O texto vira a legenda. */
  anexo: z.object({ caminho: z.string().max(200), nome: z.string().max(400) }).optional(),
  /** Áudio da biblioteca (voz do Gabriel), no lugar do texto. Só pelo número dele. */
  audio: z.enum(AUDIO_IDS).optional(),
});

// Envio ao Meta + efeitos do contato no lead: folga para rede lenta e arquivo
// de 25 MB. Menos que os 2 min em que a tela dá o envio como não confirmado.
export const maxDuration = 90;

/**
 * POST /api/admin/whatsapp/conversas/[chave]/mensagens  { texto, clientId, numero?, anexo?, audio? }
 * Resposta do admin pelo número da Heloísa ou pelo dele mesmo. Nunca pelo
 * número de outra pessoa (só leitura). Só dentro da janela de 24h; em conversa
 * de lead conta como contato do consultor (a Heloísa sai).
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;
  const { user } = acesso;

  const { chave } = await params;
  if (!ehChaveValida(chave)) {
    return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  }

  const parsed = corpo.safeParse(await request.json().catch(() => null));
  const anexo = parsed.success ? (parsed.data.anexo ?? null) : null;
  const audio = parsed.success ? (parsed.data.audio ?? null) : null;
  // Com arquivo, a legenda é opcional e mais curta. O áudio vai sem texto.
  const semLegenda = parsed.success && (!!anexo || !!audio) && !parsed.data.texto.trim();
  const texto = parsed.success ? (semLegenda ? "" : normalizarTexto(parsed.data.texto)) : null;
  if (!parsed.success || texto === null) {
    return NextResponse.json(
      { error: "Mensagem vazia ou longa demais (máximo de 4.096 caracteres)." },
      { status: 400 },
    );
  }
  if (anexo && texto.length > LIMITE_LEGENDA) {
    return NextResponse.json(
      { error: "Com arquivo, o texto pode ter até 1.024 caracteres. Mande o resto em outra mensagem." },
      { status: 400 },
    );
  }

  const numero = numeroParaEnviar(parsed.data.numero, user.email);
  if (!numero) {
    return NextResponse.json({ error: "Este número é só para leitura: só o dono responde por ele." }, { status: 403 });
  }
  // Só o que esta tela subiu para esta conversa: nunca um arquivo de outro cliente.
  if (anexo && !ehAnexoDaConversa(anexo.caminho, numero.id, chave)) {
    return NextResponse.json({ error: "Arquivo inválido. Escolha de novo." }, { status: 400 });
  }

  if (audio && (anexo || texto || numero.id === NUMERO_PRINCIPAL || !vozDoDono(user.nome))) {
    return NextResponse.json({ error: "Este áudio só sai pelo número do Gabriel, sem texto nem arquivo." }, { status: 400 });
  }

  try {
    const mediaId = audio ? await subirAudio(audio, "consultor", numero.id) : null;
    if (audio && !mediaId) {
      return NextResponse.json({ error: "O WhatsApp não aceitou o áudio agora. Tente de novo em instantes." }, { status: 502 });
    }
    const pedido = {
      chave,
      texto,
      anexo,
      clientId: parsed.data.clientId,
      usuario: { id: user.id, nome: user.nome },
    };
    const r =
      numero.id === NUMERO_PRINCIPAL
        ? await enviarRespostaManual(pedido)
        : await responderPeloProprioNumero({
            ...pedido,
            numero: numero.id,
            ...(audio && mediaId ? { voz: { audio, mediaId } } : {}),
          });
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.status });

    after(() =>
      logAction(
        null,
        user.id,
        "whatsapp_resposta_enviada",
        r.leadId ? "lead" : "whatsapp_conversa",
        r.leadId,
        { chave, numero: numero.id, caracteres: texto.length, ...(anexo ? { arquivo: true } : {}), ...(audio ? { audio } : {}) },
        extractRequestMeta(request),
      ),
    );
    return NextResponse.json({ mensagem: r.mensagem }, { status: 201, headers: SEM_CACHE });
  } catch (e) {
    console.error("[whatsapp/inbox] envio falhou:", e);
    return NextResponse.json(
      { error: "Algo deu errado. Confira na conversa se a mensagem saiu antes de tentar de novo." },
      { status: 500 },
    );
  }
}
