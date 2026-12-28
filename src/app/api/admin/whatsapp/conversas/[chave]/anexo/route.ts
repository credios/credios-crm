import crypto from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { createAdminClient, DOCUMENTOS_BUCKET } from "@/lib/supabase/admin";
import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import { caminhoDoAnexo, conferirAnexo } from "@/lib/whatsapp/inbox/anexos";
import { numeroParaEnviar } from "@/lib/whatsapp/inbox/numeros";
import { ehChaveValida } from "@/lib/whatsapp/inbox/regras";

type Ctx = { params: Promise<{ chave: string }> };

const corpo = z.object({
  nome: z.string().max(400),
  mime: z.string().max(100),
  tamanho: z.number(),
  numero: z.string().max(40).optional(),
});

/**
 * POST /api/admin/whatsapp/conversas/[chave]/anexo  { nome, mime, tamanho, numero? }
 * Passo 1 de mandar um arquivo: devolve um endereço assinado, e o navegador
 * sobe a foto ou o PDF direto para o armazenamento (pela Vercel, acima de
 * ~4,5 MB seria recusado). Passo 2: ../mensagens, com o `caminho`.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const { chave } = await params;
  if (!ehChaveValida(chave)) {
    return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
  }
  const parsed = corpo.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Arquivo inválido. Escolha de novo." }, { status: 400 });

  const numero = numeroParaEnviar(parsed.data.numero, acesso.user.email);
  if (!numero) {
    return NextResponse.json({ error: "Este número é só para leitura: só o dono responde por ele." }, { status: 403 });
  }
  const conferido = conferirAnexo(parsed.data);
  if ("erro" in conferido) return NextResponse.json({ error: conferido.erro }, { status: 415 });

  const caminho = caminhoDoAnexo(numero.id, chave, crypto.randomUUID(), conferido.mime);
  const { data, error } = await createAdminClient().storage.from(DOCUMENTOS_BUCKET).createSignedUploadUrl(caminho);
  if (error || !data) {
    console.error("[whatsapp/anexo] endereço assinado falhou:", error);
    return NextResponse.json({ error: "Não foi possível preparar o envio agora. Tente de novo." }, { status: 502 });
  }
  return NextResponse.json({ url: data.signedUrl, caminho, mime: conferido.mime }, { headers: SEM_CACHE });
}
