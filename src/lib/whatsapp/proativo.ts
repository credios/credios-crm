import { and, eq, gte, isNotNull, isNull, ne, sql } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { noPiloto } from "@/lib/piloto/ia";
import { aceitaContatoAutomatizado } from "@/lib/produtos";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { condicaoHumanoNoLead } from "@/lib/whatsapp/handoff";
import { enviarTemplateWhatsApp } from "@/lib/whatsapp/meta";

// Template aprovado (WABA) que abre a conversa proativa da Heloísa.
// Variável {{1}} = primeiro nome. Botões: "Pode sim" / "Agora não".
const TEMPLATE_PROATIVO = "abertura_heloisa_2026_12";
const TEMPLATE_PROATIVO_LANG = "pt_BR";

/** Texto da abertura proativa — espelha o corpo do template aprovado. */
export function aberturaProativa(primeiroNome: string): string {
  return `Oi${primeiroNome ? `, ${primeiroNome}` : ""}! Aqui é a Heloísa, assistente virtual da Credios 👋 Recebemos o seu pedido de simulação de crédito com garantia de imóvel. Posso te fazer umas perguntas rápidas para preparar a sua proposta? É gratuito e sem compromisso.`;
}

/** Chegou mensagem deste número na última meia hora, em qualquer cadastro? */
async function escreveuAgora(last8: string): Promise<boolean> {
  const [r] = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .innerJoin(leads, eq(leads.id, interacoes.leadId))
    .where(
      and(
        sql`regexp_replace(${leads.whatsapp}, '[^0-9]', '', 'g') LIKE ${"%" + last8}`,
        eq(interacoes.tipo, "whatsapp_recebido"),
        gte(interacoes.criadoEm, sql`now() - interval '30 minutes'`),
      ),
    )
    .limit(1);
  return !!r;
}

/**
 * Claim atômico + envio do template proativo da Heloísa. Idempotente: marca o
 * status e só envia se ganhou a corrida (qualif_whatsapp_status era null) — evita
 * disparo duplo entre webhooks concorrentes e o cron. Registra a abertura como
 * turno da Heloísa pra ela continuar de onde o template parou. Em falha de envio,
 * reverte o status pra permitir nova tentativa. Retorna `{ sent }` true só se
 * enviou; em falha de ENVIO, `error` traz o motivo do Meta (pra alerta/diagnóstico).
 *
 * Usado por: webhook de lead (na CONCLUSÃO da simulação) e cron (fallback de
 * 15 min pra quem deu o WhatsApp mas não concluiu).
 */
