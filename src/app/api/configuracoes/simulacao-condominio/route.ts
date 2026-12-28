import { eq } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { simulacaoCondominioConfig } from "../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import { saneSimulacaoCondominioConfig } from "@/lib/simulador/condominio-config";
import {
  getSimulacaoCondominioConfig,
  SIMULACAO_CONDOMINIO_CACHE_TAG,
} from "@/lib/simulador/config";
import { condicoesSchema } from "@/lib/validators/condominio-link";

// Juros por prazo e limites do crédito para condomínio: valem para o link do
// síndico e para o simulador do portal. O admin edita em
// /configuracoes/simulacao-condominio.

// Os prazos passam pela regra do próprio link: tudo o que se salva aqui pode virar link.
const configSchema = condicoesSchema
  .extend({
    validadeDias: z.number().int().min(1, "Validade mínima: 1 dia.").max(180, "Validade máxima: 180 dias."),
    valorMinimo: z.number().min(1_000, "Valor mínimo: R$ 1.000."),
    valorMaximo: z.number().positive(),
  })
  .refine((c) => c.valorMaximo > c.valorMinimo, {
    message: "O valor máximo precisa ser maior que o mínimo.",
  });

export async function GET() {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.perfil !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json({ data: await getSimulacaoCondominioConfig() });
}

export async function PUT(request: NextRequest) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.perfil !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = configSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "validation failed" },
      { status: 400 },
    );
  }

  const antes = await getSimulacaoCondominioConfig();
  const config = saneSimulacaoCondominioConfig(parsed.data);
  const [existing] = await db
    .select({ id: simulacaoCondominioConfig.id })
    .from(simulacaoCondominioConfig)
    .limit(1);
  if (existing) {
    await db
      .update(simulacaoCondominioConfig)
      .set({ config: config as never, updatedAt: new Date(), updatedBy: user.id })
      .where(eq(simulacaoCondominioConfig.id, existing.id));
  } else {
    await db.insert(simulacaoCondominioConfig).values({ config: config as never, updatedBy: user.id });
  }
  revalidateTag(SIMULACAO_CONDOMINIO_CACHE_TAG, { expire: 0 });

  after(() =>
    logAction(
      null,
      user.id,
      "simulacao_condominio_config_editada",
      "configuracao",
      null,
      { antes, depois: config },
      extractRequestMeta(request),
    ),
  );

  return NextResponse.json({ data: config });
}
