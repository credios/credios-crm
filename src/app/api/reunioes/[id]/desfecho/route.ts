import { and, eq } from "drizzle-orm";
import { after, NextResponse, type NextRequest } from "next/server";

import { interacoes, leads as leadsTable, reunioes, users } from "../../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { aoMudarStatusCadencia } from "@/lib/cadencia/engine";
import { desfechoReuniaoMoveLead } from "@/lib/cadencia/tipos";
import { atualizarHorarioEvento } from "@/lib/calendar/google";
import { capiEvento } from "@/lib/capi/dispatch";
import { db } from "@/lib/db";
import { onLeadStageChange } from "@/lib/google-ads/dispatcher";
import { validarLead } from "@/lib/leads/validacao";
import { notifyPartnerPortal } from "@/lib/notifications/portal-webhook";
import { ehCgi } from "@/lib/produtos";
import { abrirPromessa } from "@/lib/promessas/registrar";
import { carregarReuniao } from "@/lib/reunioes/acesso";
import {
  etapaDepoisDoRegistro,
  faltaNoResumo,
  quandoFalado,
  RESULTADOS,
  RESUMO_MAX,
  type ResultadoReuniao,
} from "@/lib/reunioes/desfecho";
import { duracaoDaReuniao, horarioAntecipado, lerHorario } from "@/lib/reunioes/horario";
import { agendarReuniao, reuniaoAtivaDoLead, rotuloReuniao } from "@/lib/sdr/agendar";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

// Registro OBRIGATÓRIO da reunião (owner, 25/12/2026). Quatro respostas:
//  - realizada: exige o resumo; o lead vai pra aguardando_documentacao.
//  - no_show (o cliente não veio): vai pra aguardando_resposta e o resgate começa.
//  - consultor_ausente (a falta foi nossa): não conta como contato nem como
//    falta do cliente; abre um "chame o cliente" com hora na Minha mesa.
//  - remarcada: marca a nova na agenda e fecha esta. Com `avisarCliente: false`
//    nada vai ao cliente, e a nova fica no mesmo evento e no mesmo link.
// Aconteceu antes da hora (owner, 28/12/2026): "realizada" vale para reunião que
// ainda não começou; o horário dela passa a ser o de agora. As outras três só
// depois do início (antes, o caminho é mudar o horário).
// Se o cliente já marcou outro horário sozinho, vale a reunião que ele marcou.
// Lead que JÁ avançou além da reunião (docs, negociação…) mantém a etapa.

const JA_REGISTRADA = { error: "Esta reunião já foi registrada.", code: "ja_registrada" } as const;

