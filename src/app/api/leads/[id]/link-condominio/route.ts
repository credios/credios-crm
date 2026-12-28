import { eq } from "drizzle-orm";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { interacoes, leads as leadsTable, statusLeadConfig } from "../../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { desativarLink, linkDoLead, salvarLink } from "@/lib/condominio/link";
import { dia, dinheiro, porcento } from "@/lib/condominio/textos";
import { db } from "@/lib/db";
import { getSimulacaoCondominioConfig } from "@/lib/simulador/config";
import { condominioLinkSchema } from "@/lib/validators/condominio-link";

type Ctx = { params: Promise<{ id: string }> };

const erro = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Quem pode mexer no link deste lead. Devolve a recusa pronta quando não pode. */
async function acessar({ params }: Ctx, acao: "lead.read" | "lead.update") {
  const user = await getAppUser();
  if (!user) return { recusa: erro("unauthorized", 401) };
  // Marketing lê o lead, mas não opera (telas operacionais fechadas, §5).
  if (user.perfil === "marketing") return { recusa: erro("forbidden", 403) };

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return { recusa: erro("not found", 404) };
  const [lead] = await db
    .select({
      id: leadsTable.id,
      consultorId: leadsTable.consultorId,
      produto: leadsTable.produto,
      encerrado: statusLeadConfig.eTerminal,
    })
    .from(leadsTable)
    .leftJoin(statusLeadConfig, eq(statusLeadConfig.key, leadsTable.status))
    .where(eq(leadsTable.id, id))
    .limit(1);
  if (!lead) return { recusa: erro("not found", 404) };
  if (!checkPermission(user, acao, { type: "lead", consultorId: lead.consultorId })) {
    return { recusa: erro("forbidden", 403) };
  }
  if (lead.produto !== "CONDOMINIO") {
    return { recusa: erro("O link de simulação existe só para condomínio.", 422) };
  }
  return { user, lead };
}

/**
 * Histórico do lead e auditoria. Nunca o endereço nem o token: quem lê o
 * histórico não deve conseguir abrir a página do cliente a partir dele.
 */
async function registrar(
  request: NextRequest,
  { leadId, userId }: { leadId: string; userId: string },
  kind: "link_condominio_gerado" | "link_condominio_atualizado" | "link_condominio_desativado",
  conteudo: string,
  dados: Record<string, unknown> = {},
) {
  // O link já mudou no banco: falhar aqui não pode virar erro para a equipe.
  await db
    .insert(interacoes)
    .values({
      leadId,
      autorId: userId,
      tipo: "evento_sistema",
      conteudo,
      metadata: { kind, ...dados } as never,
    })
    .catch((e) => console.error("[link-condominio] evento não gravado:", e));

  after(() => logAction(null, userId, kind, "lead", leadId, dados, extractRequestMeta(request)));
}

/** GET /api/leads/[id]/link-condominio — o link em vigor, ou null. */
export async function GET(_request: NextRequest, ctx: Ctx) {
  const r = await acessar(ctx, "lead.read");
  if (r.recusa) return r.recusa;
  return NextResponse.json({ link: await linkDoLead(r.lead.id) });
}

/** POST — gera o link ou muda as condições (mesmo endereço, 60 dias de novo). */
export async function POST(request: NextRequest, ctx: Ctx) {
  const r = await acessar(ctx, "lead.update");
  if (r.recusa) return r.recusa;
  if (r.lead.encerrado) return erro("Lead encerrado. Reabra o lead para gerar o link.", 422);

  const parsed = condominioLinkSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return erro(parsed.error.issues[0]?.message ?? "Confira os campos e tente de novo.", 400);
  }
  const { valorInicialCentavos, prazos } = parsed.data;
  if (valorInicialCentavos !== null) {
    const { valorMinimo, valorMaximo } = await getSimulacaoCondominioConfig();
    if (valorInicialCentavos < valorMinimo * 100 || valorInicialCentavos > valorMaximo * 100) {
      return erro(`Use um valor inicial entre ${dinheiro(valorMinimo)} e ${dinheiro(valorMaximo)}.`, 400);
    }
  }

  const { link, novo } = await salvarLink({
    leadId: r.lead.id,
    condicoes: { prazos },
    valorInicialCentavos,
    userId: r.user.id,
  });

  await registrar(
    request,
    { leadId: r.lead.id, userId: r.user.id },
    novo ? "link_condominio_gerado" : "link_condominio_atualizado",
    [
      `${novo ? "Link de simulação do síndico gerado" : "Taxas do link do síndico atualizadas"} (válido até ${dia(link.validaAte)})`,
      [
        ...(valorInicialCentavos ? [dinheiro(valorInicialCentavos / 100)] : []),
        ...prazos.map((p) => `${p.meses}m a ${porcento(p.taxaAm)} a.m.`),
      ].join(" · "),
    ].join("\n"),
    {
      gerada_em: link.geradaEm,
      valida_ate: link.validaAte,
      valor_inicial: valorInicialCentavos === null ? null : valorInicialCentavos / 100,
      prazos: prazos.map((p) => ({ meses: p.meses, taxa_am: p.taxaAm })),
    },
  );

  return NextResponse.json({ link, novo });
}

/** DELETE — desativa o link. Repetir não é erro: já estava desativado. */
export async function DELETE(request: NextRequest, ctx: Ctx) {
  const r = await acessar(ctx, "lead.update");
  if (r.recusa) return r.recusa;

  if (await desativarLink(r.lead.id)) {
    await registrar(
      request,
      { leadId: r.lead.id, userId: r.user.id },
      "link_condominio_desativado",
      "Link de simulação do síndico desativado",
    );
  }
  return NextResponse.json({ link: null });
}
