import { after, NextResponse, type NextRequest } from "next/server";

import { extractRequestMeta, logAction } from "@/lib/audit";
import { ehIdDoMeta } from "@/lib/whatsapp/conexao";
import { ligarContaAoCrm } from "@/lib/whatsapp/conexao-conta";
import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { numerosMonitorados } from "@/lib/whatsapp/inbox/numeros";

/**
 * POST /api/admin/whatsapp/conexao { contaId } — depois que o admin conecta um
 * número na janela do Meta, o CRM passa a receber as mensagens daquela conta.
 */
export async function POST(request: NextRequest) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const body = (await request.json().catch(() => null)) as { contaId?: unknown } | null;
  if (!ehIdDoMeta(body?.contaId)) {
    return NextResponse.json({ error: "Conta do WhatsApp inválida." }, { status: 400 });
  }
  const contaId = body.contaId;

  const r = await ligarContaAoCrm(contaId);
  if (!r.ok) {
    return NextResponse.json(
      {
        motivo: r.motivo,
        error:
          r.motivo === "acesso"
            ? "O número foi conectado, mas o CRM ainda não tem acesso a esta conta no Meta."
            : "O Meta não respondeu. Tente de novo em instantes.",
      },
      { status: r.motivo === "acesso" ? 409 : 502, headers: SEM_CACHE },
    );
  }

  const naCaixa = new Set(numerosMonitorados().map((n) => n.id));
  const meta = extractRequestMeta(request);
  after(() =>
    logAction(null, acesso.user.id, "whatsapp_numero_conectado", "whatsapp", null, {
      contaId,
      numeros: r.numeros.map((n) => n.id),
    }, meta),
  );
  return NextResponse.json(
    { ok: true, numeros: r.numeros.map((n) => ({ ...n, naCaixa: naCaixa.has(n.id) })) },
    { headers: SEM_CACHE },
  );
}