export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const carregada = await carregarReuniao(id, user);
  if (!carregada.ok) return NextResponse.json({ error: carregada.error }, { status: carregada.status });
  const { reuniao, lead } = carregada;

  let body: {
    resultado?: unknown;
    resumo?: unknown;
    nota?: unknown;
    novoInicio?: unknown;
    avisarCliente?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const resultado = RESULTADOS.find((r) => r === body.resultado);
  if (!resultado) return NextResponse.json({ error: "Diga se a reunião aconteceu." }, { status: 400 });

  const agora = new Date();
  if (reuniao.status !== "agendada") return NextResponse.json(JA_REGISTRADA, { status: 409 });
  // Realizada antes da hora: o horário antigo deixa de existir para o CRM.
  const antecipada = resultado === "realizada" ? horarioAntecipado(reuniao, agora) : null;
  if (reuniao.inicio > agora && !antecipada) {
    return NextResponse.json(
      { error: "Esta reunião ainda não começou. Se ela mudou de hora, use “Mudar horário”." },
      { status: 400 },
    );
  }

  const texto = typeof body.resumo === "string" ? body.resumo.trim().slice(0, RESUMO_MAX) : "";
  if (resultado === "realizada") {
    const falta = faltaNoResumo(texto);
    if (falta) return NextResponse.json({ error: falta }, { status: 400 });
  }
  const nota = typeof body.nota === "string" ? body.nota.trim().slice(0, 500) : "";

  let novoInicio: Date | null = null;
  if (resultado === "remarcada") {
    novoInicio = lerHorario(body.novoInicio);
    if (!novoInicio || novoInicio <= agora) {
      return NextResponse.json({ error: "Escolha um dia e um horário que ainda não passaram." }, { status: 400 });
    }
  }

  const quando = quandoFalado(reuniao.inicio, agora);
  const jaMarcada = resultado === "realizada" ? null : await reuniaoAtivaDoLead(lead.id);
  let nova: { rotulo: string; reuniaoId: string } | null = jaMarcada;
  if (resultado === "remarcada" && !nova) {
    // A nova nasce ANTES de fechar esta: se algo cair no meio, esta continua
    // aberta e a próxima tentativa encontra a que já foi marcada.
    try {
      nova = await marcarNova(reuniao, lead, novoInicio!, user, body.avisarCliente !== false);
    } catch (e) {
      console.error("[desfecho] remarcação falhou:", e);
      return NextResponse.json(
        { error: "Não consegui marcar na agenda do Google. Tente de novo em instantes." },
        { status: 502 },
      );
    }
  }

  const deveMover = desfechoReuniaoMoveLead(lead.status);
  const novoStatus = etapaDepoisDoRegistro(resultado, nova !== null, lead.status);
  const frase: Record<ResultadoReuniao, string> = {
    // Uma linha só: a mensagem ao cliente lê o resumo da segunda em diante.
    realizada: antecipada
      ? `✅ Reunião realizada antes do horário marcado (${rotuloReuniao(reuniao.inicio)}).`
      : "✅ Reunião realizada.",
    no_show: "❌ O cliente não veio à reunião.",
    consultor_ausente: "⚠️ A reunião não aconteceu: o consultor não conseguiu entrar.",
    remarcada: `🔁 Reunião remarcada para ${nova?.rotulo ?? "outra data"}.`,
  };
  const extra = resultado === "realizada" ? texto : nota;

  // Reunião, resumo e etapa entram juntos ou não entram: uma falha no meio não
  // pode dar a reunião por registrada e perder o que a pessoa escreveu.
  const gravado = await db.transaction(async (tx) => {
    // Só um registro vale: dois cliques, duas abas ou duas pessoas.
    const [fechada] = await tx
      .update(reunioes)
      .set({ status: resultado, ...antecipada, updatedAt: agora })
      .where(and(eq(reunioes.id, id), eq(reunioes.status, "agendada")))
      .returning({ id: reunioes.id });
    if (!fechada) return null;
    await tx.insert(interacoes).values({
      leadId: lead.id,
      autorId: user.id,
      // Ausência do consultor não é contato com o cliente.
      tipo: resultado === "consultor_ausente" ? "evento_sistema" : "reuniao",
      conteudo: extra ? `${frase[resultado]}\n${extra}` : frase[resultado],
      metadata: {
        reuniaoId: id,
        desfecho: resultado,
        quando: (antecipada?.inicio ?? reuniao.inicio).toISOString(),
        ...(antecipada ? { marcada_para: reuniao.inicio.toISOString() } : {}),
        ...(nova ? { novaReuniaoId: nova.reuniaoId } : {}),
      } as never,
    });
    if (!deveMover || lead.status === novoStatus) return { movido: null };
    const [movido] = await tx
      .update(leadsTable)
      .set({ status: novoStatus })
      .where(eq(leadsTable.id, lead.id))
      .returning();
    await tx.insert(interacoes).values({
      leadId: lead.id,
      // Mudança de etapa com autor conta como contato do consultor (§16): na
      // ausência dele ninguém falou com o cliente, então sai sem autor.
      autorId: resultado === "consultor_ausente" ? null : user.id,
      tipo: "mudanca_status",
      conteudo: `Status alterado de ${lead.status} para ${novoStatus}`,
      metadata: { de: lead.status, para: novoStatus, desfecho_reuniao: resultado } as never,
    });
    return { movido: movido ?? null };
  });
  if (!gravado) return NextResponse.json(JA_REGISTRADA, { status: 409 });

  const { movido } = gravado;
  const autorId = user.id;
  if (movido) {
    after(() => notifyPartnerPortal(movido, novoStatus));
    after(() => onLeadStageChange(movido, novoStatus));
  }
  // Daqui em diante o registro já valeu: o que falhar vai para o log.
  try {
    await depoisDoRegistro();
  } catch (e) {
    console.error(`[desfecho] reunião ${id} registrada, mas um passo seguinte falhou:`, e);
  }

  async function depoisDoRegistro() {
    if (deveMover) {
      // primeiraEm explícito: o passo pós-reunião (pedir docs / reconvite) cobra
      // AGORA — sem o guard de contato recente do início de cadência. Etapa sem
      // cadência (reunião agendada) só limpa a anterior.
      await aoMudarStatusCadencia(lead.id, novoStatus, { primeiraEm: agora });
    }

    if (resultado === "realizada" || resultado === "remarcada") {
      // Falou com o cliente: vale a hora da reunião, não a do registro.
      const falou = resultado === "realizada" && reuniao.fim < agora ? reuniao.fim : agora;
      if (!lead.ultimoContato || lead.ultimoContato < falou) {
        await db.update(leadsTable).set({ ultimoContato: falou }).where(eq(leadsTable.id, lead.id));
      }
      await resolveSlaAlertsForLead(lead.id);
    }
    if (resultado === "consultor_ausente") {
      const [dono] = await db
        .select({ id: users.id, nome: users.nome, email: users.email })
        .from(users)
        .where(eq(users.id, lead.consultorId ?? reuniao.consultorId ?? autorId))
        .limit(1);
      await abrirPromessa({
        leadId: lead.id,
        consultor: dono ?? null,
        motivo: "consultor_ausente",
        assunto: `O cliente ficou sem a reunião de ${quando}: peça desculpas e ${
            nova ? `confirme a de ${nova.rotulo}` : "ofereça outro horário"
          }.`,
        silenciosa: true,
      });
    } else {
      // Registrar é ação do consultor → a Heloísa sai (§16).
      await cederVezAoHumano(lead.id, "status_manual").catch(() => {});
    }
  }

  if (antecipada) after(() => liberarHorarioNaAgenda(reuniao, antecipada));

  if (resultado === "realizada" && ehCgi(lead)) {
    // Marco de mídia: a data é a da reunião, não a do registro.
    const feita = reuniao.fim < agora ? reuniao.fim : agora;
    after(() => capiEvento(lead, "MeetingDone", { origem: "crm", quando: feita }));
    after(() => validarLead(lead, user.id));
  }

  const meta = extractRequestMeta(request);
  after(() =>
    logAction(null, user.id, "reuniao_desfecho", "lead", lead.id, { reuniaoId: id, resultado }, meta),
  );

  return NextResponse.json({
    ok: true,
    resultado,
    novoStatus: deveMover ? novoStatus : lead.status,
    // Remarcou, mas o cliente já tinha escolhido outro horário: valeu o dele.
    mantida:
      resultado === "remarcada" && jaMarcada && jaMarcada.inicio.getTime() !== novoInicio?.getTime()
        ? jaMarcada.rotulo
        : null,
  });
}

