import { and, eq } from "drizzle-orm";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { leads, users } from "../../../../../../db/schema";
import { NUMERO_HELOISA } from "@/components/portal/textos";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { linkDoLead } from "@/lib/condominio/link";
import { nomeArquivoPassoAPasso, renderPassoAPassoPdf } from "@/lib/condominio/passo-a-passo-pdf";
import { db } from "@/lib/db";
import { quemFala } from "@/lib/leads/numero-consultor";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/leads/[id]/passo-a-passo — PDF de uma página com os documentos e as
 * etapas do crédito, para mandar ao síndico. Fica só no audit log: baixar o
 * arquivo não é contato com o cliente.
 */
export async function GET(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Marketing não opera o lead (telas operacionais fechadas, §5).
  if (user.perfil === "marketing") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "not found" }, { status: 404 });
  const [lead] = await db
    .select({
      nome: leads.nome,
      produto: leads.produto,
      consultorId: leads.consultorId,
      consultorNome: users.nome,
      consultorEmail: users.email,
    })
    .from(leads)
    .leftJoin(users, and(eq(users.id, leads.consultorId), eq(users.ativo, true)))
    .where(eq(leads.id, id))
    .limit(1);
  if (!lead) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (!checkPermission(user, "lead.read", { type: "lead", consultorId: lead.consultorId })) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (lead.produto !== "CONDOMINIO") {
    return NextResponse.json({ error: "Passo a passo disponível só para condomínio." }, { status: 422 });
  }

  // Só o número de trabalho; sem ele, o WhatsApp geral (igual à página do link).
  const fala =
    lead.consultorNome && lead.consultorEmail
      ? quemFala({ nome: lead.consultorNome, email: lead.consultorEmail })
      : null;
  // Sem o link o PDF continua útil: falha aqui não impede o arquivo.
  const link = await linkDoLead(id).catch(() => null);
  const linkSimulacao = link && !link.vencido ? link.url : null;

  const pdf = await renderPassoAPassoPdf({
    nome: lead.nome,
    contato: fala?.numero ? { nome: fala.nome, numero: fala.numero } : { nome: null, numero: NUMERO_HELOISA },
    linkSimulacao,
  });

  after(() =>
    logAction(
      null,
      user.id,
      "passo_a_passo_gerado",
      "lead",
      id,
      { com_link: linkSimulacao !== null },
      extractRequestMeta(request),
    ),
  );

  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${nomeArquivoPassoAPasso(lead.nome)}"`,
      "cache-control": "private, no-store",
    },
  });
}
