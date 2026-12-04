import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { extractRequestMeta } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { podeAtribuirParceiros } from "@/lib/parceiros/acesso";
import { transferirParceiros } from "@/lib/parceiros/carteira";

// POST /api/parceiros/transferir — transfere parceiros (um ou vários) para um
// responsável, ou devolve à triagem (consultorId null). Admin e gerente.
// Sem `leadIds`, cada parceiro leva a seleção padrão de leads em aberto.

const schema = z.object({
  parceiroIds: z.array(z.uuid()).min(1).max(500),
  consultorId: z.uuid().nullable(),
  motivo: z.string().max(300).nullable().optional(),
  leadIds: z.array(z.uuid()).max(500).optional(),
});

export async function POST(request: NextRequest) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!podeAtribuirParceiros(user)) {
    return NextResponse.json(
      { error: "Só administradores e gerentes transferem parceiros." },
      { status: 403 },
    );
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "dados inválidos" },
      { status: 400 },
    );
  }
  const r = await transferirParceiros({
    parceiroIds: parsed.data.parceiroIds,
    novoResponsavelId: parsed.data.consultorId,
    autor: { id: user.id, nome: user.nome },
    motivo: parsed.data.motivo ?? null,
    leadIds: parsed.data.leadIds,
    meta: extractRequestMeta(request),
  });
  if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.status });
  return NextResponse.json(r);
}
