import "server-only";

import { and, eq, gte, lte, notInArray, sql } from "drizzle-orm";

import { interacoes, leads, reunioes, users as usersTable } from "../../../db/schema";
import { db } from "@/lib/db";
import { aceitaContatoAutomatizado, ehCgi } from "@/lib/produtos";
import {
  sendReuniaoLembreteConsultorEmail,
  sendReuniaoLembreteEmail,
} from "@/lib/notifications/email";
import { janela24hAberta } from "@/lib/whatsapp/janela";
import { quemFala } from "@/lib/leads/numero-consultor";
import { appUrl } from "@/lib/notifications/email-layout";
import { comArtigo, type QuemFala } from "@/lib/promessas/texto";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { enviarTemplateWhatsApp, enviarTextoWhatsApp } from "@/lib/whatsapp/meta";

import {
  codigoDaSala,
  LEMBRETE_ATE_MIN,
  LEMBRETE_DESDE_MIN,
  textoLembrete,
  textoLembreteLivre,
  variaveisLembrete,
} from "./lembrete-texto";

// Lembrete da reunião ao cliente: UM só, ~1 hora antes (owner, 25/12/2026). O
// cron passa a cada 10 min e pega as que começam em até 65 min. Sai pelo modelo
// aprovado no Meta, com dois botões: falar com o consultor (WhatsApp de
// trabalho) e entrar na sala. Modelo recusado ou ainda em análise: texto livre,
// se a janela de 24h estiver aberta. O e-mail vai junto, com os mesmos links.

const MODELO = "lembrete_reuniao_1h";
const LOTE = 50;

const fmtHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Reuniões 08–18h BRT → o lembrete cai sempre no mesmo dia. */
function quandoLabel(inicio: Date): string {
  return `hoje às ${fmtHora.format(inicio)}`;
}

export type ResultadoLembretes = { candidatos: number; enviados: number };

/** Envia os lembretes pendentes. Idempotente via flag `lembrete_enviado`. */
export async function processarLembretesReuniao(): Promise<ResultadoLembretes> {
  const agora = Date.now();
  const min = new Date(agora + LEMBRETE_DESDE_MIN * 60_000);
  const max = new Date(agora + LEMBRETE_ATE_MIN * 60_000);

  const pendentes = await db
    .select({
      reuniaoId: reunioes.id,
      leadId: reunioes.leadId,
      inicio: reunioes.inicio,
      meetLink: reunioes.meetLink,
      nome: leads.nome,
      whatsapp: leads.whatsapp,
      email: leads.email,
      produto: leads.produto,
      parceiroId: leads.parceiroId,
      parceiroPortalId: leads.parceiroPortalId,
      source: leads.source,
      consultorNome: usersTable.nome,
      consultorEmail: usersTable.email,
    })
    .from(reunioes)
    .innerJoin(leads, eq(leads.id, reunioes.leadId))
    .leftJoin(usersTable, eq(usersTable.id, reunioes.consultorId))
    .where(
      and(
        eq(reunioes.status, "agendada"),
        eq(reunioes.lembreteEnviado, false),
        gte(reunioes.inicio, min),
        lte(reunioes.inicio, max),
        notInArray(leads.status, ["fechado", "perdido", "desqualificado"]),
      ),
    )
    .limit(LOTE);

  let enviados = 0;
  for (const r of pendentes) {
    // Só ESTA reunião neste horário: marcar o lembrete não pode apagar uma
    // mudança feita enquanto ele saía.
    const mesmoHorario = and(eq(reunioes.id, r.reuniaoId), eq(reunioes.inicio, r.inicio));
    // Lembrete ao cliente sai pelo WhatsApp da Credios/e-mail automático:
    // mesma régua do resto do contato automatizado (CGI sem parceiro). Para
    // os demais, quem lembra é o consultor (o lembrete DELE segue abaixo).
    // Escreveu "pare": idem.
    if (!aceitaContatoAutomatizado(r) || (await contatoBloqueado(r.whatsapp))) {
      await db
        .update(reunioes)
        .set({ lembreteEnviado: true, updatedAt: new Date() })
        .where(mesmoHorario);
      continue;
    }
    // A lista foi lida no começo da rodada: a equipe pode ter acabado de
    // registrar a reunião ou de mudar o horário.
    const [aindaVale] = await db
      .select({ id: reunioes.id })
      .from(reunioes)
      .where(and(mesmoHorario, eq(reunioes.status, "agendada"), eq(reunioes.lembreteEnviado, false)))
      .limit(1);
    if (!aindaVale) continue;
    const quando = quandoLabel(r.inicio);
    const quem: QuemFala =
      r.consultorNome && r.consultorEmail
        ? quemFala({ nome: r.consultorNome, email: r.consultorEmail })
        : { nome: "nossa equipe", numero: null, artigo: "a" };
    const vars = variaveisLembrete({ leadNome: r.nome ?? "", inicio: r.inicio, quem });
    const falar = appUrl(`/falar/${r.reuniaoId}`);
    const sala = codigoDaSala(r.meetLink);

    let texto = textoLembrete(vars);
    let waOk = false;
    let waTentou = false;
    let wamid: string | null = null;
    const fone = r.whatsapp?.replace(/\D/g, "") ?? "";
    if (fone.length >= 10) {
      // Os dois botões são obrigatórios no modelo: sem o link da sala, texto livre.
      if (sala) {
        waTentou = true;
        const res = await enviarTemplateWhatsApp(fone, MODELO, "pt_BR", vars, {
          botoesUrlSufixo: [r.reuniaoId, sala],
        });
        waOk = res.ok;
        wamid = res.id ?? null;
      }
      if (!waOk && (await janela24hAberta(r.leadId))) {
        waTentou = true;
        texto = textoLembreteLivre(vars, { falar, sala: r.meetLink });
        const res = await enviarTextoWhatsApp(fone, texto);
        waOk = res.ok;
        wamid = res.id ?? null;
      }
      if (waTentou && !waOk) console.error(`[lembrete] falha WhatsApp reunião ${r.reuniaoId}`);
    }

    let emailOk = false;
    if (r.email) {
      const em = await sendReuniaoLembreteEmail({
        to: r.email,
        primeiroNome: vars[0]!,
        quando,
        meetLink: r.meetLink,
        consultor: comArtigo(quem),
        falarLink: falar,
      }).catch(() => ({ ok: false as const }));
      emailOk = em.ok;
    }

    // Tentou e nada saiu (erro de envio) → não marca: o próximo run (10 min,
    // ainda antes da reunião) tenta de novo. Sem canal nenhum → marca e registra.
    if (!waOk && !emailOk && (waTentou || r.email)) {
      console.error(`[lembrete] nenhum canal saiu pra reunião ${r.reuniaoId} — tenta no próximo run`);
      continue;
    }

    await db
      .update(reunioes)
      .set({ lembreteEnviado: true, updatedAt: new Date() })
      .where(mesmoHorario);

    // WhatsApp enviado: grava o TEXTO real (é o que a Heloísa lê como histórico
    // da conversa). Só e-mail (ou nada): evento de sistema descrevendo o canal.
    if (waOk) {
      await db.insert(interacoes).values({
        leadId: r.leadId,
        autorId: null,
        tipo: "whatsapp_enviado",
        conteudo: texto,
        metadata: {
          canal: "whatsapp_ia",
          automatico: true,
          lembrete: true,
          lembrete_email: emailOk,
          wamid,
        } as never,
      });
    } else {
      await db.insert(interacoes).values({
        leadId: r.leadId,
        autorId: null,
        tipo: "evento_sistema",
        conteudo: emailOk
          ? `⏰ Lembrete de reunião enviado só por e-mail — ${quando} (o WhatsApp não aceitou o envio)`
          : `⏰ Lembrete de reunião NÃO enviado — ${quando}: sem WhatsApp e sem e-mail válidos`,
        metadata: { canal: "whatsapp_ia", automatico: true, lembrete: true } as never,
      });
    }
    if (waOk || emailOk) enviados++;
  }

  return { candidatos: pendentes.length, enviados };
}

