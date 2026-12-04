import { NextResponse, type NextRequest } from "next/server";

import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { leadsDaChave, listarConversas, listarMensagens } from "@/lib/whatsapp/inbox/consultas";
import { numeroDaCaixa } from "@/lib/whatsapp/inbox/numeros";
import { ehChaveValida } from "@/lib/whatsapp/inbox/regras";

type Ctx = { params: Promise<{ chave: string }> };

/**
 * GET /api/admin/whatsapp/conversas/[chave]?numero=&antes=<cursor>
 * Cabeçalho da conversa + página de mensagens (as mais novas; `antes` pagina
 * para trás). Com `antes` só vêm as mensagens.
 */
export async function GET(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const { chave } = await params;
  if (!ehChaveValida(chave)) {
    return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  }
  const url = new URL(request.url);
  const numero = numeroDaCaixa(url.searchParams.get("numero"));
  const antes = url.searchParams.get("antes");

  try {
    const leads = await leadsDaChave(chave);
    const leadIds = leads.map((l) => l.id);
    if (antes) {
      const pagina = await listarMensagens(chave, leadIds, { numero: numero.id, cursor: antes });
      return NextResponse.json(pagina, { headers: SEM_CACHE });
    }
    const [resumo, pagina] = await Promise.all([
      listarConversas({ numero: numero.id, chave }),
      listarMensagens(chave, leadIds, { numero: numero.id }),
    ]);
    const conversa = resumo.conversas[0] ?? null;
    if (!conversa) {
      return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
    }
    return NextResponse.json(
      { conversa, leads, numero: numero.id, somenteLeitura: numero.somenteLeitura, ...pagina },
      { headers: SEM_CACHE },
    );
  } catch (e) {
    console.error("[whatsapp/inbox] conversa falhou:", e);
    return NextResponse.json({ error: "Não foi possível abrir a conversa." }, { status: 500 });
  }
}
