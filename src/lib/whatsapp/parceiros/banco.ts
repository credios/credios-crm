import "server-only";

import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";

import {
  leads,
  parceiroContratos,
  parceiroConversas,
  parceiroInteracoes,
  parceiros,
  parceiroUsuarios,
  contatosBloqueados,
  whatsappAvulsas,
} from "../../../../db/schema";
import { db } from "@/lib/db";
import { isSystemTerminal } from "@/lib/status/canonical";
import { chaveDoTelefone } from "@/lib/validators/cadastro-parceiro";
import { NUMERO_PRINCIPAL } from "@/lib/whatsapp/inbox/numeros";
import { chaveWhatsapp } from "@/lib/whatsapp/inbox/regras";

import { mascararEmail } from "./campos";
import { etapaDeCadastrado, lerEtapa, type EtapaConversa } from "./etapas";
import { EQUIPE_ASSUMIU } from "./entrada";
import { DESISTE_APOS_MS, JANELA_ATE_MS, MAX_LEMBRETES, PRIMEIRO_APOS_MS, SEGUNDO_APOS_MS } from "./lembretes";
import type {
  Controle,
  DadosColetados,
  EstadoConversa,
  FalaHistorico,
  MensagemRecebida,
  SituacaoParceiro,
} from "./tipos";

// Leitura e gravação da conversa. O que a pessoa informou fica no primeiro nível
// de `dados` (a página do link lê dali) e a memória da conversa em `_conversa`.

type Linha = typeof parceiroConversas.$inferSelect;

export function lerEstado(c: Linha): EstadoConversa {
  const { _conversa, ...dados } = (c.dados ?? {}) as Record<string, unknown> & { _conversa?: Controle };
  return {
    id: c.id,
    fone: c.fone,
    telefone: c.telefone,
    parceiroId: c.parceiroId,
    etapa: lerEtapa(c.etapa),
    situacao: c.situacao,
    dados: dados as DadosColetados,
    controle: _conversa ?? {},
    humanoDesde: c.humanoDesde,
    humanoMotivo: c.humanoMotivo,
    falhas: c.falhas,
    lembretes: c.lembretes,
    ultimoLembreteEm: c.ultimoLembreteEm,
    ultimaRecebidaEm: c.ultimaRecebidaEm,
    ultimaEnviadaEm: c.ultimaEnviadaEm,
    linkExpiraEm: c.tokenHash ? c.tokenExpiraEm : null,
  };
}

const paraGravar = (e: Pick<EstadoConversa, "dados" | "controle">) => ({ ...e.dados, _conversa: e.controle });

export async function conversaPorFone(fone: string): Promise<EstadoConversa | null> {
  const [c] = await db.select().from(parceiroConversas).where(eq(parceiroConversas.fone, fone)).limit(1);
  return c ? lerEstado(c) : null;
}

export async function conversaPorId(id: string): Promise<EstadoConversa | null> {
  const [c] = await db.select().from(parceiroConversas).where(eq(parceiroConversas.id, id)).limit(1);
  return c ? lerEstado(c) : null;
}

/** Duas mensagens ao mesmo tempo abrem uma conversa só (`fone` é único). */
export async function abrirConversa(p: {
  fone: string;
  telefone: string;
  etapa: EtapaConversa;
  parceiroId: string | null;
}): Promise<EstadoConversa> {
  const { fone, etapa, parceiroId } = p;
  await db
    .insert(parceiroConversas)
    .values({ fone, etapa, parceiroId, telefone: p.telefone.replace(/\D/g, ""), chave: fone.slice(-8) })
    .onConflictDoNothing({ target: parceiroConversas.fone });
  return (await conversaPorFone(p.fone))!;
}

/**
 * Muda só o que veio, sem tocar no resto da memória. `loteDesde` marca de onde
 * as mensagens contam quando a conversa começa ou é reaberta: duas mensagens
 * chegando juntas passam por aqui duas vezes, e vale a mais antiga.
 */