// ── Lembrete pro CONSULTOR: e-mail 15 min antes de TODA reunião ─────────────
// Cron a cada 10 min + janela [agora, agora+15min] → chega 5–15 min antes.
// Flag própria (lembrete_consultor_enviado) — independente do lembrete do
// cliente (~1 h, WhatsApp+email).

const CONSULTOR_ANTECEDENCIA_MIN = 15;

export async function processarLembretesConsultor(): Promise<ResultadoLembretes> {
  const agora = Date.now();
  const min = new Date(agora);
  const max = new Date(agora + CONSULTOR_ANTECEDENCIA_MIN * 60_000);

  const pendentes = await db
    .select({
      reuniaoId: reunioes.id,
      inicio: reunioes.inicio,
      meetLink: reunioes.meetLink,
      porTelefone: sql<boolean>`exists (
        select 1 from ${interacoes} m
        where m.lead_id = ${reunioes.leadId} and m.tipo = 'reuniao'
          and m.metadata ->> 'reuniaoId' = ${reunioes.id}::text
          and m.metadata ->> 'por_telefone' = 'true'
      )`,
      lead: leads,
      consultorNome: usersTable.nome,
      consultorEmail: usersTable.email,
    })
    .from(reunioes)
    .innerJoin(leads, eq(leads.id, reunioes.leadId))
    .innerJoin(usersTable, eq(usersTable.id, reunioes.consultorId))
    .where(
      and(
        eq(reunioes.status, "agendada"),
        eq(reunioes.lembreteConsultorEnviado, false),
        gte(reunioes.inicio, min),
        lte(reunioes.inicio, max),
        notInArray(leads.status, ["fechado", "perdido", "desqualificado"]),
      ),
    )
    .limit(LOTE);

  let enviados = 0;
  for (const r of pendentes) {
    const mesmoHorario = and(eq(reunioes.id, r.reuniaoId), eq(reunioes.inicio, r.inicio));
    // Condomínio não tem fluxo de reunião (decisão do owner, 2026-10-20).
    if (!ehCgi(r.lead)) {
      await db
        .update(reunioes)
        .set({ lembreteConsultorEnviado: true, updatedAt: new Date() })
        .where(mesmoHorario);
      continue;
    }
    if (!r.consultorEmail) continue;
    const em = await sendReuniaoLembreteConsultorEmail({
      to: r.consultorEmail,
      consultorNome: r.consultorNome,
      lead: r.lead,
      quando: quandoLabel(r.inicio),
      meetLink: r.meetLink,
      porTelefone: r.porTelefone,
    }).catch(() => ({ ok: false as const }));
    if (!em.ok) {
      console.error(`[lembrete-consultor] falha e-mail reunião ${r.reuniaoId}`);
      continue; // não marca → tenta no próximo run (ainda dentro da janela)
    }
    await db
      .update(reunioes)
      .set({ lembreteConsultorEnviado: true, updatedAt: new Date() })
      .where(mesmoHorario);
    enviados++;
  }

  return { candidatos: pendentes.length, enviados };
}
