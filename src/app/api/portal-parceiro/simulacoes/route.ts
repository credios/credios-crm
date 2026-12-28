import { NextResponse, type NextRequest } from "next/server";

import { erro, lerJson, limitar, origemInvalida } from "@/lib/portal-parceiro/http";
import { getParceiroSessao } from "@/lib/portal-parceiro/sessao";
import { criarSimulacao, produtosSimulaveis } from "@/lib/portal-parceiro/simulacoes";
import { PRODUTO_LABEL } from "@/lib/produtos";
import { simulacaoParceiroSchema } from "@/lib/validators/simulacao-parceiro";

// POST /api/portal-parceiro/simulacoes: o parceiro gera uma simulação de um
// produto habilitado para ele. Não exige contrato assinado. Taxas e prazos vêm
// da configuração do admin e o parceiro_id vem SEMPRE da sessão.
export async function POST(request: NextRequest) {
  if (origemInvalida(request)) return erro("forbidden", 403);
  const sessao = await getParceiroSessao();
  if (!sessao) return erro("unauthorized", 401);
  const limite = limitar(request, `simulacoes:${sessao.parceiroId}`, 60, 60 * 60_000);
  if (limite) return limite;

  const parsed = simulacaoParceiroSchema.safeParse(await lerJson(request));
  if (!parsed.success) {
    const campos: Record<string, string> = {};
    for (const i of parsed.error.issues) campos[i.path.join(".") || "form"] ??= i.message;
    return erro("Confira os campos destacados.", 400, { campos });
  }
  const { produto } = parsed.data;
  if (!produtosSimulaveis(sessao).includes(produto)) {
    return erro(`${PRODUTO_LABEL[produto]} não está habilitado para você. Escreva para parceiros@credios.com.br.`, 403);
  }

  const r = await criarSimulacao(sessao, parsed.data);
  if (!r.ok) return erro(r.erro, 422, r.campos ? { campos: r.campos } : undefined);
  return NextResponse.json({ data: { id: r.id, codigo: r.codigo } }, { status: 201 });
}