export async function atualizarConversa(
  id: string,
  mudanca: Partial<Omit<typeof parceiroConversas.$inferInsert, "dados">>,
  controle: Partial<Omit<Controle, "tratadaAte">> = {},
  loteDesde?: string,
): Promise<void> {
  const c = parceiroConversas;
  const memoria = sql`coalesce(${c.dados} -> '_conversa', '{}'::jsonb) || ${JSON.stringify(controle)}::jsonb`;
  const lote = sql`jsonb_build_object('tratadaAte', case when ${c.situacao} = 'ativa'
    then least(${c.dados} -> '_conversa' ->> 'tratadaAte', ${loteDesde ?? null}::text)
    else ${loteDesde ?? null}::text end)`;
  const mexe = loteDesde !== undefined || Object.keys(controle).length > 0;
  await db
    .update(c)
    .set({
      ...mudanca,
      ...(mexe
        ? {
            dados: sql`${c.dados} || jsonb_build_object('_conversa', ${memoria}${loteDesde ? sql` || ${lote}` : sql``})`,
          }
        : {}),
      atualizadoEm: new Date(),
    })
    .where(eq(c.id, id));
}

/** Cadastro feito: o link abriria uma página com nome, e-mail e documento. */
const SEM_LINK = { tokenHash: null, tokenExpiraEm: null };

/** O cadastro nasceu nesta conversa. */
export const ligarParceiro = (id: string, parceiroId: string): Promise<void> =>
  atualizarConversa(id, { parceiroId, ...SEM_LINK });

/**
 * Grava o fim de um turno. Falso = a conversa mudou enquanto a Heloísa pensava
 * (a equipe assumiu, o cadastro foi enviado pelo link) ou a trava venceu e outra
 * rodada já cuida dela: nada é gravado, e quem chamou não envia o que tinha pronto.
 */
export async function gravarTurno(antes: EstadoConversa, depois: EstadoConversa, trava: Date): Promise<boolean> {
  const rows = await db
    .update(parceiroConversas)
    .set({
      parceiroId: depois.parceiroId,
      etapa: depois.etapa,
      situacao: depois.situacao,
      dados: paraGravar(depois),
      humanoDesde: depois.humanoDesde,
      humanoMotivo: depois.humanoMotivo,
      falhas: depois.falhas,
      // Etapa nova: os lembretes da anterior não contam mais.
      ...(antes.etapa === depois.etapa ? {} : { lembretes: 0, ultimoLembreteEm: null }),
      ...(etapaDeCadastrado(depois.etapa) ? SEM_LINK : {}),
      atualizadoEm: new Date(),
    })
    .where(
      and(
        eq(parceiroConversas.id, antes.id),
        eq(parceiroConversas.processandoAte, trava),
        eq(parceiroConversas.etapa, antes.etapa),
        eq(parceiroConversas.situacao, antes.situacao),
        // O cadastro criado neste turno já foi ligado à conversa.
        sql`(${parceiroConversas.parceiroId} is not distinct from ${antes.parceiroId}::uuid
          or ${parceiroConversas.parceiroId} is not distinct from ${depois.parceiroId}::uuid)`,
      ),
    )
    .returning({ id: parceiroConversas.id });
  return rows.length > 0;
}

// ── Trava ───────────────────────────────────────────────────────────────────

/**
 * Só uma rodada por conversa. Vence sozinha: função que caiu no meio não deixa a
 * pessoa sem resposta para sempre. Devolve o carimbo que solta a trava.
 */
export async function travar(id: string, duracaoMs: number): Promise<Date | null> {
  const ate = new Date(Date.now() + duracaoMs);
  const rows = await db
    .update(parceiroConversas)
    .set({ processandoAte: ate })
    .where(
      and(
        eq(parceiroConversas.id, id),
        sql`(${parceiroConversas.processandoAte} is null or ${parceiroConversas.processandoAte} < now())`,
      ),
    )
    .returning({ id: parceiroConversas.id });
  return rows.length > 0 ? ate : null;
}

export async function soltar(id: string, ate: Date): Promise<void> {
  await db
    .update(parceiroConversas)
    .set({ processandoAte: null })
    .where(and(eq(parceiroConversas.id, id), eq(parceiroConversas.processandoAte, ate)));
}

