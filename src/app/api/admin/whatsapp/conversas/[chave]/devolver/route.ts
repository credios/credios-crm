import { after, NextResponse, type NextRequest } from "next/server";

import { extractRequestMeta, logAction } from "@/lib/audit";
import { erroSemDados } from "@/lib/parceiros/cadastro";
import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { listarConversas } from "@/lib/whatsapp/inbox/consultas";
import { ehChaveValida } from "@/lib/whatsapp/inbox/regras";
import { devolverConversaParceiro } from "@/lib/whatsapp/parceiros";

type Ctx = { params: Promise<{ chave: string }> };

/**
 * POST /api/admin/whatsapp/conversas/[chave]/devolver
 * Conversa de parceiro que está com a equipe volta para a Heloísa: ela responde
 * a partir da próxima mensagem. Quem pediu para parar não volta por aqui.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const { chave } = await params;
  try {
    const parceiro = ehChaveValida(chave)
      ? (await listarConversas({ chave })).conversas[0]?.parceiro
      : null;
    if (!parceiro) return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
    if (parceiro.situacao !== "humano") {
      return NextResponse.json({ error: "Esta conversa não está com a equipe." }, { status: 409 });
    }
    await devolverConversaParceiro(parceiro.conversaId);
    after(() =>
      logAction(
        null,
        acesso.user.id,
        "whatsapp_conversa_devolvida",
        "whatsapp_conversa",
        null,
        { chave, conversaId: parceiro.conversaId, parceiroId: parceiro.parceiroId },
        extractRequestMeta(request),
      ),
    );
    return NextResponse.json({ ok: true }, { headers: SEM_CACHE });
  } catch (e) {
    console.error("[whatsapp/inbox] devolver para a Heloísa falhou:", erroSemDados(e));
    return NextResponse.json({ error: "Não foi possível devolver a conversa." }, { status: 500 });
  }
}
