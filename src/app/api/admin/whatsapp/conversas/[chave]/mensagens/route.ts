import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { extractRequestMeta, logAction } from "@/lib/audit";
import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { enviarRespostaManual, responderPeloProprioNumero } from "@/lib/whatsapp/inbox/enviar";
import { NUMERO_PRINCIPAL, numeroParaEnviar } from "@/lib/whatsapp/inbox/numeros";
import { ehChaveValida, normalizarTexto } from "@/lib/whatsapp/inbox/regras";

type Ctx = { params: Promise<{ chave: string }> };

const corpo = z.object({
  texto: z.string(),
  clientId: z.uuid(),
  /** De qual número sai. Sem ele, o da Heloísa. */
  numero: z.string().max(40).optional(),
});

// Envio ao Meta + efeitos do contato no lead: folga para rede lenta.
export const maxDuration = 30;

/**
 * POST /api/admin/whatsapp/conversas/[chave]/mensagens  { texto, clientId, numero? }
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
  const texto = parsed.success ? normalizarTexto(parsed.data.texto) : null;
  if (!parsed.success || !texto) {
    return NextResponse.json(
      { error: "Mensagem vazia ou longa demais (máximo de 4.096 caracteres)." },
      { status: 400 },
    );
  }

  const numero = numeroParaEnviar(parsed.data.numero, user.email);
  if (!numero) {
    return NextResponse.json({ error: "Este número é só para leitura: só o dono responde por ele." }, { status: 403 });
  }

  try {
    const pedido = {
      chave,
      texto,
      clientId: parsed.data.clientId,
      usuario: { id: user.id, nome: user.nome },
    };
    const r =
      numero.id === NUMERO_PRINCIPAL
        ? await enviarRespostaManual(pedido)
        : await responderPeloProprioNumero({ ...pedido, numero: numero.id });
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.status });

    after(() =>
      logAction(
        null,
        user.id,
        "whatsapp_resposta_enviada",
        r.leadId ? "lead" : "whatsapp_conversa",
        r.leadId,
        { chave, numero: numero.id, caracteres: texto.length },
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
