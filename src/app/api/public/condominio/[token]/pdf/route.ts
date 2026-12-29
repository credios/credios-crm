import type { NextRequest } from "next/server";

import { paginaDoLink, urlDoLink } from "@/lib/condominio/link";
import { escolhaNaUrl, lerEscolha } from "@/lib/condominio/simulacao";
import { nomeArquivoSimulacaoCondominio, renderSimulacaoCondominioLinkPdf } from "@/lib/condominio/simulacao-pdf";
import { dia } from "@/lib/condominio/textos";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// PDF da simulação, baixado pelo síndico em /condominio/[token]. Gate: o token
// do link. Só leitura: não registra nada no lead.

type Ctx = { params: Promise<{ token: string }> };

const CABECALHOS = { "cache-control": "private, no-store", "x-robots-tag": "noindex" };

/** Quem abre é uma pessoa no navegador: a resposta é uma frase, não JSON. */
const aviso = (status: number, frase: string) =>
  new Response(frase, { status, headers: { ...CABECALHOS, "content-type": "text/plain; charset=utf-8" } });

export async function GET(request: NextRequest, ctx: Ctx) {
  if (!rateLimit(`condominio-pdf:${clientIp(request.headers)}`, 20, 60_000)) {
    return aviso(429, "Muitas solicitações seguidas. Espere um minuto e tente de novo.");
  }
  const { token } = await ctx.params;
  const pagina = await paginaDoLink(token);
  if (!pagina) return aviso(404, "Este link não está mais ativo. Fale com a Credios para receber um novo.");
  if (pagina.vencido) {
    return aviso(410, `Esta proposta venceu em ${dia(pagina.validaAte)}. Fale com a Credios para receber condições novas.`);
  }

  const q = Object.fromEntries(request.nextUrl.searchParams);
  const escolha = lerEscolha(q, pagina.inicial, pagina.condicoes, pagina.limites);
  const pdf = await renderSimulacaoCondominioLinkPdf({
    pagina,
    escolha,
    url: `${urlDoLink(token)}?${escolhaNaUrl(escolha)}`,
  });

  return new Response(Buffer.from(pdf), {
    headers: {
      ...CABECALHOS,
      "content-type": "application/pdf",
      // inline: o celular abre na hora, com o botão de compartilhar; "attachment" some na pasta de downloads (ou falha) dentro do WhatsApp.
      "content-disposition": `inline; filename="${nomeArquivoSimulacaoCondominio(pagina.condominio.nome, escolha.meses)}"`,
    },
  });
}
