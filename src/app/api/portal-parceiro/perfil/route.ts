import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { parceiroInteracoes, parceiros } from "../../../../../db/schema";
import { db } from "@/lib/db";
import { conferirSenhaDoLogado } from "@/lib/portal-parceiro/conta";
import { sendAvisoSegurancaParceiroEmail } from "@/lib/portal-parceiro/email";
import { erro, lerJson, limitar, origemInvalida } from "@/lib/portal-parceiro/http";
import { getParceiroSessao } from "@/lib/portal-parceiro/sessao";

const schema = z.object({
  pixChave: z.string().trim().min(3).max(160),
  senhaAtual: z.string().min(1).max(200),
});

// PATCH /api/portal-parceiro/perfil — o parceiro atualiza a própria chave PIX.
// É pra onde a comissão é paga, então exige a senha de novo (sessão roubada
// não redireciona pagamento) e fica registrado na ficha pro admin ver.
export async function PATCH(request: NextRequest) {
  if (origemInvalida(request)) return erro("forbidden", 403);
  const sessao = await getParceiroSessao();
  if (!sessao) return erro("unauthorized", 401);
  const limite = limitar(request, "perfil", 10, 15 * 60_000);
  if (limite) return limite;

  const parsed = schema.safeParse(await lerJson(request));
  if (!parsed.success) return erro("Informe a chave PIX e a sua senha.");

  // Mesma trava do login: 5 erros seguidos bloqueiam por 15 minutos.
  const conferida = await conferirSenhaDoLogado(sessao.usuarioId, parsed.data.senhaAtual);
  if (!conferida.ok) return erro(conferida.erro);

  await db
    .update(parceiros)
    .set({ pixChave: parsed.data.pixChave, updatedAt: new Date() })
    .where(eq(parceiros.id, sessao.parceiroId));
  await db.insert(parceiroInteracoes).values({
    parceiroId: sessao.parceiroId,
    autorId: null,
    tipo: "evento_sistema",
    conteudo: "Parceiro alterou a chave PIX pelo portal. Confirme com ele antes do próximo pagamento.",
    metadata: { kind: "pix_alterado_pelo_parceiro" },
  });
  // Aviso ao parceiro: se não foi ele, sabe na hora (é para onde vai o dinheiro).
  await sendAvisoSegurancaParceiroEmail({
    nome: conferida.nome,
    email: conferida.email,
    oque: "pix",
  }).catch(() => {});
  return NextResponse.json({ ok: true });
}
