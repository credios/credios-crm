import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { marcarArquivada, marcarLida, marcarResolvida } from "@/lib/whatsapp/inbox/enviar";
import { numeroDaCaixa } from "@/lib/whatsapp/inbox/numeros";
import { ehChaveValida } from "@/lib/whatsapp/inbox/regras";

type Ctx = { params: Promise<{ chave: string }> };

const corpo = z.object({
  acao: z.enum(["lida", "resolver", "reabrir", "arquivar", "desarquivar"]),
  numero: z.string().max(40).optional(),
});

/**
 * POST /api/admin/whatsapp/conversas/[chave]/estado  { acao, numero? }
 * lida = zera as não lidas (a tela chama ao abrir a conversa);
 * resolver/reabrir = tira ou devolve a conversa de "Esperando resposta";
 * arquivar/desarquivar = tira ou devolve a conversa da lista principal.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const { chave } = await params;
  if (!ehChaveValida(chave)) {
    return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  }
  const parsed = corpo.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ação inválida." }, { status: 400 });

  try {
    const numero = numeroDaCaixa(parsed.data.numero).id;
    const { acao } = parsed.data;
    if (acao === "lida") await marcarLida(numero, chave);
    else if (acao === "arquivar" || acao === "desarquivar") {
      await marcarArquivada(numero, chave, acao === "arquivar");
    } else await marcarResolvida(numero, chave, acesso.user.id, acao === "resolver");
    return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
  } catch (e) {
    console.error("[whatsapp/inbox] estado falhou:", e);
    return NextResponse.json({ error: "Não foi possível salvar." }, { status: 500 });
  }
}