// ── Mensagens ───────────────────────────────────────────────────────────────

/** Com os microssegundos: é por ele que se sabe o que já foi tratado. */
const EM = sql<string>`to_char(${whatsappAvulsas.criadoEm} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

const deste = (fone: string) =>
  and(eq(whatsappAvulsas.numero, NUMERO_PRINCIPAL), eq(whatsappAvulsas.chave, fone.slice(-8)));

/** Dois DDDs podem ter o mesmo final: a chave da caixa tem só 8 dígitos. */
const mesmoFone = (fone: string) => (m: { telefone: string }) => chaveDoTelefone(m.telefone) === fone;

/** Volta o texto da caixa de entrada para o que a pessoa disse. */
export function lerRecebida(m: { id: string; em: string; conteudo: string | null; temArquivo: boolean }): MensagemRecebida {
  const base = { id: m.id, em: m.em };
  const t = (m.conteudo ?? "").trim();
  if (m.temArquivo) return { ...base, texto: t, anexo: "arquivo" };
  if (t === "🎤 Áudio (não deu para transcrever)") return { ...base, texto: "", anexo: "audio" };
  if (t.startsWith("🎤 ")) return { ...base, texto: t.slice(3).trim(), anexo: null };
  if (t === "Figurinha") return { ...base, texto: "", anexo: "figurinha" };
  if (/^(📷 Foto que não deu|📄 Arquivo|🎬 Vídeo)/u.test(t)) {
    return { ...base, texto: t.match(/(?:guardar|ver\)): ([\s\S]+)$/)?.[1]?.trim() ?? "", anexo: "arquivo" };
  }
  return { ...base, texto: t, anexo: null };
}

/** A mensagem que acabou de entrar (`registrarAvulsaRecebida` não devolve o id). */
export async function mensagemGravada(fone: string, wamid?: string): Promise<{ id: string; em: string } | null> {
  const [m] = await db
    .select({ id: whatsappAvulsas.id, em: EM })
    .from(whatsappAvulsas)
    .where(and(deste(fone), eq(whatsappAvulsas.direcao, "recebida"), wamid ? eq(whatsappAvulsas.wamid, wamid) : undefined))
    .orderBy(desc(whatsappAvulsas.criadoEm))
    .limit(1);
  return m ?? null;
}

async function recebidas(fone: string, quando: SQL): Promise<MensagemRecebida[]> {
  const rows = await db
    .select({
      id: whatsappAvulsas.id,
      em: EM,
      wamid: whatsappAvulsas.wamid,
      telefone: whatsappAvulsas.telefone,
      conteudo: whatsappAvulsas.conteudo,
      temArquivo: sql<boolean>`${whatsappAvulsas.midia} is not null`,
    })
    .from(whatsappAvulsas)
    .where(and(deste(fone), eq(whatsappAvulsas.direcao, "recebida"), quando))
    .orderBy(whatsappAvulsas.criadoEm)
    .limit(50);
  return rows.filter(mesmoFone(fone)).map((m) => ({ ...lerRecebida(m), wamid: m.wamid }));
}

/** Recebidas depois do que já foi tratado, da mais antiga para a mais nova. */
export async function pendentes(e: EstadoConversa): Promise<MensagemRecebida[]> {
  const ate = e.controle.tratadaAte;
  return ate ? recebidas(e.fone, sql`${whatsappAvulsas.criadoEm} > ${ate}::timestamptz`) : [];
}

/** Recebidas a partir de um carimbo, inclusive. */
export const recebidasDesde = (fone: string, em: string): Promise<MensagemRecebida[]> =>
  recebidas(fone, sql`${whatsappAvulsas.criadoEm} >= ${em}::timestamptz`);

const HISTORICO_MENSAGENS = 14;
const HISTORICO_DIAS = 14;

/** O que foi dito antes das mensagens novas, para a IA ter o contexto. */
export async function historicoAntesDe(e: EstadoConversa, em: string): Promise<FalaHistorico[]> {
  const rows = await db
    .select({
      id: whatsappAvulsas.id,
      em: EM,
      telefone: whatsappAvulsas.telefone,
      direcao: whatsappAvulsas.direcao,
      conteudo: whatsappAvulsas.conteudo,
      temArquivo: sql<boolean>`${whatsappAvulsas.midia} is not null`,
    })
    .from(whatsappAvulsas)
    .where(
      and(
        deste(e.fone),
        sql`${whatsappAvulsas.criadoEm} < ${em}::timestamptz`,
        sql`${whatsappAvulsas.criadoEm} > ${em}::timestamptz - make_interval(days => ${HISTORICO_DIAS}::int)`,
        sql`${whatsappAvulsas.entrega} is distinct from 'failed'`,
      ),
    )
    .orderBy(desc(whatsappAvulsas.criadoEm))
    .limit(HISTORICO_MENSAGENS);
  return rows
    .filter(mesmoFone(e.fone))
    .reverse()
    .map((m): FalaHistorico => {
      if (m.direcao === "enviada") return { de: "credios", texto: m.conteudo ?? "" };
      const r = lerRecebida(m);
      return { de: "pessoa", texto: r.texto || `(${r.anexo ?? "sem texto"})` };
    })
    .filter((f) => f.texto);
}

export async function gravarEnviada(
  e: Pick<EstadoConversa, "id" | "telefone" | "fone">,
  texto: string,
  env: { ok: boolean; status: number; id?: string },
): Promise<void> {
  await db.insert(whatsappAvulsas).values({
    numero: NUMERO_PRINCIPAL,
    chave: chaveWhatsapp(e.telefone) ?? e.fone.slice(-8),
    telefone: e.telefone,
    direcao: "enviada",
    conteudo: texto,
    automatica: true,
    agente: "parceiros",
    wamid: env.id ?? null,
    entrega: env.ok ? null : "failed",
    entregaErro: env.ok ? null : `envio ${env.status}`,
  });
  if (env.ok) {
    await db
      .update(parceiroConversas)
      .set({ ultimaEnviadaEm: new Date() })
      .where(eq(parceiroConversas.id, e.id));
  }
}

// ── Pessoas ─────────────────────────────────────────────────────────────────

/**
 * Pedido de crédito em andamento neste telefone. A mesma régua do atendimento
 * de cliente (8 últimos dígitos, `acharLead`): na dúvida entre dois DDDs, é
 * cliente.
 */
export async function leadAtivoDe(fone: string): Promise<{ criadoEm: Date } | null> {
  const rows = await db
    .select({ status: leads.status, criadoEm: leads.createdAt })
    .from(leads)
    .where(sql`public.wa_chave(${leads.whatsapp}) = ${fone.slice(-8)}`)
    .orderBy(desc(leads.createdAt));
  const l = rows.find((x) => !isSystemTerminal(x.status));
  return l ? { criadoEm: l.criadoEm } : null;
}

const CAMPOS_PARCEIRO = {
  id: parceiros.id,
  status: parceiros.status,
  whatsapp: parceiros.whatsapp,
  email: parceiros.email,
  portalAcesso: parceiros.portalAcesso,
  produtosContratados: parceiros.produtosContratados,
  comissaoPadraoBps: parceiros.comissaoPadraoBps,
  comissaoCondominioBps: parceiros.comissaoCondominioBps,
  loginEmail: parceiroUsuarios.email,
  temSenha: sql<boolean>`${parceiroUsuarios.senhaHash} is not null`,
  temContrato: sql<boolean>`exists (select 1 from ${parceiroContratos} c
    where c.parceiro_id = ${parceiros.id} and c.status <> 'cancelado')`,
  assinado: sql<boolean>`exists (select 1 from ${parceiroContratos} c
    where c.parceiro_id = ${parceiros.id} and c.status in ('assinado_parceiro', 'concluido'))`,
};

type LinhaParceiro = {
  id: string;
  status: string;
  whatsapp: string | null;
  email: string | null;
  portalAcesso: string;
  produtosContratados: string[];
  comissaoPadraoBps: number | null;
  comissaoCondominioBps: number | null;
  loginEmail: string | null;
  temSenha: boolean;
  temContrato: boolean;
  assinado: boolean;
};

function situacaoDaLinha(p: LinhaParceiro): SituacaoParceiro {
  const contratoAssinado = p.assinado || p.produtosContratados.length > 0;
  return {
    id: p.id,
    // Mesma régua de `temVinculo` (parceiros/cadastro.ts).
    candidato:
      p.portalAcesso === "sem_acesso" &&
      !p.temContrato &&
      !contratoAssinado &&
      p.status !== "ativo" &&
      p.status !== "encerrado",
    bloqueio: p.status === "encerrado" ? "encerrado" : p.portalAcesso === "suspenso" ? "suspenso" : null,
    temSenha: p.temSenha,
    contratoAssinado,
    percentualProprio: contratoAssinado || p.comissaoPadraoBps != null || p.comissaoCondominioBps != null,
    emailMascarado: mascararEmail(p.loginEmail ?? p.email),
    fone: chaveDoTelefone(p.whatsapp),
  };
}

const deParceiros = () =>
  db
    .select(CAMPOS_PARCEIRO)
    .from(parceiros)
    .leftJoin(parceiroUsuarios, eq(parceiroUsuarios.parceiroId, parceiros.id));

/** Cadastro com este WhatsApp. Havendo mais de um, vale quem já é parceiro. */
export async function parceiroDoFone(fone: string): Promise<SituacaoParceiro | null> {
  const rows = await deParceiros()
    .where(sql`right(regexp_replace(coalesce(${parceiros.whatsapp}, ''), '[^0-9]', '', 'g'), 8) = ${fone.slice(-8)}`)
    .orderBy(desc(parceiros.createdAt));
  const lista = rows.map(situacaoDaLinha).filter((p) => p.fone === fone);
  const peso = (p: SituacaoParceiro) => (p.candidato ? 0 : p.bloqueio ? 1 : p.contratoAssinado ? 3 : 2);
  return lista.sort((a, b) => peso(b) - peso(a))[0] ?? null;
}

export async function parceiroPorId(id: string): Promise<SituacaoParceiro | null> {
  const [p] = await deParceiros().where(eq(parceiros.id, id)).limit(1);
  return p ? situacaoDaLinha(p) : null;
}

export async function primeiroNomeDoParceiro(id: string): Promise<string | null> {
  const [p] = await db
    .select({ nome: parceiros.nome, representante: parceiros.representanteNome })
    .from(parceiros)
    .where(eq(parceiros.id, id))
    .limit(1);
  return (p?.representante ?? p?.nome)?.trim().split(/\s+/)[0] || null;
}

export async function eventoDoParceiro(parceiroId: string, kind: string, conteudo: string): Promise<void> {
  await db.insert(parceiroInteracoes).values({ parceiroId, tipo: "evento_sistema", conteudo, metadata: { kind } });
}

/** Desfaz só o bloqueio que esta conversa fez (o de cliente fica com a equipe). */
export async function desbloquearConversa(fone: string): Promise<void> {
  await db
    .delete(contatosBloqueados)
    .where(and(eq(contatosBloqueados.chave, fone.slice(-8)), sql`${contatosBloqueados.leadId} is null`));
}

// ── Para o cron e a caixa de entrada ────────────────────────────────────────

/** A equipe respondeu pela caixa: vale para a conversa mais recente da chave. */
export async function marcarComEquipe(chave: string): Promise<void> {
  const agora = new Date();
  await db
    .update(parceiroConversas)
    .set({
      situacao: "humano",
      humanoDesde: agora,
      humanoMotivo: EQUIPE_ASSUMIU,
      ultimaEnviadaEm: agora,
      atualizadoEm: agora,
    })
    .where(
      and(
        // "Parou" continua parou: a equipe pode falar, a Heloísa não.
        inArray(parceiroConversas.situacao, ["ativa", "humano", "concluida"]),
        sql`${parceiroConversas.id} = (
          select c.id from ${parceiroConversas} c where c.chave = ${chave}
          order by c.ultima_recebida_em desc nulls last limit 1)`,
        sql`${parceiroConversas.dados} -> '_conversa' ->> 'assunto' is distinct from 'credito'`,
      ),
    );
}

/**
 * Conversas em que o cron tem o que fazer, na ordem do que não pode esperar:
 * mensagem sem resposta, primeiro lembrete (a janela do WhatsApp fecha), segundo
 * lembrete e quem talvez já tenha assinado o contrato. Dentro de cada grupo, as
 * mais novas primeiro: conversa antiga sem saída não segura as outras.
 */
export async function conversasParaCuidar(paradaHaMs: number): Promise<EstadoConversa[]> {
  const c = parceiroConversas;
  const memoria = (campo: string) => sql`${c.dados} -> '_conversa' ->> ${campo}::text`;
  const haMaisDe = (coluna: SQL, ms: number) => sql`${coluna} < now() - make_interval(secs => ${ms / 1000}::double precision)`;
  const recebida = sql`${c.ultimaRecebidaEm}`;
  const respondida = sql`${c.ultimaEnviadaEm} >= ${c.ultimaRecebidaEm} and ${c.lembretes} < ${MAX_LEMBRETES}
    and ${memoria("pausou")} is distinct from 'true' and ${c.etapa} not in ('identificacao', 'ativo')`;
  const grupo = sql<number | null>`case
    when ${memoria("naoSaiu")} is not null then 0
    when not ${haMaisDe(recebida, JANELA_ATE_MS)} and exists (
      select 1 from ${whatsappAvulsas} a
      where a.numero = ${NUMERO_PRINCIPAL} and a.chave = ${c.chave} and a.direcao = 'recebida'
        and a.criado_em > (${memoria("tratadaAte")})::timestamptz) then 0
    when ${respondida} and ${c.lembretes} = 0 and ${haMaisDe(recebida, PRIMEIRO_APOS_MS)}
      and not ${haMaisDe(recebida, JANELA_ATE_MS)} then 1
    when ${respondida} and ${haMaisDe(sql`coalesce(${c.ultimoLembreteEm}, ${c.ultimaRecebidaEm})`, SEGUNDO_APOS_MS)} then 2
    when ${c.etapa} in ('aguardando_senha', 'aguardando_assinatura') then 3
  end`;
  const rows = await db
    .select()
    .from(c)
    .where(
      and(
        eq(c.situacao, "ativa"),
        haMaisDe(recebida, paradaHaMs),
        sql`not ${haMaisDe(recebida, DESISTE_APOS_MS)}`,
        sql`${grupo} is not null`,
      ),
    )
    .orderBy(grupo, desc(c.ultimaRecebidaEm))
    .limit(200);
  return rows.map(lerEstado);
}

/** Reserva o lembrete: dois crons ao mesmo tempo não mandam dois. */
export async function reservarLembrete(e: EstadoConversa): Promise<boolean> {
  const rows = await db
    .update(parceiroConversas)
    .set({ lembretes: e.lembretes + 1, ultimoLembreteEm: new Date(), atualizadoEm: new Date() })
    .where(
      and(
        eq(parceiroConversas.id, e.id),
        eq(parceiroConversas.lembretes, e.lembretes),
        eq(parceiroConversas.etapa, e.etapa),
        eq(parceiroConversas.situacao, "ativa"),
        // Escreveu enquanto decidíamos: não é hora de lembrar.
        sql`${parceiroConversas.ultimaRecebidaEm} is not distinct from ${e.ultimaRecebidaEm?.toISOString() ?? null}::timestamptz`,
      ),
    )
    .returning({ id: parceiroConversas.id });
  return rows.length > 0;
}

/**
 * Quem se cadastrou sozinho pela página do portal nos últimos dias. Cadastro
 * feito com a Heloísa não entra (a pessoa já chamou). Quem recebeu hoje o e-mail
 * de lembrete do contrato espera: os dois canais não falam no mesmo dia.
 */
export async function cadastrosDoPortal(): Promise<
  { parceiroId: string; whatsapp: string; email: string; primeiroEm: Date; ultimoEm: Date }[]
> {
  const rows = await db.execute<{ id: string; whatsapp: string; email: string; primeiro: number; ultimo: number }>(sql`
    with feitos as (
      select parceiro_id, min(criado_em) as primeiro, max(criado_em) as ultimo
      from public.parceiro_interacoes
      where metadata ->> 'kind' in ('autocadastro_criado', 'autocadastro_completado')
        and metadata ->> 'origem' = 'portal'
      group by parceiro_id
      having max(criado_em) > now() - interval '10 days'
    )
    select p.id, p.whatsapp, p.email,
      (extract(epoch from f.primeiro) * 1000)::float8 as primeiro,
      (extract(epoch from f.ultimo) * 1000)::float8 as ultimo
    from feitos f
    join public.parceiros p on p.id = f.parceiro_id
    where f.ultimo < now() - interval '10 hours'
      and p.status not in ('perdido', 'encerrado')
      and p.whatsapp is not null and p.email is not null
      and not exists (
        select 1 from public.parceiro_conversas v
        where v.parceiro_id = p.id
          and greatest(v.ultima_recebida_em, v.ultima_enviada_em, v.ultimo_lembrete_em) >= f.primeiro)
      and not exists (
        select 1 from public.parceiro_contrato_eventos e
        join public.parceiro_contratos c on c.id = e.contrato_id
        where c.parceiro_id = p.id and e.evento = 'REMINDER_SENT' and e.criado_em > now() - interval '24 hours')
    order by f.primeiro
    limit 200`);
  return [...rows].map((r) => ({
    parceiroId: r.id,
    whatsapp: r.whatsapp,
    email: r.email,
    primeiroEm: new Date(r.primeiro),
    ultimoEm: new Date(r.ultimo),
  }));
}

/**
 * Abre (ou retoma) a conversa para a Heloísa escrever primeiro, uma vez só. Null
 * = já houve contato depois do cadastro, a conversa está com a equipe ou parada,
 * ou outra rodada do cron pegou antes.
 */
export async function reservarPrimeiroContato(p: {
  fone: string;
  telefone: string;
  parceiroId: string;
  etapa: EtapaConversa;
  apresentou: boolean;
  desde: Date;
}): Promise<EstadoConversa | null> {
  const c = parceiroConversas;
  await abrirConversa(p);
  const memoria = JSON.stringify({ apresentou: p.apresentou, assunto: null, pausou: false });
  const [linha] = await db
    .update(c)
    .set({
      parceiroId: p.parceiroId,
      etapa: p.etapa,
      situacao: "ativa",
      // Sem outro lembrete por aqui até a pessoa escrever.
      lembretes: MAX_LEMBRETES,
      ultimoLembreteEm: new Date(),
      ...SEM_LINK,
      dados: sql`${c.dados} || jsonb_build_object('_conversa', coalesce(${c.dados} -> '_conversa', '{}'::jsonb) || ${memoria}::jsonb)`,
      atualizadoEm: new Date(),
    })
    .where(
      and(
        eq(c.fone, p.fone),
        inArray(c.situacao, ["ativa", "concluida"]),
        sql`coalesce(greatest(${c.ultimaRecebidaEm}, ${c.ultimaEnviadaEm}, ${c.ultimoLembreteEm}), '-infinity'::timestamptz)
          < ${p.desde.toISOString()}::timestamptz`,
      ),
    )
    .returning();
  return linha ? lerEstado(linha) : null;
}

/** Passa a "ativo" uma vez só. Verdadeiro = foi agora. */
export async function marcarAtivo(e: EstadoConversa): Promise<boolean> {
  const rows = await db
    .update(parceiroConversas)
    .set({ etapa: "ativo", lembretes: 0, ultimoLembreteEm: null, atualizadoEm: new Date() })
    .where(and(eq(parceiroConversas.id, e.id), eq(parceiroConversas.etapa, e.etapa), eq(parceiroConversas.situacao, "ativa")))
    .returning({ id: parceiroConversas.id });
  return rows.length > 0;
}
