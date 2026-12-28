import { NextResponse, type NextRequest } from "next/server";

import { ehAudioId } from "@/lib/whatsapp/audios/roteiros";
import { bytesDoAudio } from "@/lib/whatsapp/audios/servidor";
import { adminDaCaixa } from "@/lib/whatsapp/inbox/acesso";

type Ctx = { params: Promise<{ arquivo: string }> };

/**
 * GET /api/admin/whatsapp/audios/[versao]-[id]
 * Áudio pronto com a voz do Gabriel, para ouvir na caixa de entrada.
 */
export async function GET(request: NextRequest, { params }: Ctx) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const { arquivo } = await params;
  const m = /^(consultor|heloisa)-([a-z_]+)$/.exec(arquivo);
  if (!m || !ehAudioId(m[2])) return NextResponse.json({ error: "Áudio não encontrado." }, { status: 404 });

  const bytes = await bytesDoAudio(m[2], m[1] as "consultor" | "heloisa");
  const comum = { "Content-Type": "audio/ogg", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  // O Safari só toca se o servidor responder aos pedaços que ele pede.
  const r = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (r && (r[1] || r[2])) {
    const fim = r[1] && r[2] ? Math.min(Number(r[2]), bytes.length - 1) : bytes.length - 1;
    const inicio = r[1] ? Number(r[1]) : Math.max(0, bytes.length - Number(r[2]));
    if (inicio > fim) {
      return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${bytes.length}` } });
    }
    return new NextResponse(new Uint8Array(bytes.subarray(inicio, fim + 1)), {
      status: 206,
      headers: { ...comum, "Content-Range": `bytes ${inicio}-${fim}/${bytes.length}` },
    });
  }
  return new NextResponse(new Uint8Array(bytes), { headers: comum });
}
