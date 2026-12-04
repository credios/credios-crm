import { NextResponse, type NextRequest } from "next/server";

import { createAdminClient, DOCUMENTOS_BUCKET } from "@/lib/supabase/admin";
import { adminDaCaixa } from "@/lib/whatsapp/inbox/acesso";
import { caminhoDaMidia } from "@/lib/whatsapp/inbox/consultas";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/admin/whatsapp/midia/[id]   (id = "i:<uuid>" ou "a:<uuid>")
 * Foto/PDF de uma mensagem da caixa de entrada: redireciona para um link
 * assinado de 5 min. Só arquivos que pertencem a uma mensagem do WhatsApp.
 */
export async function GET(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const { id: bruto } = await params;
  let id = bruto;
  try {
    id = decodeURIComponent(bruto);
  } catch {
    // "%" solto no endereço: segue com o valor como veio (não casa com nada).
  }
  const midia = await caminhoDaMidia(id).catch(() => null);
  if (!midia) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });

  const baixar = new URL(request.url).searchParams.get("baixar") === "1";
  const { data, error } = await createAdminClient()
    .storage.from(DOCUMENTOS_BUCKET)
    .createSignedUrl(midia.storagePath, 300, baixar ? { download: midia.nome ?? true } : undefined);
  if (error || !data?.signedUrl) {
    console.error("[whatsapp/inbox] link do arquivo falhou:", error);
    return NextResponse.json({ error: "Não foi possível abrir o arquivo." }, { status: 500 });
  }
  const resp = NextResponse.redirect(data.signedUrl);
  // O navegador pode reaproveitar o redirecionamento por 4 min (o link vale 5).
  resp.headers.set("Cache-Control", "private, max-age=240");
  return resp;
}
