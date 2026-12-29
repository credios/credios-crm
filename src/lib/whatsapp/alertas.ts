import { and, eq, gte, sql } from "drizzle-orm";

import { interacoes, type leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { situacaoDocumentos } from "@/lib/documentos/leitura";
import { sendAlertaHeloisaEmail } from "@/lib/notifications/email";
import { noPiloto } from "@/lib/piloto/ia";
import { consultorDoLead } from "@/lib/sdr/fluxo";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { consultorFezContato } from "@/lib/whatsapp/handoff";
import type { Sinal } from "@/lib/whatsapp/heloisa";

// Alertas da Heloísa para a equipe (timeline + e-mail), usados na conversa do
// WhatsApp e na página de documentos.

type Lead = typeof leads.$inferSelect;

export async function registrarEvento(
  leadId: string,
  conteudo: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await db.insert(interacoes).values({
    leadId,
    autorId: null,
    tipo: "evento_sistema",
    conteudo,
    metadata: { canal: "whatsapp_ia", automatico: true, ...metadata } as never,
  });
}

/**
 * Evento que existe no máximo uma vez por lead. A trava evita que duas
 * execuções ao mesmo tempo (envio e cron, por exemplo) registrem as duas.
 * False = já existia.
 */
/** O cliente (ou quem compõe renda) não declara IR: o item sai da lista. Uma vez por pessoa. */
export async function registrarNaoDeclaraIr(leadId: string, pessoa: "titular" | "conjuge"): Promise<void> {
  const [ja] = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'irpf_nao_declara'`,
        sql`${interacoes.metadata} ->> 'pessoa' = ${pessoa}`,
      ),
    )
    .limit(1);
  if (ja) return;
  await registrarEvento(
    leadId,
    pessoa === "conjuge"
      ? "Quem compõe renda com o cliente não declara Imposto de Renda — IR dispensado na documentação essencial."
      : "O cliente não declara Imposto de Renda — IR dispensado na documentação essencial (o consultor avalia a comprovação de renda).",
    { kind: "irpf_nao_declara", pessoa },
  );
}

export async function registrarEventoUnico(
  leadId: string,
  kind: string,
  conteudo: string,
  metadata: Record<string, unknown>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`evento:${leadId}:${kind}`}))`);
    const [ja] = await tx
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, leadId),
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = ${kind}`,
        ),
      )
      .limit(1);
    if (ja) return false;
    await tx.insert(interacoes).values({
      leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo,
      metadata: { canal: "whatsapp_ia", automatico: true, kind, ...metadata } as never,
    });
    return true;
  });
}

export type TipoAlerta =
  | Sinal
  | "qualificacao_incompleta"
  | "analise_consultor"
  | "sem_heloisa"
  | "cliente_cobrou"
  | "pediu_parada"
  | "resposta_pendente"
  | "desqualificado_voltou"
  | "documentos_completos"
  | "escreveu_ao_consultor"
  | "escreveu_na_reuniao"
  | "piloto_escolheu_ia"
  | "piloto_sem_resposta"
  | "piloto_sem_conversa"
  | "piloto_sem_documentos"
  | "piloto_pronto_parado"
  | "piloto_desligado"
  | "piloto_aviso_falhou";

const ALERTA: Record<
  TipoAlerta,
  { evento: (msg: string, nota: string) => string; assunto: string; titulo: string; janelaMs: number; email: boolean; urgente?: boolean }
> = {
  pediu_atendente: {
    evento: (m) => `🙋 O cliente pediu pra falar com um atendente no WhatsApp: "${m}"`,
    assunto: "🙋 Cliente pediu atendente",
    titulo: "Pediu pra falar com uma pessoa",
    janelaMs: 2 * 3_600_000,
    email: true,
  },
  consultor_ausente: {
    evento: (m) =>
      `⚠️ Cliente aguardando na reunião — diz que o consultor não entrou (ou que precisa ser admitido no Meet): "${m}"`,
    assunto: "⚠️ Cliente esperando na reunião",
    titulo: "Cliente esperando na reunião",
    janelaMs: 30 * 60_000,
    email: true,
    urgente: true,
  },
  precisa_consultor: {
    evento: (m, nota) => `💬 Assunto pro consultor (WhatsApp): ${nota || `"${m}"`}`,
    assunto: "💬 Cliente precisa do consultor",
    titulo: "Assunto pro consultor",
    janelaMs: 2 * 3_600_000,
    email: true,
  },
  qualificacao_incompleta: {
    evento: (_m, nota) => `Heloísa encerrou a qualificação sem confirmar tudo. ${nota}`,
    assunto: "📝 Qualificação terminou com dado faltando",
    titulo: "Falta confirmar um dado com o cliente",
    janelaMs: 2 * 3_600_000,
    email: true,
  },
  analise_consultor: {
    evento: (_m, nota) => `Qualificação concluída sem reunião — o caso é do consultor. ${nota}`,
    assunto: "📝 Cliente qualificado, esperando você",
    titulo: "Fale com o cliente",
    janelaMs: 2 * 3_600_000,
    email: true,
  },
  sem_heloisa: {
    evento: (m) => `💬 Cliente que a Heloísa não atende (outro produto ou indicado por parceiro) escreveu no WhatsApp: "${m}"`,
    assunto: "💬 Cliente escreveu no número da Credios",
    titulo: "Responda o cliente",
    janelaMs: 2 * 3_600_000,
    email: true,
  },
  cliente_cobrou: {
    evento: (m) => `🔴 O cliente escreveu de novo e o contato combinado ainda não aconteceu: "${m}"`,
    assunto: "🔴 Cliente ainda espera o seu contato",
    titulo: "O cliente cobrou o contato",
    janelaMs: 3_600_000,
    email: true,
    urgente: true,
  },
  resposta_pendente: {
    evento: () => "✋ Recusa automática não enviada: o cliente fez reunião ou mandou documentos. A resposta é do consultor.",
    assunto: "✋ Falta dar a resposta ao cliente",
    titulo: "Dê a resposta ao cliente",
    janelaMs: 0,
    email: true,
  },
  pediu_parada: {
    evento: (m) => `🔕 O cliente pediu para não receber mensagens automáticas: "${m}". A Heloísa e os e-mails automáticos pararam; a equipe ainda pode falar com ele.`,
    assunto: "🔕 Cliente pediu para não receber mensagens",
    titulo: "A Heloísa parou de escrever para este cliente",
    janelaMs: 0,
    email: true,
  },
  desistiu: {
    evento: (m) => `O cliente disse no WhatsApp que não tem interesse: "${m}"`,
    assunto: "",
    titulo: "",
    janelaMs: 0,
    email: false,
  },
  documentos_completos: {
    evento: (_m, nota) =>
      `📂 Documentação para começar a análise completa; consultor avisado.${nota ? ` ${nota}` : ""}`,
    assunto: "📂 Documentação completa",
    titulo: "Documentos prontos pra análise",
    janelaMs: 0,
    email: true,
  },
  escreveu_ao_consultor: {
    evento: (m) => `💬 Cliente em atendimento com o consultor escreveu no WhatsApp da Heloísa: "${m}"`,
    assunto: "💬 Seu cliente escreveu no número da Heloísa",
    titulo: "Responda o cliente",
    janelaMs: 3_600_000,
    email: true,
  },
  escreveu_na_reuniao: {
    evento: (m) => `⚠️ Cliente escreveu no WhatsApp da Heloísa na hora da reunião: "${m}"`,
    assunto: "⚠️ Cliente escreveu na hora da reunião",
    titulo: "Cliente escreveu na hora da reunião",
    janelaMs: 30 * 60_000,
    email: true,
    urgente: true,
  },
  // Piloto de atendimento por IA (src/lib/piloto/).
  piloto_escolheu_ia: {
    evento: () => "🤖 Consultor avisado: o cliente escolheu ser atendido pela Heloísa.",
    assunto: "🤖 Cliente escolheu a Heloísa",
    titulo: "Atendimento por IA (piloto)",
    janelaMs: 24 * 3_600_000,
    email: true,
  },
  piloto_sem_resposta: {
    evento: () => "💬 O cliente escolheu a Heloísa e parou de responder. O caso passou para o consultor.",
    assunto: "💬 Cliente parou de responder à Heloísa",
    titulo: "Decida o próximo passo",
    janelaMs: 24 * 3_600_000,
    email: true,
  },
  piloto_sem_conversa: {
    evento: () => "💬 O cliente escolheu a Heloísa, mas a conversa não chegou a começar. O caso passou para o consultor.",
    assunto: "💬 Cliente espera o primeiro contato",
    titulo: "Escolheu a Heloísa e ainda não foi atendido",
    janelaMs: 24 * 3_600_000,
    email: true,
  },
  piloto_sem_documentos: {
    evento: () => "📭 Três lembretes de documentos sem resposta. O caso passou para o consultor.",
    assunto: "📭 Cliente não mandou os documentos",
    titulo: "A Heloísa parou de lembrar. Decida o próximo passo",
    janelaMs: 24 * 3_600_000,
    email: true,
  },
  piloto_pronto_parado: {
    evento: () => "⏰ Documentação completa há mais de um dia útil, sem envio a banco registrado.",
    assunto: "⏰ Caso pronto esperando envio ao banco",
    titulo: "Documentos completos, falta enviar",
    janelaMs: 24 * 3_600_000,
    email: true,
    urgente: true,
  },
  piloto_desligado: {
    evento: () => "💬 O atendimento por IA foi desligado. O cliente volta para o consultor.",
    assunto: "💬 Cliente volta para você",
    titulo: "O atendimento por IA foi desligado",
    janelaMs: 24 * 3_600_000,
    email: true,
  },
  piloto_aviso_falhou: {
    evento: (_m, nota) => `⚠️ A mensagem da Heloísa não chegou ao cliente depois de 3 tentativas. ${nota}`,
    assunto: "⚠️ Avise o cliente: a mensagem não chegou",
    titulo: "A Heloísa não conseguiu avisar o cliente",
    janelaMs: 0,
    email: true,
  },
  desqualificado_voltou: {
    evento: (m) => `Cliente desqualificado voltou a escrever no WhatsApp: "${m}"`,
    assunto: "Cliente desqualificado voltou a escrever",
    titulo: "Lead desqualificado escreveu de novo",
    janelaMs: 24 * 3_600_000,
    email: true,
  },
};

/**
 * Marca o alerta na timeline e avisa por e-mail o consultor do lead (sem
 * consultor: WHATSAPP_ALERT_EMAIL). Com contato prometido, o aviso vai para
 * quem o cliente ouviu que vai falar com ele (pode ser a cobertura de férias). Um e-mail por tipo/lead dentro da janela —
 * várias mensagens seguidas não viram vários e-mails. Best-effort. Devolve
 * false quando nada foi registrado (falhou, ou o alerta único já existia).
 */
export async function alertarEquipe(
  lead: Lead,
  tipo: TipoAlerta,
  mensagemCliente: string,
  nota: string,
  contato?: {
    /** O que o cliente ouviu ("disse que você fala com ele hoje até as 15h"). */
    ouviu: string;
    consultor?: { email: string } | null;
  } | null,
): Promise<boolean> {
  try {
    const cfg = ALERTA[tipo];
    const kind = `alerta_${tipo}`;
    let jaAvisado = false;
    if (cfg.janelaMs > 0) {
      const recente = await db
        .select({ id: interacoes.id })
        .from(interacoes)
        .where(
          and(
            eq(interacoes.leadId, lead.id),
            eq(interacoes.tipo, "evento_sistema"),
            sql`${interacoes.metadata} ->> 'kind' = ${kind}`,
            gte(interacoes.criadoEm, new Date(Date.now() - cfg.janelaMs)),
          ),
        )
        .limit(1);
      jaAvisado = recente.length > 0;
    }
    const msg = mensagemCliente.replace(/\s+/g, " ").trim().slice(0, 400);
    if (tipo === "documentos_completos") {
      if (!(await registrarEventoUnico(lead.id, kind, cfg.evento(msg, nota), { nota: nota || null }))) return false;
    } else {
      await registrarEvento(lead.id, cfg.evento(msg, nota), { kind, nota: nota || null });
    }
    if (!cfg.email || jaAvisado) return true;

    const consultor =
      contato?.consultor ?? (lead.consultorId ? await consultorDoLead(lead.consultorId) : null);
    const alertaGeral = process.env.WHATSAPP_ALERT_EMAIL ?? "gabriel.meirelles@credios.com.br";
    const destinos = new Set<string>();
    if (consultor?.email) destinos.add(consultor.email);
    if (!consultor?.email || cfg.urgente) destinos.add(alertaGeral);
    const doConsultor = consultor || lead.consultorId ? "" : "O lead ainda não tem consultor — vale designar alguém. ";
    const oQueOClienteOuviu =
      contato?.ouviu ??
      (tipo === "documentos_completos"
        ? "Os arquivos estão nos documentos do lead, já organizados por tipo."
        : tipo === "escreveu_ao_consultor" || tipo === "escreveu_na_reuniao"
          ? "A Heloísa não atende mais este cliente — a resposta é sua."
          : "");
    const intro = `${nota ? `${nota} ` : ""}${doConsultor}${oQueOClienteOuviu}`;
    for (const to of destinos) {
      await sendAlertaHeloisaEmail({
        to,
        lead,
        assunto: `${cfg.assunto}: ${lead.nome}`,
        titulo: cfg.titulo,
        intro,
        mensagemCliente,
        urgente: cfg.urgente,
      }).catch((e) => console.error("[whatsapp] e-mail de alerta falhou:", e));
    }
    return true;
  } catch (e) {
    console.error("[whatsapp] alerta falhou:", e);
    return false;
  }
}

/**
 * A documentação para começar ficou completa? Marca na timeline e avisa o
 * consultor (uma vez por lead). Quem chama gera a pré-análise em seguida.
 *
 * Piloto de atendimento por IA: quem confere e envia aos bancos é uma pessoa. É
 * aqui que um envio automático entraria no futuro (owner, 27/12/2026: ainda não).
 */
export async function avisarSeDocumentosCompletos(lead: Lead): Promise<boolean> {
  try {
    const { itens, completo, contatoFalta, algumRecebido, lendo } = await situacaoDocumentos(lead.id);
    // Com arquivo na fila de leitura ainda não dá para dizer que está completo:
    // quem terminar de ler confere de novo.
    if (!completo || !algumRecebido || lendo) return false;
    const obs = itens.filter((i) => i.observacao).map((i) => `${i.rotulo}: ${i.observacao}.`);
    if (contatoFalta) {
      obs.push(`${contatoFalta.rotulo}: ${contatoFalta.pendencia ?? "ainda não veio"}, e os bancos pedem no cadastro.`);
    }
    const piloto = await noPiloto(lead);
    const heloisaAvisa =
      piloto && !(await consultorFezContato(lead.id)) && !(await contatoBloqueado(lead.whatsapp));
    return await alertarEquipe(
      lead,
      "documentos_completos",
      "",
      obs.length ? `Para conferir — ${obs.join(" ")}` : "",
      piloto
        ? {
            ouviu: heloisaAvisa
              ? "A Heloísa conta ao cliente que você confere o caso e envia aos bancos. Registre cada envio em Bancos e propostas: ele acompanha pelo link e recebe o aviso no WhatsApp."
              : "Como o cliente já está com você, a Heloísa não avisa nada a ele: conte que está tudo certo. Registre cada envio em Bancos e propostas, que ele acompanha pelo link.",
          }
        : null,
    );
  } catch (e) {
    console.error("[documentos] checagem de completude falhou:", e);
    return false;
  }
}
