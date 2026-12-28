import { type NextRequest } from "next/server";

import { erro, irParaLogin } from "@/lib/portal-parceiro/http";
import { getParceiroSessao } from "@/lib/portal-parceiro/sessao";
import { pdfDaSimulacao } from "@/lib/portal-parceiro/simulacoes";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/portal-parceiro/simulacoes/[id]/pdf: PDF da PRÓPRIA simulação.
// ?download=1 baixa; sem ele abre no visualizador do navegador.
export async function GET(request: NextRequest, { params }: Ctx) {
  const sessao = await getParceiroSessao();
  if (!sessao) return irParaLogin(request); // download é navegação: manda pro login
  const { id } = await params;
  const pdf = await pdfDaSimulacao(id, sessao);
  if (!pdf) return erro("não encontrado", 404);

  const modo = request.nextUrl.searchParams.get("download") === "1" ? "attachment" : "inline";
  return new Response(new Uint8Array(pdf.bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${modo}; filename="${pdf.nome}"`,
      "cache-control": "private, no-store",
    },
  });
}
