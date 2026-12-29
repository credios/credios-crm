import { eq } from "drizzle-orm";
import { after, NextResponse, type NextRequest } from "next/server";

import { interacoes, leads as leadsTable } from "../../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { cadenciaDoStatus } from "@/lib/cadencia/config";
import {
  adiarPasso,
  avancarPasso,
  encerrarCadencia,
  iniciarCadencia,
  manterMaisSete,
  reagendarPorInteracao,
} from "@/lib/cadencia/engine";
import { ADIAR_MAX_DIAS, chaveDaTarefa, motivoPerdidoPadrao } from "@/lib/cadencia/tipos";
import { addDaysYmd, todayYmdBrt } from "@/lib/datetime/brt";
import { db } from "@/lib/db";
import { whatsappUrl } from "@/lib/formatters/phone";
import { onLeadStageChange } from "@/lib/google-ads/dispatcher";
import { urlWhatsapp } from "@/lib/leads/abrir-whatsapp";
import { notifyPartnerPortal } from "@/lib/notifications/portal-webhook";
import { corpoCongelado, reuniaoQueCongela } from "@/lib/reunioes/pendentes";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { aoEncerrarLead } from "@/lib/leads/encerramento";
import { registrarEnvio } from "@/lib/mensagens/envio";
import { TEXTO_MAX, textoFinal } from "@/lib/mensagens/texto-final";
import { aoReabrirLeadDeParceiro } from "@/lib/parceiros/comissoes";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";

type Ctx = { params: Promise<{ id: string }> };

// Ações da CADÊNCIA de follow-up (Minha mesa, Próximo passo e faxina). Todas de
// 1-2 toques; o motor decide o próximo passo. Nunca exige texto. Mensagem que
// parte da tela nova vai por /mensagens; `executar_mensagem` fica para a aba
// que estava aberta antes da publicação.

