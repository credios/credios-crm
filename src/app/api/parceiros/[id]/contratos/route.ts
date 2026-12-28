import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { parceiros } from "../../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import { podeDefinirComercial, podeGerirParceiro } from "@/lib/parceiros/acesso";
import { emitirContrato } from "@/lib/parceiros/emissao";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/parceiros/[id]/contratos — "Emitir contrato" (CGI, condomínio ou
// os dois). Responsável pelo parceiro, gerente ou admin; mudar a comissão e a
// identidade depois do convite: só admin.

const schema = z.object({
  produtos: z.array(z.enum(["CGI", "CONDOMINIO"])).min(1).max(2),
  // Percentual combinado em bps. null = tabela da Credios; ausente = como está
  // no cadastro.
  comissaoCgiBps: z.number().int().min(0).max(10_000).nullable().optional(),
  comissaoCondominioBps: z.number().int().min(0).max(10_000).nullable().optional(),
  dados: z
    .object({
      cpfCnpj: z.string().max(20).nullable().optional(),
      email: z.string().email().max(160).nullable().optional(),
      empresa: z.string().max(160).nullable().optional(),
      representanteNome: z.string().max(160).nullable().optional(),
      representanteCpf: z.string().max(20).nullable().optional(),
    })
    .optional(),
});

export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const [p] = await db
    .select({
      consultorId: parceiros.consultorId,
      comissaoPadraoBps: parceiros.comissaoPadraoBps,
      comissaoCondominioBps: parceiros.comissaoCondominioBps,
    })
    .from(parceiros)
    .where(eq(parceiros.id, id))
    .limit(1);
  if (!p || !podeGerirParceiro(user, p)) {
    return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "dados inválidos" },
      { status: 400 },
    );
  }
  const data = parsed.data;
  const admin = podeDefinirComercial(user);
  // Quem não é admin emite com o que já está no cadastro: o percentual combinado
  // ou, sem ele, a tabela da Credios (null). Trocar um pelo outro é do admin.
  const mudaCgi =
    data.comissaoCgiBps !== undefined && data.comissaoCgiBps !== p.comissaoPadraoBps;
  const mudaCond =
    data.comissaoCondominioBps !== undefined &&
    data.comissaoCondominioBps !== p.comissaoCondominioBps;
  if (!admin && (mudaCgi || mudaCond)) {
    return NextResponse.json(
      { error: "Só o administrador muda a comissão do parceiro." },
      { status: 403 },
    );
  }

  const meta = extractRequestMeta(request);
  const r = await emitirContrato(
    id,
    {
      produtos: data.produtos,
      ...(admin
        ? { comissaoCgiBps: data.comissaoCgiBps, comissaoCondominioBps: data.comissaoCondominioBps }
        : {}),
      dados: data.dados,
    },
    { id: user.id, nome: user.nome, podeMudarIdentidade: admin },
  );
  void logAction(null, user.id, "parceiro_contrato_emitido", "parceiro", id, {
    ok: r.ok,
    produtos: data.produtos,
  }, meta);
  if (!r.ok) return NextResponse.json({ error: r.erro, faltando: r.faltando }, { status: 400 });
  return NextResponse.json({ ok: true, contratoId: r.contratoId, avisado: r.avisado });
}
