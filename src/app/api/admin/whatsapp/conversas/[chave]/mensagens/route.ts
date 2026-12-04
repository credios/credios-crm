import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { extractRequestMeta, logAction } from "@/lib/audit";
import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { enviarRespostaManual } from "@/lib/whatsapp/inbox/enviar";
import { ehChaveValida, normalizarTexto } from "@/lib/whatsapp/inbox/regras";

type Ctx = { params: Promise<{ chave: string }> };

const corpo = z.object({
  texto: z.string(),
  clientId: z.uuid(),
});

// Envio ao Meta + efeitos do contato no lead: folga para rede lenta.
export const maxDuration = 30;

/**
 * POST /api/admin/whatsapp/conversas/[chave]/mensagens  { texto, clientId }
 * Resposta do admin pelo número da Heloísa (números acompanhados são só
 * leitura: esta rota nunca envia por eles). Só dentro da janela de 24h; em
 * conversa de lead conta como contato do consultor (a Heloísa sai).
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

  try {
    const r = await enviarRespostaManual({
      chave,
      texto,
      clientId: parsed.data.clientId,
      usuario: { id: user.id, nome: user.nome },
    });
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.status });

    after(() =>
      logAction(
        null,
        user.id,
        "whatsapp_resposta_enviada",
        r.leadId ? "lead" : "whatsapp_conversa",
        r.leadId,
        { chave, caracteres: texto.length },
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