export async function enviarProativoWhatsapp(opts: {
  leadId: string;
  nome: string | null;
  whatsapp: string | null;
}): Promise<{ sent: boolean; error?: string }> {
  if (!opts.whatsapp) return { sent: false };
  const to = opts.whatsapp.replace(/\D/g, "");
  if (to.length < 10) return { sent: false };
  const primeiroNome = opts.nome ? opts.nome.split(/\s+/)[0] : "";

  // O template aprovado fala de "simulação de crédito com garantia de imóvel"
  // e abre a qualificação de CGI — nunca sai pra lead de outro produto.
  // Também não sai pra cliente indicado por parceiro: só o consultor fala
  // com ele.
  const [alvo] = await db
    .select({
      id: leads.id,
      whatsapp: leads.whatsapp,
      produto: leads.produto,
      parceiroId: leads.parceiroId,
      parceiroPortalId: leads.parceiroPortalId,
      source: leads.source,
    })
    .from(leads)
    .where(eq(leads.id, opts.leadId))
    .limit(1);
  if (!alvo || !aceitaContatoAutomatizado(alvo)) return { sent: false };

  // Escreveu "pare": a Heloísa não procura mais este número. O consultor
  // recebe o lead normalmente e fala com ele.
  if (await contatoBloqueado(to)) {
    const selado = await db
      .update(leads)
      .set({ qualifWhatsappStatus: "concluida", qualifWhatsappEm: new Date() })
      .where(and(eq(leads.id, opts.leadId), isNull(leads.qualifWhatsappStatus)))
      .returning({ id: leads.id });
    if (selado.length) {
      await db.insert(interacoes).values({
        leadId: opts.leadId,
        autorId: null,
        tipo: "evento_sistema",
        conteudo:
          "Abertura automática da Heloísa não enviada: este número pediu para não receber mensagens. Fale com o cliente pessoalmente.",
        metadata: { kind: "proativo_suprimido_parada" } as never,
      });
    }
    return { sent: false };
  }

  // GUARD DE ATENDIMENTO HUMANO (regra do owner, 17/07/2026 — caso Adriano):
  // contato do consultor (condicaoHumanoNoLead) = alguém JÁ está atendendo →
  // a Heloísa não abre conversa por cima. Sela o
  // claim como "concluida" pro cron não reprocessar. Cinto e suspensório com
  // cederVezAoHumano (que age na hora da ação manual); este guard cobre
  // qualquer caminho novo/esquecido no último instante antes do envio.
  const humano = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(condicaoHumanoNoLead(opts.leadId))
    .limit(1);
  if (humano.length > 0) {
    const sealed = await db
      .update(leads)
      .set({ qualifWhatsappStatus: "concluida", qualifWhatsappEm: new Date() })
      .where(and(eq(leads.id, opts.leadId), isNull(leads.qualifWhatsappStatus)))
      .returning({ id: leads.id });
    if (sealed.length > 0) {
      await db.insert(interacoes).values({
        leadId: opts.leadId,
        autorId: null,
        tipo: "evento_sistema",
        conteudo:
          "Abertura automática da Heloísa suprimida: lead já em atendimento manual.",
        metadata: { kind: "proativo_suprimido_humano" } as never,
      });
      console.log("[proativo] suprimido — atendimento humano no lead " + opts.leadId);
    }
    return { sent: false };
  }

  // O cliente JÁ escreveu (ex.: mensagem pronta do botão de WhatsApp do site)
  // → a conversa começou; a abertura chegaria no meio dela (17 casos até
  // 26/11/2026: pergunta repetida, "Agora não" virando descadastro). Marca o
  // estado pro cron não tentar de novo.
  const clienteJaEscreveu = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, opts.leadId),
        eq(interacoes.tipo, "whatsapp_recebido"),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
      ),
    )
    .limit(1);
  if (clienteJaEscreveu.length > 0) {
    await db
      .update(leads)
      .set({ qualifWhatsappStatus: "em_andamento" })
      .where(and(eq(leads.id, opts.leadId), isNull(leads.qualifWhatsappStatus)));
    console.log("[proativo] cliente já está conversando — abertura não enviada " + opts.leadId);
    return { sent: false };
  }

  // Não reabre conversa proativa num número que JÁ está em conversa com a Heloísa
  // (outro lead com o mesmo telefone, qualif já setado). WhatsApp é uma thread por
  // número — re-simulação cria lead novo no mesmo número e dispararia a abertura de
  // novo pra quem acabou de agendar/conversar. Aqui a gente segura.
  const last8 = to.slice(-8);
  const emConversa = await db
    .select({ id: leads.id })
    .from(leads)
    .where(
      and(
        sql`regexp_replace(${leads.whatsapp}, '[^0-9]', '', 'g') LIKE ${"%" + last8}`,
        ne(leads.id, opts.leadId),
        isNotNull(leads.qualifWhatsappStatus),
      ),
    )
    .limit(1);
  // Exceção: quem acabou de escolher a Heloísa na tela final espera que ela
  // chame. Conversa antiga não segura; conversa de agora, sim.
  if (emConversa.length > 0 && !((await noPiloto(alvo)) && !(await escreveuAgora(last8)))) {
    console.log("[proativo] número já em conversa (outro lead) — não reabre: ***" + to.slice(-4));
    return { sent: false };
  }

  const claimed = await db
    .update(leads)
    .set({ qualifWhatsappStatus: "template_enviado" })
    .where(and(eq(leads.id, opts.leadId), isNull(leads.qualifWhatsappStatus)))
    .returning({ id: leads.id });
  // Sem claim = outra execução (cron/webhook) já pegou esse lead. Não é erro.
  if (claimed.length === 0) return { sent: false };

  try {
    const { ok, error, id } = await enviarTemplateWhatsApp(
      to,
      TEMPLATE_PROATIVO,
      TEMPLATE_PROATIVO_LANG,
      [primeiroNome],
    );
    if (!ok) throw new Error(error ?? "template não aceito pelo Meta");
    await db.insert(interacoes).values({
      leadId: opts.leadId,
      autorId: null,
      tipo: "whatsapp_enviado",
      conteudo: aberturaProativa(primeiroNome),
      // wamid: id da msg no Meta — chave pra casar o status de ENTREGA depois.
      metadata: { canal: "whatsapp_ia", automatico: true, proativo: true, wamid: id ?? null } as never,
    });
    console.log("[proativo] template enviado pra ***" + to.slice(-4));
    return { sent: true };
  } catch (e) {
    console.error("[proativo] falhou — revertendo status:", e);
    await db
      .update(leads)
      .set({ qualifWhatsappStatus: null })
      .where(eq(leads.id, opts.leadId));
    return { sent: false, error: e instanceof Error ? e.message : String(e) };
  }
}
