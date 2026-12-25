import { and, eq, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { interacoes, leads as leadsTable, users } from "../../../../../../db/schema";
import { getAppUser } from "@/lib/auth/get-app-user";
import { cadenciaDoStatus } from "@/lib/cadencia/config";
import { avancarPasso, reagendarPorInteracao } from "@/lib/cadencia/engine";
import { db } from "@/lib/db";
import { ehCgi } from "@/lib/produtos";
import { abrirPromessa } from "@/lib/promessas/registrar";
import { carregarReuniao } from "@/lib/reunioes/acesso";
import { diaFuturo } from "@/lib/reunioes/mensagem-texto";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";

type Ctx = { params: Promise<{ id: string }> };

const FMT_YMD = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

/**
 * O consultor abriu o WhatsApp com a mensagem: registra o contato e, se pediu,
 * cria o lembrete do dia em que combinou voltar a falar. `semEnviar` cria só o
 * lembrete.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const r = await carregarReuniao(id, user);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const { reuniao, lead } = r;

  let body: { texto?: unknown; retorno?: unknown; semEnviar?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const texto = typeof body.texto === "string" ? body.texto.trim().slice(0, 4000) : "";
  const enviar = body.semEnviar !== true;
  if (enviar && !texto) return NextResponse.json({ error: "A mensagem está vazia." }, { status: 400 });

  if (enviar) {
    const [ja] = await db
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, lead.id),
          eq(interacoes.tipo, "whatsapp_enviado"),
          sql`${interacoes.metadata} ->> 'mensagem_reuniao' = ${id}`,
        ),
      )
      .limit(1);
    if (!ja) {
      const agora = new Date();
      await db.insert(interacoes).values({
        leadId: lead.id,
        autorId: user.id,
        tipo: "whatsapp_enviado",
        conteudo: "Mensagem depois da reunião enviada pelo WhatsApp.",
        metadata: { mensagem_reuniao: id, mensagem: texto } as never,
      });
      await db.update(leadsTable).set({ ultimoContato: agora }).where(eq(leadsTable.id, lead.id));
      await resolveSlaAlertsForLead(lead.id);
      await cederVezAoHumano(lead.id, "contato_manual");
      // A mensagem já fez o que o primeiro passo da cadência pediria (link dos
      // documentos ou da agenda): o passo anda. Sem link, só respira 2 dias.
      const passo =
        lead.cadenciaPasso != null
          ? (await cadenciaDoStatus(lead.status, lead.produto))?.passos[lead.cadenciaPasso]
          : null;
      if (passo?.tipo === "mensagem" && /\/(portal|agendar)\//.test(texto)) await avancarPasso(lead, "executou");
      else await reagendarPorInteracao(lead.id);
    }
  }

  // Depois do contato: a promessa se cumpre com qualquer contato posterior a ela.
  const dia = diaFuturo(body.retorno, FMT_YMD.format(new Date()));
  let lembrete = false;
  if (dia && ehCgi(lead)) {
    const [dono] = await db
      .select({ id: users.id, nome: users.nome, email: users.email })
      .from(users)
      .where(eq(users.id, reuniao.consultorId ?? user.id))
      .limit(1);
    lembrete = !!(await abrirPromessa({
      leadId: lead.id,
      consultor: dono ?? null,
      motivo: "combinado_reuniao",
      assunto: "Você combinou na reunião que voltaria a falar com o cliente neste dia.",
      pedido: `${dia}T10:00`,
    }));
  }
  return NextResponse.json({ ok: true, lembrete });
}
