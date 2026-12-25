import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { prepararEnvio } from "@/lib/portal/registrar";
import { resolvePortalToken } from "@/lib/portal/token";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createAdminClient, DOCUMENTOS_BUCKET } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ token: string }> };

const corpo = z.object({
  tipo: z.string().max(40),
  nome: z.string().max(400),
  tamanho: z.number(),
  mime: z.string().max(100),
});

/**
 * Passo 1 do envio direto: confere o arquivo e devolve um endereço assinado do
 * Supabase. O arquivo vai do celular direto para lá — pela Vercel, acima de
 * ~4,5 MB ele era recusado. Passo 2: ../concluir.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const { token } = await params;
  if (!rateLimit(`portal-upload:${clientIp(request.headers)}`, 60, 60_000)) {
    return NextResponse.json({ error: "Muitos envios seguidos. Espere um minuto e tente de novo." }, { status: 429 });
  }
  const leadId = await resolvePortalToken(token);
  if (!leadId) return NextResponse.json({ error: "link inválido ou expirado" }, { status: 401 });

  const dados = corpo.safeParse(await request.json().catch(() => null));
  if (!dados.success) return NextResponse.json({ error: "envio inválido" }, { status: 400 });

  const destino = await prepararEnvio(leadId, dados.data);
  if ("erro" in destino) return NextResponse.json({ error: destino.erro }, { status: destino.status });

  const { data, error } = await createAdminClient()
    .storage.from(DOCUMENTOS_BUCKET)
    .createSignedUploadUrl(destino.caminho);
  if (error || !data) {
    console.error("[portal/upload] endereço assinado falhou:", error);
    return NextResponse.json({ error: "Não foi possível preparar o envio agora." }, { status: 502 });
  }
  return NextResponse.json({ url: data.signedUrl, caminho: destino.caminho, mime: destino.mime });
}
