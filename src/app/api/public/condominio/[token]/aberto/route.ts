import { NextResponse, type NextRequest } from "next/server";

import { getAppUser } from "@/lib/auth/get-app-user";
import { registrarAcesso } from "@/lib/condominio/link";
import { clientIp, rateLimit } from "@/lib/rate-limit";

type Ctx = { params: Promise<{ token: string }> };

/**
 * A página do condomínio avisa que abriu. Quem está logado no CRM não conta: a
 * equipe confere o próprio link. A resposta é a mesma em todos os casos.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const { token } = await params;
  if (rateLimit(`condominio-aberto:${clientIp(request.headers)}`, 30, 60_000) && !(await getAppUser())) {
    await registrarAcesso(token);
  }
  return new NextResponse(null, { status: 204 });
}
