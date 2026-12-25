import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { leadDocumentos } from "../../../../../../db/schema";
import { db } from "@/lib/db";
import { tipoDoCaminho } from "@/lib/portal/arquivos";
import { ItemCheio, prepararEnvio, registrarDocumento } from "@/lib/portal/registrar";
import { resolvePortalToken } from "@/lib/portal/token";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createAdminClient, DOCUMENTOS_BUCKET } from "@/lib/supabase/admin";

// A leitura do documento e a pré-análise rodam depois da resposta (after).
export const maxDuration = 300;

type Ctx = { params: Promise<{ token: string }> };

/**
 * Envio pelo nosso servidor: alternativa para quando a rede do cliente barra o
 * envio direto (./iniciar). Só serve para arquivos de até ~4,5 MB.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const { token } = await params;
  if (!rateLimit(`portal-upload:${clientIp(request.headers)}`, 60, 60_000)) {
    return NextResponse.json({ error: "Muitos envios seguidos. Espere um minuto e tente de novo." }, { status: 429 });
  }
  const leadId = await resolvePortalToken(token);
  if (!leadId) return NextResponse.json({ error: "link inválido ou expirado" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const tipo = String(form?.get("tipo") ?? "").trim();
  if (!(file instanceof File)) return NextResponse.json({ error: "arquivo ausente" }, { status: 400 });

  const destino = await prepararEnvio(leadId, { tipo, nome: file.name, tamanho: file.size, mime: file.type });
  if ("erro" in destino) return NextResponse.json({ error: destino.erro }, { status: destino.status });

  // Caminho criado no passo ./iniciar: repetir o envio não cria outro arquivo.
  const pedido = String(form?.get("caminho") ?? "");
  const caminho = tipoDoCaminho(pedido, leadId) === tipo ? pedido : destino.caminho;

  const storage = createAdminClient().storage.from(DOCUMENTOS_BUCKET);
  const { error } = await storage.upload(caminho, new Uint8Array(await file.arrayBuffer()), {
    contentType: destino.mime,
    upsert: true,
  });
  if (error) {
    console.error("[portal/upload] storage error:", error);
    return NextResponse.json({ error: "Não foi possível salvar o arquivo agora." }, { status: 500 });
  }
  try {
    const documento = await registrarDocumento({
      leadId,
      tipo,
      caminho,
      nome: file.name,
      mime: destino.mime,
      tamanho: file.size,
      escolhidoEm: Number(form?.get("escolhidoEm")) || null,
    });
    return NextResponse.json({ ok: true, documento });
  } catch (e) {
    if (e instanceof ItemCheio) {
      await storage.remove([caminho]).catch(() => {});
      return NextResponse.json({ error: e.message }, { status: 422 });
    }
    // Não apaga o arquivo: o navegador repete com o mesmo caminho.
    console.error("[portal/upload] db error:", e);
    return NextResponse.json({ error: "Não foi possível registrar o documento agora." }, { status: 500 });
  }
}

/** Remove um arquivo que o próprio cliente mandou pela página (?docId=...). */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { token } = await params;
  const leadId = await resolvePortalToken(token);
  if (!leadId) return NextResponse.json({ error: "link inválido ou expirado" }, { status: 401 });

  const docId = request.nextUrl.searchParams.get("docId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(docId)) return NextResponse.json({ error: "docId ausente" }, { status: 400 });

  // Só o que é deste lead e veio pela página: o que o consultor anexou ou o que
  // chegou pelo WhatsApp não sai por aqui.
  const [doc] = await db
    .delete(leadDocumentos)
    .where(
      and(
        eq(leadDocumentos.id, docId),
        eq(leadDocumentos.leadId, leadId),
        eq(leadDocumentos.origem, "portal"),
      ),
    )
    .returning({ storagePath: leadDocumentos.storagePath });
  if (!doc) return NextResponse.json({ error: "documento não encontrado" }, { status: 404 });
  await createAdminClient().storage.from(DOCUMENTOS_BUCKET).remove([doc.storagePath]).catch(() => {});
  return NextResponse.json({ ok: true });
}
