import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { parceiroContratoEventos, parceiroConversas, parceiroInteracoes } from "../../../db/schema";
import { db } from "@/lib/db";
import { convidarParceiro } from "@/lib/portal-parceiro/conta";
import { coberturaDoContrato } from "@/lib/portal-parceiro/contrato/modelo";
import {
  sendLembreteContratoEmail,
  sendLembreteNotaFiscalEmail,
} from "@/lib/portal-parceiro/email";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";

import { podeSerResponsavel } from "./acesso";
import { alertasDeParceiros } from "./alertas";
import { heloisaAtendeParceiros } from "./atribuicao";
import { sendResumoSemanalCarteiraEmail } from "./email";

// Lembretes automáticos do programa de parceiros (plano de 04/12/2026, fase C),
// rodados uma vez por dia pelo cron /api/cron/parceiros-lembretes:
//   1. contrato emitido e não assinado: lembrete no 3º e no 7º dia (no máximo 2)
//   2. comissão a pagar de PJ sem nota fiscal há 5 dias: um por semana, até 3
//   3. às segundas, resumo da carteira para cada responsável
//
// Quem conversa com a Heloísa também é lembrado do contrato pelo WhatsApp (cron
// heloisa-parceiros, de hora em hora). Os dois canais não falam no mesmo dia: o
// e-mail espera 24 horas depois da última mensagem da conversa e, quando sai,
// empurra o próximo lembrete do WhatsApp. "Pare" vale para os dois.

/** Lembretes de contrato a enviar hoje: devolve quantos saíram. */
export async function lembrarContratosParados(): Promise<number> {
  const pendentes = await db.execute<{
    contrato_id: string;
    parceiro_id: string;
    nome: string;
    email: string | null;
    whatsapp: string | null;
    versao_modelo: number;
    produtos: string[] | null;
    dias: number;
    lembretes: number;
    tem_senha: boolean;
    portal_acesso: string;
  }>(sql`
    SELECT c.id AS contrato_id, p.id AS parceiro_id, p.nome, p.email, p.whatsapp, c.versao_modelo, c.produtos,
           floor(extract(epoch FROM now() - c.created_at) / 86400)::int AS dias,
           (SELECT count(*)::int FROM public.parceiro_contrato_eventos e
             WHERE e.contrato_id = c.id AND e.evento = 'REMINDER_SENT') AS lembretes,
           (pu.senha_hash IS NOT NULL) AS tem_senha,
           p.portal_acesso
    FROM public.parceiro_contratos c
    JOIN public.parceiros p ON p.id = c.parceiro_id
    LEFT JOIN public.parceiro_usuarios pu ON pu.parceiro_id = p.id
    WHERE c.status IN ('enviado', 'visualizado')
      AND p.status NOT IN ('perdido', 'encerrado')
      AND p.portal_acesso <> 'suspenso'
      AND p.email IS NOT NULL
      AND c.created_at < now() - interval '3 days'
      AND NOT EXISTS (
        SELECT 1 FROM public.parceiro_conversas h
        WHERE h.parceiro_id = p.id
          AND (h.situacao = 'parou'
            OR (h.situacao = 'ativa' AND h.etapa IN ('aguardando_senha', 'aguardando_assinatura')
              AND greatest(h.ultima_recebida_em, h.ultimo_lembrete_em) > now() - interval '24 hours')))
  `);

  let enviados = 0;
  const comHeloisa = pendentes.length > 0 && (await heloisaAtendeParceiros());
  for (const c of pendentes) {
    // 1º lembrete a partir do 3º dia; 2º (último) a partir do 7º.
    const ordem = c.lembretes === 0 ? 1 : c.lembretes === 1 && c.dias >= 7 ? 2 : null;
    if (!ordem || (await contatoBloqueado(c.whatsapp))) continue;
    let produtos: string[] = [];
    try {
      produtos = coberturaDoContrato({ versaoModelo: c.versao_modelo, produtos: c.produtos });
    } catch {
      produtos = c.produtos ?? [];
    }
    // Quem ainda não criou a senha não tem como assinar: o lembrete é um convite novo.
    const r = c.tem_senha
      ? await sendLembreteContratoEmail({ nome: c.nome, email: c.email!, produtos, ordem, comHeloisa })
      : await convidarParceiro(c.parceiro_id, null, { contratoProdutos: produtos });
    if (!r.ok) continue;
    await db
      .update(parceiroConversas)
      .set({ ultimoLembreteEm: new Date() })
      .where(and(eq(parceiroConversas.parceiroId, c.parceiro_id), eq(parceiroConversas.situacao, "ativa")));
    await db.insert(parceiroContratoEventos).values({
      contratoId: c.contrato_id,
      evento: "REMINDER_SENT",
      metadata: { ordem, dias: c.dias, via: c.tem_senha ? "lembrete" : "convite" } as never,
    });
    await db.insert(parceiroInteracoes).values({
      parceiroId: c.parceiro_id,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: `Lembrete automático ao parceiro: contrato sem assinatura há ${c.dias} dias (${ordem}º lembrete).`,
      metadata: { kind: "lembrete_contrato", contratoId: c.contrato_id, ordem },
    });
    enviados++;
  }
  return enviados;
}

