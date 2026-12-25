import "server-only";

import { and, eq, gte, lte, notInArray } from "drizzle-orm";

import { interacoes, leads, reunioes, users as usersTable } from "../../../db/schema";
import { db } from "@/lib/db";
import { aceitaContatoAutomatizado, ehCgi } from "@/lib/produtos";
import {
  sendReuniaoLembreteConsultorEmail,
  sendReuniaoLembreteEmail,
} from "@/lib/notifications/email";
import { janela24hAberta } from "@/lib/whatsapp/janela";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { enviarTextoWhatsApp } from "@/lib/whatsapp/meta";

// Lembrete de reunião ~30 min antes. Disparado pelo cron a cada 10 min: pega
// reuniões 'agendada' começando na janela [now+25min, now+35min] que ainda não
// receberam lembrete. WhatsApp SÓ dentro da janela de 24h (texto livre); fora
// dela vai só o e-mail. Decisão do owner (26/11/2026): não há template de
// lembrete aprovado no Meta — antes o código tentava um template inexistente e
// 50 lembretes saíram só por e-mail sem ninguém saber.

const JANELA_MIN_MIN = 25;
const JANELA_MAX_MIN = 35;
const LOTE = 50;

const fmtHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Reuniões 08–18h BRT → o lembrete (25–35 min antes) cai sempre no mesmo dia. */
function quandoLabel(inicio: Date): string {
  return `hoje às ${fmtHora.format(inicio)}`;
}

function msgTextoLivre(nome: string, quando: string, meetLink: string | null): string {
  const saud = nome ? `Oi, ${nome}!` : "Oi!";
  const link = meetLink ? `\n\nÉ só entrar por aqui na hora: ${meetLink}` : "";
  return `${saud} 👋 Passando pra lembrar da sua conversa por vídeo com a Credios ${quando} — é rapidinho, de 10 a 15 minutos.${link}\n\nAté já! 🙂`;
}

export type ResultadoLembretes = { candidatos: number; enviados: number };

/** Envia os lembretes pendentes. Idempotente via flag `lembrete_enviado`. */
export async function processarLembretesReuniao(): Promise<ResultadoLembretes> {
  const agora = Date.now();
  const min = new Date(agora + JANELA_MIN_MIN * 60_000);
  const max = new Date(agora + JANELA_MAX_MIN * 60_000);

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
    })
    .from(reunioes)
    .innerJoin(leads, eq(leads.id, reunioes.leadId))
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
    // Lembrete ao cliente sai pelo WhatsApp da Credios/e-mail automático:
    // mesma régua do resto do contato automatizado (CGI sem parceiro). Para
    // os demais, quem lembra é o consultor (o lembrete DELE segue abaixo).
    // Escreveu "pare": idem.
    if (!aceitaContatoAutomatizado(r) || (await contatoBloqueado(r.whatsapp))) {
      await db
        .update(reunioes)
        .set({ lembreteEnviado: true, updatedAt: new Date() })
        .where(eq(reunioes.id, r.reuniaoId));
      continue;
    }
    const nome = r.nome ? r.nome.split(/\s+/)[0] : "";
    const quando = quandoLabel(r.inicio);

    // WhatsApp só com a janela de 24h aberta (texto livre). Fechada → só e-mail.
    const texto = msgTextoLivre(nome, quando, r.meetLink);
    let waOk = false;
    let waTentou = false;
    let wamid: string | null = null;
    if (r.whatsapp && (await janela24hAberta(r.leadId))) {
      waTentou = true;
      const res = await enviarTextoWhatsApp(r.whatsapp.replace(/\D/g, ""), texto);
      waOk = res.ok;
      wamid = res.id ?? null;
      if (!res.ok) console.error(`[lembrete] falha WhatsApp reunião ${r.reuniaoId}:`, res.status);
    }

    // E-mail sempre que houver — é o único canal quando a janela está fechada.
    let emailOk = false;
    if (r.email) {
      const em = await sendReuniaoLembreteEmail({
        to: r.email,
        primeiroNome: nome,
        quando,
        meetLink: r.meetLink,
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
      .where(eq(reunioes.id, r.reuniaoId));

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
          ? `⏰ Lembrete de reunião enviado por e-mail — ${quando} (sem janela de 24h aberta no WhatsApp)`
          : `⏰ Lembrete de reunião NÃO enviado — ${quando}: sem janela de 24h no WhatsApp e sem e-mail cadastrado`,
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
// cliente (~30 min, WhatsApp+email).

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
    // Condomínio não tem fluxo de reunião (decisão do owner, 2026-10-20).
    if (!ehCgi(r.lead)) {
      await db
        .update(reunioes)
        .set({ lembreteConsultorEnviado: true, updatedAt: new Date() })
        .where(eq(reunioes.id, r.reuniaoId));
      continue;
    }
    if (!r.consultorEmail) continue;
    const em = await sendReuniaoLembreteConsultorEmail({
      to: r.consultorEmail,
      consultorNome: r.consultorNome,
      lead: r.lead,
      quando: quandoLabel(r.inicio),
      meetLink: r.meetLink,
    }).catch(() => ({ ok: false as const }));
    if (!em.ok) {
      console.error(`[lembrete-consultor] falha e-mail reunião ${r.reuniaoId}`);
      continue; // não marca → tenta no próximo run (ainda dentro da janela)
    }
    await db
      .update(reunioes)
      .set({ lembreteConsultorEnviado: true, updatedAt: new Date() })
      .where(eq(reunioes.id, r.reuniaoId));
    enviados++;
  }

  return { candidatos: pendentes.length, enviados };
}
