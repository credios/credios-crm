import { NextResponse, type NextRequest } from "next/server";

import { getAppUser } from "@/lib/auth/get-app-user";
import { podeAtribuirParceiros } from "@/lib/parceiros/acesso";
import { leadsDaTransferencia } from "@/lib/parceiros/carteira";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/parceiros/[id]/transferencia — leads em aberto do parceiro, com a
// seleção padrão do que vai junto numa transferência.
export async function GET(_request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!podeAtribuirParceiros(user)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;
  return NextResponse.json({ leads: await leadsDaTransferencia(id) });
}