/** Toda ação pode mandar a tarefa que estava na tela (`chaveDaTarefa`). */
type Acao = { tarefa?: string | null } & (
  | { acao: "executar_mensagem"; livre?: boolean }
  /** `apoio`: a mensagem que a tela mostrou para o "não atendeu" (a da tarefa, na falta). */
  | { acao: "executar_ligacao"; resultado: "atendeu" | "nao_atendeu"; enviarMensagem?: boolean; apoio?: string }
  | { acao: "respondeu" }
  /** Sem `dias` nem `dia`: amanhã. `dia` em YYYY-MM-DD. */
  | { acao: "adiar"; dias?: number; dia?: string }
  | { acao: "pular" }
  /**
   * `despedida`: a mensagem opcional que sai junto (id do modelo), com o `texto`
   * ajustado. `jaEnviei`: ela já saiu pelo celular, só falta registrar.
   */
  | {
      acao: "decisao_perdido";
      motivo?: string;
      faxina?: boolean;
      despedida?: string;
      texto?: string;
      confirmar?: boolean;
      jaEnviei?: boolean;
    }
  | { acao: "decisao_desqualificado"; motivo: string; faxina?: boolean }
  | { acao: "decisao_manter"; nota?: string }
  | { acao: "faxina_retomar" }
);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ehUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** O dia para o qual dá para adiar: de amanhã até `ADIAR_MAX_DIAS`. */
function adiarAte(body: { dias?: number; dia?: string }): { dias: number } | { dia: string } | null {
  const hoje = todayYmdBrt();
  if (body.dia != null) {
    if (typeof body.dia !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.dia)) return null;
    // "2027-02-31" não existe.
    const valido = new Date(`${body.dia}T12:00:00Z`);
    if (Number.isNaN(valido.getTime()) || valido.toISOString().slice(0, 10) !== body.dia) return null;
    return body.dia > hoje && body.dia <= addDaysYmd(hoje, ADIAR_MAX_DIAS) ? { dia: body.dia } : null;
  }
  const dias = body.dias ?? 1;
  return Number.isInteger(dias) && dias >= 1 && dias <= ADIAR_MAX_DIAS ? { dias } : null;
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, id)).limit(1);
  if (!lead) return NextResponse.json({ error: "not found" }, { status: 404 });

  let body: Acao;
  try {
    body = (await request.json()) as Acao;
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const ehDecisao =
    body.acao === "decisao_perdido" || body.acao === "decisao_desqualificado";
  const permissao = ehDecisao ? "lead.change_status" : "interacao.create";
  if (!checkPermission(user, permissao, { type: "lead", consultorId: lead.consultorId })) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  if (body.tarefa && body.tarefa !== chaveDaTarefa(lead)) {
    return NextResponse.json(
      { error: "Esta tarefa já foi feita ou mudou. Atualize a página.", code: "tarefa_mudou" },
      { status: 409 },
    );
  }

  const agora = new Date();
  const base = whatsappUrl(lead.whatsapp);
  const cad = await cadenciaDoStatus(lead.status, lead.produto);
  const passo =
    lead.cadenciaPasso != null ? (cad?.passos[lead.cadenciaPasso] ?? null) : null;

  switch (body.acao) {
    // ── Executar passo de MENSAGEM: prepara texto, registra, avança, devolve wa.me ──
    case "executar_mensagem": {
      if (!passo || passo.tipo !== "mensagem") {
        return NextResponse.json({ error: "passo atual não é mensagem" }, { status: 409 });
      }
      if (!base) {
        return NextResponse.json({ error: "Este lead não tem WhatsApp cadastrado." }, { status: 409 });
      }
      // `livre`: a pessoa abriu a conversa sem a mensagem pronta e vai escrever
      // do jeito dela. Conta como a execução da tarefa do mesmo jeito.
      const templateId = body.livre === true ? null : passo.templateId;
      let texto: string | null = null;
      if (templateId) {
        const final = await textoFinal(lead, user, { templateId });
        if (!final.ok) return NextResponse.json(final.corpo, { status: final.status });
        texto = final.texto;
      }
      await registrarEnvio({ lead, usuarioId: user.id, templateId, texto, daTarefa: true, jaEnviei: false });
      return NextResponse.json({ ok: true, waUrl: urlWhatsapp(base, texto), mensagem: texto });
    }

    // ── Executar passo de LIGAÇÃO (opcionalmente com mensagem de apoio) ──
    case "executar_ligacao": {
      if (!passo || passo.tipo !== "ligacao") {
        return NextResponse.json({ error: "passo atual não é ligação" }, { status: 409 });
      }
      const atendeu = body.resultado === "atendeu";
      // "Não atendeu" com mensagem de apoio: a ligação e a mensagem saem no
      // mesmo toque. O texto é conferido ANTES de registrar qualquer coisa.
      let texto: string | null = null;
      const apoio =
        !atendeu && body.enviarMensagem && base
          ? ehUuid(body.apoio)
            ? body.apoio
            : passo.templateId
          : null;
      if (apoio) {
        const final = await textoFinal(lead, user, { templateId: apoio });
        if (!final.ok) return NextResponse.json(final.corpo, { status: final.status });
        texto = final.texto;
      }
      await db.insert(interacoes).values({
        leadId: id,
        autorId: user.id,
        tipo: "ligacao",
        conteudo: atendeu ? "Ligação: atendeu." : "Ligação: não atendeu.",
        metadata: {
          cadencia: true,
          cadencia_passo: lead.cadenciaPasso,
          passo_titulo: passo.titulo,
          atendeu,
        } as never,
      });
      if (apoio) {
        // A mensagem de apoio conclui a tarefa e traz os efeitos do contato.
        await registrarEnvio({ lead, usuarioId: user.id, templateId: apoio, texto, daTarefa: true, jaEnviei: false });
      } else {
        await db.update(leadsTable).set({ ultimoContato: agora }).where(eq(leadsTable.id, id));
        await resolveSlaAlertsForLead(id);
        // Não atendeu e sem mensagem: o cliente ainda não falou com ninguém.
        if (atendeu) await cederVezAoHumano(id, "contato_manual");
        await avancarPasso(lead, "executou");
      }
      return NextResponse.json({ ok: true, waUrl: apoio ? urlWhatsapp(base, texto) : null });
    }

    // ── Cliente respondeu (no WhatsApp pessoal do consultor) → conversa viva ──
    case "respondeu": {
      await db.insert(interacoes).values({
        leadId: id,
        autorId: user.id,
        tipo: "whatsapp_recebido",
        conteudo: null,
        metadata: { cadencia: true, respondeu: true } as never,
      });
      await db.update(leadsTable).set({ ultimoContato: agora }).where(eq(leadsTable.id, id));
      await resolveSlaAlertsForLead(id);
      // Cliente respondeu ao consultor = os dois já estão conversando.
      await cederVezAoHumano(id, "contato_manual");
      await reagendarPorInteracao(id);
      return NextResponse.json({ ok: true });
    }

    case "adiar": {
      const ate = adiarAte(body);
      if (!ate) {
        return NextResponse.json({ error: "Escolha um dia entre amanhã e seis meses." }, { status: 400 });
      }
      const quando = await adiarPasso(id, ate);
      return NextResponse.json({ ok: true, quando: quando.toISOString() });
    }

    case "pular": {
      await avancarPasso(lead, "pulou");
      return NextResponse.json({ ok: true });
    }

    // ── Decisões de fim de cadência (e faxina) ──
    case "decisao_perdido":
    case "decisao_desqualificado": {
      // 'fechado' é terminal protegido: sair dele (apagando banco/valor/
      // comissão) é admin-only — mesmo guard da rota canônica de status.
      if (lead.status === "fechado" && !checkPermission(user, "lead.close_or_reopen")) {
        return NextResponse.json(
          { error: "Somente admin pode reabrir/alterar um lead fechado." },
          { status: 403 },
        );
      }
      const congela = await reuniaoQueCongela(id, user);
      if (congela) return NextResponse.json(corpoCongelado(congela), { status: 409 });
      const novoStatus = body.acao === "decisao_perdido" ? "perdido" : "desqualificado";
      // Despedida opcional: o texto é conferido antes de encerrar qualquer coisa.
      let despedida: string | null = null;
      const jaEnviei = body.acao === "decisao_perdido" && body.jaEnviei === true;
      if (body.acao === "decisao_perdido" && body.despedida) {
        if (!base && !jaEnviei) {
          return NextResponse.json({ error: "Este lead não tem WhatsApp cadastrado." }, { status: 409 });
        }
        if (
          !ehUuid(body.despedida) ||
          (body.texto != null && (typeof body.texto !== "string" || body.texto.length > TEXTO_MAX))
        ) {
          return NextResponse.json({ error: "Solicitação inválida. Atualize a página." }, { status: 400 });
        }
        const final = await textoFinal(lead, user, {
          templateId: body.despedida,
          texto: body.texto,
          // O que já saiu não volta: só registra.
          confirmar: body.confirmar === true || jaEnviei,
        });
        if (!final.ok) return NextResponse.json(final.corpo, { status: final.status });
        despedida = final.texto;
        await registrarEnvio({
          lead,
          usuarioId: user.id,
          templateId: body.despedida,
          texto: despedida,
          daTarefa: false,
          jaEnviei,
        });
      }
      const motivo =
        (("motivo" in body && body.motivo) || "").trim() ||
        (novoStatus === "perdido" ? motivoPerdidoPadrao(lead.status) : "Outro");
      const [updated] = await db
        .update(leadsTable)
        .set({
          status: novoStatus,
          motivoDesqualificacao: motivo,
          bancoAprovador: null,
          valorLiberadoCentavos: null,
          comissaoCentavos: null,
          dataFechamento: null,
        })
        .where(eq(leadsTable.id, id))
        .returning();
      await db.insert(interacoes).values({
        leadId: id,
        autorId: user.id,
        tipo: "mudanca_status",
        conteudo: `Status alterado de ${lead.status} para ${novoStatus}`,
        metadata: {
          de: lead.status,
          para: novoStatus,
          motivo,
          cadencia: !body.faxina,
          faxina: !!body.faxina,
        } as never,
      });
      // Saiu de `fechado` → cancela a comissão de parceiro ainda não paga
      // (mesma regra da rota de status).
      if (lead.status === "fechado") {
        await aoReabrirLeadDeParceiro(id).catch((e) =>
          console.error("[cadencia] cancelamento de comissão falhou:", e),
        );
      }
      await encerrarCadencia(id);
      await resolveSlaAlertsForLead(id); // lead encerrado → some dos alertas
      // Decisão manual do consultor → o bot cede a vez (lead perdido não pode
      // continuar sendo atendido pela Heloísa se o cliente escrever).
      await cederVezAoHumano(id, "status_manual").catch(() => {});
      const meta = extractRequestMeta(request);
      after(() =>
        logAction(null, user.id, "lead_status_mudou", "lead", id, {
          de: lead.status,
          para: novoStatus,
          motivo,
          via: body.faxina ? "faxina" : "cadencia",
        }, meta),
      );
      if (updated) {
        after(() => notifyPartnerPortal(updated, novoStatus));
        after(() => onLeadStageChange(updated, novoStatus));
        // Cancela reuniões futuras; desqualificado também avisa o cliente
        // (Heloísa se janela aberta + e-mail educado).
        after(() => aoEncerrarLead(updated, novoStatus as "perdido" | "desqualificado"));
      }
      return NextResponse.json({ ok: true, waUrl: despedida && !jaEnviei ? urlWhatsapp(base, despedida) : null });
    }

    case "decisao_manter": {
      // A nota é opcional (owner, 25/12/2026): nunca exigir texto.
      const nota = typeof body.nota === "string" ? body.nota.trim().slice(0, 500) : "";
      await manterMaisSete(id);
      await db.insert(interacoes).values({
        leadId: id,
        autorId: user.id,
        tipo: "anotacao",
        conteudo: nota ? `Mantido por mais 7 dias: ${nota}` : "Mantido por mais 7 dias.",
        metadata: { cadencia: true, manter: true } as never,
      });
      return NextResponse.json({ ok: true });
    }

    // ── Faxina: retomar cadência (entra na fila a partir de amanhã) ──
    case "faxina_retomar": {
      const amanha = new Date(agora.getTime() + 24 * 60 * 60 * 1000);
      const ok = await iniciarCadencia(id, lead.status, { primeiraEm: amanha });
      await db.insert(interacoes).values({
        leadId: id,
        autorId: user.id,
        tipo: "evento_sistema",
        conteudo: ok
          ? "Faxina: cadência de follow-up retomada (volta pra fila amanhã)."
          : "Faxina: lead mantido (status sem cadência configurada).",
        metadata: { faxina: true, retomar: true } as never,
      });
      return NextResponse.json({ ok: true });
    }

    default:
      return NextResponse.json({ error: "ação inválida" }, { status: 400 });
  }
}
