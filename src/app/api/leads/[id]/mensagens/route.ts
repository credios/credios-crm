import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { leads as leadsTable } from "../../../../../../db/schema";
import { getAppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { chaveDaTarefa } from "@/lib/cadencia/tipos";
import { db } from "@/lib/db";
import { whatsappUrl } from "@/lib/formatters/phone";
import { urlWhatsapp } from "@/lib/leads/abrir-whatsapp";
import { registrarEnvio } from "@/lib/mensagens/envio";
import { montarPainel } from "@/lib/mensagens/painel";
import { TEXTO_MAX, textoFinal } from "@/lib/mensagens/texto-final";

type Ctx = { params: Promise<{ id: string }> };

/** Painel de mensagens prontas do lead (a Minha mesa busca ao abrir). */
export async function GET(_request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.perfil === "marketing") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "not found" }, { status: 404 });
  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, id)).limit(1);
  if (!lead) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!checkPermission(user, "lead.read", { type: "lead", consultorId: lead.consultorId })) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const { painel } = await montarPainel(lead, user);
  return NextResponse.json({ data: painel });
}

const envioSchema = z.object({
  /** Null = abrir a conversa sem mensagem pronta. */
  templateId: z.uuid().nullable(),
  /** O texto que a pessoa ajustou; sem ele, sai o do modelo. */
  texto: z.string().max(TEXTO_MAX, "Mensagem longa demais").nullish(),
  /** Segundo toque: mandar mesmo com trecho para completar. */
  confirmar: z.boolean().optional(),
  /** A tarefa que estava na tela (`chaveDaTarefa`), quando o envio parte dela. */
  tarefa: z.string().max(120).nullish(),
  /** Já saiu por fora (celular ou computador): só registra. */
  jaEnviei: z.boolean().optional(),
});

/**
 * Registra o envio de uma mensagem e devolve o endereço do WhatsApp com o texto.
 * Nada é registrado quando o lead não tem telefone, quando falta completar o
 * texto ou quando a tarefa da tela já foi feita por outra pessoa ou outra aba.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "not found" }, { status: 404 });
  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, id)).limit(1);
  if (!lead) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!checkPermission(user, "interacao.create", { type: "lead", consultorId: lead.consultorId })) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const parsed = envioSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Solicitação inválida. Atualize a página." }, { status: 400 });
  }
  const pedido = parsed.data;

  const base = whatsappUrl(lead.whatsapp);
  if (!base && !pedido.jaEnviei) {
    return NextResponse.json({ error: "Este lead não tem WhatsApp cadastrado." }, { status: 409 });
  }
  // "Já enviei" conta um fato: registra mesmo que a cópia do celular já tenha
  // dado a tarefa por feita (nesse caso, sem somar outro registro).
  if (pedido.tarefa && !pedido.jaEnviei && pedido.tarefa !== chaveDaTarefa(lead)) {
    return NextResponse.json(
      { error: "Esta tarefa já foi feita ou mudou. Atualize a página.", code: "tarefa_mudou" },
      { status: 409 },
    );
  }

  let texto: string | null = null;
  if (pedido.templateId) {
    const final = await textoFinal(lead, user, {
      templateId: pedido.templateId,
      texto: pedido.texto,
      // O que já saiu não volta: só registra.
      confirmar: pedido.confirmar || pedido.jaEnviei,
    });
    if (!final.ok && !(pedido.jaEnviei && final.corpo.texto)) {
      return NextResponse.json(final.corpo, { status: final.status });
    }
    texto = final.ok ? final.texto : (final.corpo.texto ?? null);
  }

  const r = await registrarEnvio({
    lead,
    usuarioId: user.id,
    templateId: pedido.templateId,
    texto,
    // "Já enviei" de uma aba antiga não faz a tarefa seguinte.
    daTarefa: !!pedido.tarefa && pedido.tarefa === chaveDaTarefa(lead),
    jaEnviei: !!pedido.jaEnviei,
  });
  return NextResponse.json({
    ok: true,
    ...r,
    waUrl: pedido.jaEnviei ? null : urlWhatsapp(base, texto),
  });
}