/**
 * O evento do Google vai para a hora em que a reunião aconteceu, sem avisar
 * ninguém: o horário antigo fica livre e o celular do cliente não toca.
 */
async function liberarHorarioNaAgenda(
  reuniao: typeof reunioes.$inferSelect,
  real: { inicio: Date; fim: Date },
) {
  if (!reuniao.googleEventId || !reuniao.consultorId) return;
  try {
    const [dono] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, reuniao.consultorId))
      .limit(1);
    if (!dono) return;
    await atualizarHorarioEvento(
      dono.email,
      reuniao.googleEventId,
      real.inicio.toISOString(),
      real.fim.toISOString(),
      { avisar: false },
    );
  } catch (e) {
    console.error(`[desfecho] agenda da reunião ${reuniao.id} não acompanhou:`, e);
  }
}

/** Marca a nova reunião com a mesma duração, na agenda de quem fez a primeira. */
async function marcarNova(
  reuniao: typeof reunioes.$inferSelect,
  lead: typeof leadsTable.$inferSelect,
  inicio: Date,
  user: { id: string; email: string },
  avisarCliente: boolean,
) {
  const [dono] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(and(eq(users.id, reuniao.consultorId ?? user.id), eq(users.ativo, true)))
    .limit(1);
  const quem = dono ?? { id: user.id, email: user.email };
  return agendarReuniao({
    leadId: lead.id,
    leadNome: lead.nome,
    consultorId: quem.id,
    consultorEmail: quem.email,
    clienteEmail: lead.email,
    inicioISO: inicio.toISOString(),
    fimISO: new Date(inicio.getTime() + duracaoDaReuniao(reuniao)).toISOString(),
    marcadaPor: "consultor",
    avisarCliente,
    // Sem convite novo, o cliente só tem o link antigo: a nova fica nele.
    ...(!avisarCliente && dono && reuniao.googleEventId
      ? { evento: { id: reuniao.googleEventId, meetLink: reuniao.meetLink } }
      : {}),
  });
}
