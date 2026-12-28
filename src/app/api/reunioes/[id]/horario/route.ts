import { after, NextResponse, type NextRequest } from "next/server";

import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { carregarReuniao } from "@/lib/reunioes/acesso";
import { quandoFalado } from "@/lib/reunioes/desfecho";
import { impedeMudarHorario, lerHorario } from "@/lib/reunioes/horario";
import { mudarHorarioDaReuniao } from "@/lib/reunioes/mudar-horario";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

/**
 * Muda o horário de uma reunião marcada, para antes ou para depois (owner,
 * 28/12/2026). `avisarCliente` precisa vir `true` para algo sair ao cliente;
 * qualquer outra coisa é silêncio.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const carregada = await carregarReuniao(id, user);
  if (!carregada.ok) return NextResponse.json({ error: carregada.error }, { status: carregada.status });
  const { reuniao, lead } = carregada;

  let body: { novoInicio?: unknown; avisarCliente?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const novoInicio = lerHorario(body.novoInicio);
  const impede = impedeMudarHorario(reuniao, novoInicio);
  if (impede || !novoInicio) return NextResponse.json({ error: impede }, { status: 400 });
  const avisarCliente = body.avisarCliente === true;

  const r = await mudarHorarioDaReuniao({ reuniao, lead, novoInicio, avisarCliente, autor: user });
  if (!r.ok) {
    return r.motivo === "agenda"
      ? NextResponse.json(
          { error: "A agenda do Google não respondeu e nada mudou. Tente de novo em instantes." },
          { status: 502 },
        )
      : NextResponse.json(
          { error: "Esta reunião acabou de ser registrada ou mudada. Atualize a página." },
          { status: 409 },
        );
  }

  const meta = extractRequestMeta(request);
  after(() =>
    logAction(
      null,
      user.id,
      "reuniao_horario_mudou",
      "lead",
      lead.id,
      { reuniaoId: id, de: reuniao.inicio.toISOString(), para: novoInicio.toISOString(), avisarCliente },
      meta,
    ),
  );

  return NextResponse.json({
    ok: true,
    quando: quandoFalado(novoInicio),
    avisado: avisarCliente,
    // Só com e-mail o convite do Google chega ao cliente.
    temEmail: Boolean(lead.email),
    linkNovo: r.linkNovo ? r.meetLink : null,
  });
}
