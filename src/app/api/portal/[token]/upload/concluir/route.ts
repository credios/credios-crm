import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { mimeAceito, TAMANHO_MAXIMO, tipoDoCaminho } from "@/lib/portal/arquivos";
import { ItemCheio, registrarDocumento } from "@/lib/portal/registrar";
import { resolvePortalToken } from "@/lib/portal/token";
import { createAdminClient, DOCUMENTOS_BUCKET } from "@/lib/supabase/admin";

// A leitura do documento e a pré-análise rodam depois da resposta (after).
export const maxDuration = 300;

type Ctx = { params: Promise<{ token: string }> };

const corpo = z.object({
  caminho: z.string().max(200),
  nome: z.string().max(400),
  escolhidoEm: z.number().nullish(),
});

/** Passo 2 do envio direto: confere que o arquivo chegou e registra. */
export async function POST(request: NextRequest, { params }: Ctx) {
  const { token } = await params;
  const leadId = await resolvePortalToken(token);
  if (!leadId) return NextResponse.json({ error: "link inválido ou expirado" }, { status: 401 });

  const dados = corpo.safeParse(await request.json().catch(() => null));
  const tipo = dados.success ? tipoDoCaminho(dados.data.caminho, leadId) : null;
  if (!dados.success || !tipo) return NextResponse.json({ error: "envio inválido" }, { status: 400 });
  const { caminho, nome, escolhidoEm } = dados.data;

  const storage = createAdminClient().storage.from(DOCUMENTOS_BUCKET);
  const { data: info, error } = await storage.info(caminho);
  if (error || !info) {
    return NextResponse.json({ error: "O arquivo não chegou inteiro. Tente de novo." }, { status: 409 });
  }
  const mime = mimeAceito(caminho, info.contentType ?? "");
  const tamanho = Number(info.size ?? 0);
  if (!mime || tamanho <= 0 || tamanho > TAMANHO_MAXIMO) {
    await storage.remove([caminho]).catch(() => {});
    return NextResponse.json({ error: "Não conseguimos aceitar este arquivo." }, { status: 415 });
  }

  try {
    const documento = await registrarDocumento({ leadId, tipo, caminho, nome, mime, tamanho, escolhidoEm });
    return NextResponse.json({ ok: true, documento });
  } catch (e) {
    if (e instanceof ItemCheio) {
      await storage.remove([caminho]).catch(() => {});
      return NextResponse.json({ error: e.message }, { status: 422 });
    }
    // Não apaga o arquivo: o navegador repete este passo com o mesmo caminho.
    console.error("[portal/upload] registro falhou:", e);
    return NextResponse.json({ error: "Não foi possível registrar o documento agora." }, { status: 500 });
  }
}
