import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { interacoes, leadBancos, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { situacaoDocumentos } from "@/lib/documentos/leitura";
import { isLeadBankStage } from "@/lib/leads/bancos";
import { doMaisFacil } from "@/lib/portal/ajuda";
import { promessaAberta } from "@/lib/promessas/registrar";
import { consultorFezContato } from "@/lib/whatsapp/handoff";
import { dentroHorarioComercial, minutosUteisEntre, obterHoraBrt, semExpediente } from "@/lib/horario-comercial";
import { gravarEnvio, linkDoCliente, podeEscrever, primeiroNome } from "@/lib/piloto/conferencia";
import { noPiloto, pilotoLigado, registrarSaida, sairDoPiloto } from "@/lib/piloto/ia";
import {
  MODELO_LEMBRETE,
  resumoFaltando,
  textoLembreteDocumentos,
  variaveisLembreteDocumentos,
} from "@/lib/piloto/mensagens";
import { consultorConversou } from "@/lib/piloto/novidades";
import { horaDeLembrar, MAX_LEMBRETES, proximoPassoLembrete } from "@/lib/piloto/regras";
import { sqlNoPiloto } from "@/lib/piloto/sql";
import { reuniaoAtivaDoLead } from "@/lib/sdr/agendar";
import { alertarEquipe } from "@/lib/whatsapp/alertas";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { janela24hAberta } from "@/lib/whatsapp/janela";
import { enviarTemplateWhatsApp, enviarTextoWhatsApp } from "@/lib/whatsapp/meta";

// Quem está no piloto não tem a cobrança de primeiro contato: estas regras são
// o que garante que ninguém fica esquecido. Rodam no cron do piloto.

type Lead = typeof leads.$inferSelect;

const DIA_MS = 86_400_000;
/** Um dia útil de trabalho (8h às 18h). */
const DIA_UTIL_MIN = 600;

/** Leads que escolheram a Heloísa e continuam com ela. */
export async function leadsNoPiloto(limite: number): Promise<string[]> {
  const rows = (await db.execute(sql`
    SELECT l.id
    FROM public.leads l
    WHERE EXISTS (
      SELECT 1 FROM public.interacoes e
      WHERE e.lead_id = l.id AND e.tipo::text = 'evento_sistema'
        AND e.metadata ->> 'kind' = 'piloto_ia'
        AND e.criado_em > now() - interval '90 days'
    )
      AND ${sql.raw(sqlNoPiloto("l.id"))}
      AND l.status NOT IN ('fechado', 'perdido', 'desqualificado')
    -- Acima do limite, ninguém fica sempre de fora: cada rodada pega um grupo.
    ORDER BY random()
    LIMIT ${limite}
  `)) as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

type Marcos = {
  explicacao: Date | null;
  ultimoSinal: Date | null;
  ultimoArquivo: Date | null;
  ultimaConferencia: Date | null;
  completoEm: Date | null;
  lembretes: number;
  falhas: number;
  ultimoLembrete: Date | null;
  ultimoFalhou: boolean;
  prontoParadoAvisado: boolean;
  /** O cliente recebeu a mensagem de documentação completa. */
  sabeQueCompletou: boolean;
  /** Alguma mensagem da Heloísa chegou a sair para ele? */
  heloisaEscreveu: boolean;
};

const paraData = (v: unknown) => (v ? new Date(v as string) : null);

export async function marcosDoPiloto(leadId: string): Promise<Marcos> {
  const [r] = (await db.execute(sql`
    SELECT
      max(criado_em) FILTER (WHERE metadata ->> 'piloto_explicacao' = 'true')::text AS explicacao,
      max(criado_em) FILTER (WHERE tipo::text IN ('whatsapp_recebido', 'documento_recebido')
        OR metadata ->> 'kind' IN ('piloto_ia', 'portal_terminou')
        OR metadata ->> 'piloto_explicacao' = 'true')::text AS sinal,
      max(criado_em) FILTER (WHERE tipo::text = 'documento_recebido'
        OR metadata ->> 'kind' IN ('documento_lido', 'irpf_nao_declara', 'portal_terminou'))::text AS arquivo,
      max(criado_em) FILTER (WHERE metadata ->> 'kind' = 'piloto_conferencia' AND metadata ->> 'falhou' IS NULL)::text AS conferencia,
      bool_or(COALESCE(metadata ->> 'kind' = 'piloto_conferencia' AND metadata ->> 'completo' = 'true'
        AND metadata ->> 'falhou' IS NULL, false)) AS sabe_completo,
      bool_or(COALESCE(tipo::text = 'whatsapp_enviado' AND metadata ->> 'canal' = 'whatsapp_ia'
        AND metadata ->> 'entrega' IS DISTINCT FROM 'failed', false)) AS escreveu,
      max(criado_em) FILTER (WHERE metadata ->> 'kind' = 'alerta_documentos_completos')::text AS completo,
      count(*) FILTER (WHERE metadata ->> 'kind' = 'piloto_lembrete' AND metadata ->> 'falhou' IS NULL)::int AS lembretes,
      count(*) FILTER (WHERE metadata ->> 'kind' = 'piloto_lembrete' AND metadata ->> 'falhou' IS NOT NULL)::int AS falhas,
      max(criado_em) FILTER (WHERE metadata ->> 'kind' = 'piloto_lembrete')::text AS ultimo_lembrete,
      (array_agg(metadata ->> 'falhou' ORDER BY criado_em DESC)
        FILTER (WHERE metadata ->> 'kind' = 'piloto_lembrete'))[1] AS ultimo_falhou,
      bool_or(COALESCE(metadata ->> 'kind' = 'alerta_piloto_pronto_parado', false)) AS pronto_parado
    FROM public.interacoes
    WHERE lead_id = ${leadId}
  `)) as unknown as Record<string, unknown>[];
  return {
    explicacao: paraData(r?.explicacao),
    ultimoSinal: paraData(r?.sinal),
    ultimoArquivo: paraData(r?.arquivo),
    ultimaConferencia: paraData(r?.conferencia),
    completoEm: paraData(r?.completo),
    lembretes: Number(r?.lembretes ?? 0),
    falhas: Number(r?.falhas ?? 0),
    ultimoLembrete: paraData(r?.ultimo_lembrete),
    ultimoFalhou: r?.ultimo_falhou != null,
    prontoParadoAvisado: r?.pronto_parado === true,
    sabeQueCompletou: r?.sabe_completo === true,
    heloisaEscreveu: r?.escreveu === true,
  };
}

/** Reserva o lembrete (uma execução só). Devolve o id do registro. */
async function reservarLembrete(leadId: string, numero: number): Promise<string | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`piloto-lembrete:${leadId}`}))`);
    const [ultimo] = await tx
      .select({ em: interacoes.criadoEm })
      .from(interacoes)
      .where(and(eq(interacoes.leadId, leadId), sql`${interacoes.metadata} ->> 'kind' = 'piloto_lembrete'`))
      .orderBy(desc(interacoes.criadoEm))
      .limit(1);
    if (ultimo && Date.now() - ultimo.em.getTime() < DIA_MS / 2) return null;
    const [novo] = await tx
      .insert(interacoes)
      .values({
        leadId,
        autorId: null,
        tipo: "evento_sistema",
        conteudo: `Lembrete de documentos ${numero} de ${MAX_LEMBRETES}, enviado pela Heloísa.`,
        metadata: { kind: "piloto_lembrete", numero, automatico: true } as never,
      })
      .returning({ id: interacoes.id });
    return novo?.id ?? null;
  });
}

async function enviarLembrete(
  lead: Lead,
  numero: 1 | 2 | 3,
  docs: Pick<Awaited<ReturnType<typeof situacaoDocumentos>>, "faltando" | "algumRecebido">,
): Promise<boolean> {
  const evento = await reservarLembrete(lead.id, numero);
  if (!evento) return false;
  const vars = { nome: primeiroNome(lead), faltando: resumoFaltando(doMaisFacil(docs.faltando), 6) };
  // "Dá para começar só com o RG" não serve para quem já começou: vai a lista do que falta.
  const modelo = numero === 1 && docs.algumRecebido ? 2 : numero;
  const texto = textoLembreteDocumentos(modelo, vars);
  const link = await linkDoCliente(lead.id);
  const fone = lead.whatsapp!.replace(/\D/g, "");
  const livre = (await janela24hAberta(lead.id)) && link.url.startsWith("http");
  const corpo = livre ? `${texto}\n\n${link.url}` : texto;
  const env = livre
    ? await enviarTextoWhatsApp(fone, corpo)
    : await enviarTemplateWhatsApp(fone, MODELO_LEMBRETE[modelo], "pt_BR", variaveisLembreteDocumentos(modelo, vars), {
        botaoUrlSufixo: link.token,
      });
  await gravarEnvio(lead.id, corpo, env, { piloto_lembrete: numero, oferta_documentos: true });
  if (!env.ok) {
    // Não saiu: não conta como um dos três. Nova tentativa no dia seguinte.
    await db
      .update(interacoes)
      .set({
        conteudo: `Lembrete de documentos ${numero} de ${MAX_LEMBRETES} não saiu (erro ${env.status}).`,
        metadata: sql`${interacoes.metadata} || '{"falhou": true}'::jsonb`,
      })
      .where(eq(interacoes.id, evento));
  }
  return env.ok;
}

/**
 * O cadastro marcado como piloto ainda está mesmo com a Heloísa? Se a chave foi
 * desligada para ele, se ele pediu para parar, se o consultor já conversa com
 * ele ou se o atendimento seguiu em outro cadastro, grava a saída: a cobrança e
 * a Minha mesa voltam a valer, e ninguém fica sem dono.
 */
export async function aindaNoPiloto(lead: Lead): Promise<boolean> {
  if (!(await noPiloto(lead))) {
    const desligado = !pilotoLigado(lead.whatsapp);
    await registrarSaida(lead.id, desligado ? "desligado" : "outro_caminho");
    if (desligado) {
      await alertarEquipe(lead, "piloto_desligado", "", "", {
        ouviu: "O cliente tinha escolhido a Heloísa e não foi avisado da mudança. Fale com ele.",
      });
    }
    return false;
  }
  if (await contatoBloqueado(lead.whatsapp)) {
    await registrarSaida(lead.id, "pediu_parada");
    return false;
  }
  // Mudar a etapa à mão também é o consultor assumindo (regra de sempre). Só não
  // vale para o envio ao banco: aí quem conta a novidade ao cliente é a Heloísa.
  const assumiu = isLeadBankStage(lead.status) ? consultorConversou(lead.id) : consultorFezContato(lead.id);
  if (await assumiu) {
    await registrarSaida(lead.id, "consultor_assumiu");
    return false;
  }
  return true;
}

export type ResultadoAcompanhamento = "lembrete" | "sem_documentos" | "sem_resposta" | "pronto_parado" | null;

/** Decide e faz o próximo passo de um lead do piloto. */
export async function acompanhar(lead: Lead, m: Marcos, agora = new Date()): Promise<ResultadoAcompanhamento> {
  if (!(await podeEscrever(lead)) || (await reuniaoAtivaDoLead(lead.id))) return null;
  // O pedido já está em algum banco: o que ainda faltar, quem pede é o consultor.
  const [banco] = await db
    .select({ id: leadBancos.id })
    .from(leadBancos)
    .where(eq(leadBancos.leadId, lead.id))
    .limit(1);
  if (banco) return null;
  const docs = await situacaoDocumentos(lead.id);

  // Pronto para o banco e ninguém enviou: a promessa de rapidez é nossa.
  if (docs.completo && docs.algumRecebido) {
    if (!m.completoEm || m.prontoParadoAvisado || !dentroHorarioComercial(agora)) return null;
    if (minutosUteisEntre(m.completoEm, agora) < DIA_UTIL_MIN) return null;
    await alertarEquipe(lead, "piloto_pronto_parado", "", "", {
      ouviu: m.sabeQueCompletou
        ? "O cliente já sabe que a documentação está completa e espera a notícia do envio aos bancos."
        : "O cliente ainda não recebeu a confirmação de que está tudo completo: conte isso a ele também.",
    });
    return "pronto_parado";
  }

  const hora = obterHoraBrt(agora);
  if (!horaDeLembrar({ semExpediente: semExpediente(agora), diaSemana: hora.diaSemana, hora: hora.hora })) return null;

  // Ele espera a ligação que prometemos: pedir documento agora atropela a promessa.
  if (await promessaAberta(lead.id)) return null;

  // Parou no meio da qualificação: não há documento a lembrar, é caso de gente.
  if (!m.explicacao) {
    if (!m.ultimoSinal || agora.getTime() - m.ultimoSinal.getTime() < DIA_MS) return null;
    await sairDoPiloto(lead, m.heloisaEscreveu ? "sem_resposta" : "sem_conversa");
    await alertarEquipe(lead, m.heloisaEscreveu ? "piloto_sem_resposta" : "piloto_sem_conversa", "", "", {
      ouviu: m.heloisaEscreveu
        ? "Ele não respondeu nas últimas 24 horas. Nada foi prometido a ele."
        : "Ele escolheu a Heloísa no site, mas ainda não recebeu nenhuma mensagem nossa. Fale com ele assim que puder.",
    });
    return "sem_resposta";
  }

  const passo = proximoPassoLembrete({
    enviados: m.lembretes,
    ultimoSinal: m.ultimoSinal ?? m.explicacao,
    ultimoLembrete: m.ultimoLembrete,
    falhas: m.falhas,
    ultimoFalhou: m.ultimoFalhou,
    agora,
  });
  if (passo.tipo === "esperar") return null;
  if (passo.tipo === "lembrar") {
    return (await enviarLembrete(lead, passo.numero, docs)) ? "lembrete" : null;
  }
  await sairDoPiloto(lead, "lembretes_esgotados");
  await alertarEquipe(lead, "piloto_sem_documentos", "", "", {
    ouviu: `Ainda falta: ${resumoFaltando(docs.faltando, 20)}. O link do cliente continua aberto, e a Heloísa não manda mais lembretes.`,
  });
  return "sem_documentos";
}