/** Lembretes de nota fiscal (PJ, comissão a pagar sem nota há 5+ dias). */
export async function lembrarNotasFiscais(): Promise<number> {
  const rows = await db.execute<{
    parceiro_id: string;
    nome: string;
    email: string | null;
    clientes: string[];
    ultimo: Date | null;
    quantos: number;
  }>(sql`
    SELECT p.id AS parceiro_id, p.nome, p.email,
           array_agg(coalesce(l.nome, pc.descricao, 'operação')) AS clientes,
           (SELECT max(i.criado_em) FROM public.parceiro_interacoes i
             WHERE i.parceiro_id = p.id AND i.metadata->>'kind' = 'lembrete_nf') AS ultimo,
           (SELECT count(*)::int FROM public.parceiro_interacoes i
             WHERE i.parceiro_id = p.id AND i.metadata->>'kind' = 'lembrete_nf'
               AND i.criado_em > now() - interval '60 days') AS quantos
    FROM public.parceiro_comissoes pc
    JOIN public.parceiros p ON p.id = pc.parceiro_id
    LEFT JOIN public.leads l ON l.id = pc.lead_id
    WHERE pc.status = 'a_pagar' AND pc.nota_fiscal IS NULL
      AND length(regexp_replace(coalesce(p.cpf_cnpj, ''), '[^0-9A-Za-z]', '', 'g')) = 14
      AND pc.updated_at < now() - interval '5 days'
      AND p.email IS NOT NULL
    GROUP BY p.id, p.nome, p.email
  `);
  let enviados = 0;
  for (const r of rows) {
    if (r.quantos >= 3) continue;
    if (r.ultimo && new Date(r.ultimo).getTime() > Date.now() - 7 * 86_400_000) continue;
    const envio = await sendLembreteNotaFiscalEmail({ nome: r.nome, email: r.email!, clientes: r.clientes });
    if (!envio.ok) continue;
    await db.insert(parceiroInteracoes).values({
      parceiroId: r.parceiro_id,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: "Lembrete automático ao parceiro: enviar a nota fiscal da comissão.",
      metadata: { kind: "lembrete_nf" },
    });
    enviados++;
  }
  return enviados;
}

/** Resumo semanal para cada responsável com carteira. */
export async function enviarResumosSemanais(): Promise<number> {
  const donos = await db.execute<{
    id: string;
    nome: string;
    email: string;
    perfil: "admin" | "gerente" | "consultor" | "marketing";
    ativo: boolean;
    modulo_parceiros: boolean;
    carteira: number;
    ativos: number;
    leads_semana: number;
  }>(sql`
    SELECT u.id, u.nome, u.email, u.perfil, u.ativo, u.modulo_parceiros,
           count(p.id)::int AS carteira,
           count(p.id) FILTER (WHERE p.status = 'ativo')::int AS ativos,
           (SELECT count(*)::int FROM public.leads l
             JOIN public.parceiros p2 ON p2.id = l.parceiro_id
             WHERE p2.consultor_id = u.id AND l.created_at > now() - interval '7 days') AS leads_semana
    FROM public.users u
    JOIN public.parceiros p ON p.consultor_id = u.id
    WHERE u.ativo = true AND p.status NOT IN ('perdido', 'encerrado')
    GROUP BY u.id
  `);
  let enviados = 0;
  for (const d of donos) {
    if (!podeSerResponsavel({ id: d.id, perfil: d.perfil, ativo: d.ativo, moduloParceiros: d.modulo_parceiros }))
      continue;
    const alertas = await alertasDeParceiros({ todos: false, userId: d.id }).catch(() => []);
    await sendResumoSemanalCarteiraEmail({
      para: { email: d.email, nome: d.nome },
      carteira: d.carteira,
      ativos: d.ativos,
      leadsSemana: d.leads_semana,
      alertas,
    });
    enviados++;
  }
  return enviados;
}

/** É segunda-feira em Brasília? */
export function ehSegundaEmBrasilia(agora = new Date()): boolean {
  return (
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short" }).format(agora) ===
    "Mon"
  );
}

