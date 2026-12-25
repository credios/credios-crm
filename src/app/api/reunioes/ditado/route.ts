import { NextResponse, type NextRequest } from "next/server";

import { getAppUser } from "@/lib/auth/get-app-user";
import { transcreverAudio } from "@/lib/whatsapp/transcrever";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Limite da Vercel para o corpo do pedido é 4,5 MB; 3 minutos cabem com folga. */
const MAX_BYTES = 4_300_000;

/** Áudio ditado no registro da reunião → texto. O áudio não é guardado. */
export async function POST(request: NextRequest) {
  const user = await getAppUser();
  if (!user || !user.ativo) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.perfil === "marketing") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const mime = request.headers.get("content-type") ?? "";
  if (!mime.startsWith("audio/")) {
    return NextResponse.json({ error: "Formato de áudio não aceito." }, { status: 415 });
  }
  const dados = await request.arrayBuffer();
  if (dados.byteLength < 1000) {
    return NextResponse.json({ error: "Não ouvi nada. Fale mais perto do microfone." }, { status: 422 });
  }
  if (dados.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: "O áudio ficou longo demais. Dite em partes menores." }, { status: 413 });
  }
  const texto = await transcreverAudio(dados, mime);
  if (!texto) {
    return NextResponse.json(
      { error: "Não consegui transcrever agora. Tente de novo ou escreva." },
      { status: 502 },
    );
  }
  return NextResponse.json({ texto });
}
