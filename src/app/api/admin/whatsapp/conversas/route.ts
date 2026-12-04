import { NextResponse, type NextRequest } from "next/server";

import { adminDaCaixa, SEM_CACHE } from "@/lib/whatsapp/inbox/acesso";
import {
  contarEsperandoPorNumero,
  FILTROS,
  listarConversas,
  type FiltroConversas,
} from "@/lib/whatsapp/inbox/consultas";
import { numeroDaCaixa } from "@/lib/whatsapp/inbox/numeros";

/**
 * GET /api/admin/whatsapp/conversas?numero=&filtro=&q=&cursor=
 * Lista de conversas de um número da caixa de entrada (admin). A primeira
 * página traz também quantas conversas esperam resposta em cada número.
 */
export async function GET(request: NextRequest) {
  const acesso = await adminDaCaixa();
  if ("resposta" in acesso) return acesso.resposta;

  const url = new URL(request.url);
  const numero = numeroDaCaixa(url.searchParams.get("numero"));
  const filtroBruto = url.searchParams.get("filtro") ?? "todas";
  const filtro: FiltroConversas = (FILTROS as string[]).includes(filtroBruto)
    ? (filtroBruto as FiltroConversas)
    : "todas";
  const cursor = url.searchParams.get("cursor");

  try {
    const [lista, esperando] = await Promise.all([
      listarConversas({ numero: numero.id, filtro, busca: url.searchParams.get("q"), cursor }),
      cursor ? Promise.resolve(null) : contarEsperandoPorNumero(),
    ]);
    return NextResponse.json(
      { ...lista, numero: numero.id, esperando: esperando?.porNumero ?? null },
      { headers: SEM_CACHE },
    );
  } catch (e) {
    console.error("[whatsapp/inbox] lista falhou:", e);
    return NextResponse.json({ error: "Não foi possível carregar as conversas." }, { status: 500 });
  }
}
