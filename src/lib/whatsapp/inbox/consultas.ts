import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { db } from "@/lib/db";
import { ehAudioId } from "@/lib/whatsapp/audios/roteiros";
import type { EtapaConversa, SituacaoConversa } from "@/lib/whatsapp/parceiros";

import { NUMERO_PRINCIPAL, numerosDaCaixa, numerosMonitorados } from "./numeros";
import {
  chaveWhatsapp,
  destinoMeta,
  ESPERANDO_JANELA_MS,
  ehChaveValida,
  ehSoCortesia,
  estaArquivada,
  estaEsperando,
  janelaAberta,
  janelaFechaEm,
  motivoFalhaEntrega,
  legendaSemMarcador,
  lerCursor,
  previaMensagem,
} from "./regras";
import type { ConversaResumo, FiltroConversas, LeadDaConversa, MensagemInbox } from "./tipos";

// Leituras da caixa de entrada do WhatsApp (/admin/whatsapp). Conversa = um
// número da Credios + um telefone (chave dos últimos 8 dígitos).
//  - Número da Heloísa ("principal"): mensagens gravadas nos leads
//    (`interacoes`, canal whatsapp_ia) + as de números sem cadastro
//    (`whatsapp_avulsas`, numero = 'principal').
//  - Número acompanhado (ex.: o do Rodrigo): tudo em `whatsapp_avulsas` com o
//    phone_number_id dele — recebidas e as que ele mandou pelo celular.
// Tudo calculado na leitura — não há contador guardado que possa ficar fora de
// sincronia. Volume em 12/2026: ~4 mil mensagens; a lista sai em ~25 ms.

export type {
  AutorMensagem,
  ConversaResumo,
  FiltroConversas,
  LeadDaConversa,
  MensagemInbox,
} from "./tipos";
export { FILTROS } from "./tipos";

const TERMINAIS = sql`('fechado', 'perdido', 'desqualificado')`;

/** Envio pela tela que não confirmou em 2 min (a função caiu no meio): falhou. */
const ENVIO_SEM_CONFIRMACAO_MS = 2 * 60 * 1000;

function aData(v: unknown): Date | null {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}
function aIso(v: unknown): string | null {
  return aData(v)?.toISOString() ?? null;
}

/**
 * CTEs comuns: mensagens por chave e o agregado por conversa.
 * `desde` corta as antigas (o contador só precisa dos últimos 7 dias);
 * `chave` restringe a uma conversa (o cabeçalho não agrega todas).
 */
function ctes(o: { numero: string; desde: Date | null; chave: string | null }): SQL {
  // As respostas por outro canal olham tão para trás quanto as mensagens.
  const seteDias = Date.now() - ESPERANDO_JANELA_MS;
  const externasDesde = new Date(Math.min(seteDias, o.desde?.getTime() ?? seteDias)).toISOString();
  const corteI = o.desde ? sql`AND i.criado_em > ${o.desde.toISOString()}::timestamptz` : sql``;
  const corteA = o.desde ? sql`AND a.criado_em > ${o.desde.toISOString()}::timestamptz` : sql``;
  const soChaveLead = o.chave ? sql`AND public.wa_chave(l.whatsapp) = ${o.chave}` : sql``;
  const soChaveA = o.chave ? sql`AND a.chave = ${o.chave}` : sql``;
  // Pelo índice (número, chave): sem o número, seria a tabela inteira por conversa.
  const outrosNumeros = sql.join([...numerosMonitorados().map((n) => sql`${n.id}`), sql`NULL`], sql`, `);
  const soChaveParceira = o.chave ? sql`AND pc.chave = ${o.chave}` : sql``;
  // No número da Heloísa, as mensagens de lead estão na timeline do lead.
  const doLead =
    o.numero === NUMERO_PRINCIPAL
      ? sql`
      SELECT c.chave, i.criado_em,
        (i.tipo = 'whatsapp_recebido') AS entrada,
        (i.tipo = 'whatsapp_recebido') AS pendente,
        -- Conta como resposta: saiu de fato (não falhou) e não é aviso
        -- automático que deixa o cliente sem resposta (abertura, lembrete,
        -- "o consultor vai falar com você", "já avisei o consultor").
        (i.tipo = 'whatsapp_enviado'
          AND coalesce(i.metadata ->> 'entrega', '') <> 'failed'
          AND (i.autor_id IS NOT NULL OR NOT (
            coalesce(i.metadata ->> 'proativo', '') = 'true'
            OR coalesce(i.metadata ->> 'lembrete', '') = 'true'
            OR coalesce(i.metadata ->> 'aviso_consultor_assumiu', '') = 'true'
            OR coalesce(i.metadata ->> 'outro_produto_aviso', '') = 'true'
            OR coalesce(i.metadata ->> 'fallback', '') = 'true'))) AS conta,
        i.conteudo, i.autor_id, false AS ecoada,
        (i.metadata ->> 'entrega') AS entrega,
        (i.metadata -> 'midia' ->> 'mime') AS midia_mime
      FROM public.interacoes i
      JOIN chaves c ON c.lead_id = i.lead_id
      LEFT JOIN estado ec ON ec.chave = c.chave
      WHERE i.tipo IN ('whatsapp_recebido', 'whatsapp_enviado')
        AND (i.metadata ->> 'canal') = 'whatsapp_ia'
        AND c.chave ~ '^[0-9]{8}$'
        -- Conversa excluída da caixa: só o que veio depois do corte.
        AND i.criado_em > coalesce(ec.excluida_em, '-infinity'::timestamptz)
        ${corteI}
      UNION ALL`
      : sql``;
  return sql`
    estado AS (
      SELECT e.chave, e.lida_em, e.resolvida_em, e.arquivada_em, e.excluida_em
      FROM public.whatsapp_conversas e
      WHERE e.numero = ${o.numero}
    ),
    chaves AS (
      SELECT l.id AS lead_id, public.wa_chave(l.whatsapp) AS chave
      FROM public.leads l
      WHERE l.whatsapp IS NOT NULL ${soChaveLead}
    ),
    -- Conversa da Heloísa com parceiro (só no número dela), a mais recente da
    -- chave. As respostas dela são automáticas, então quem diz o que falta
    -- responder é a conversa: com a Heloísa, encerrada ou parada, o que ela já
    -- tratou não espera ninguém; com a equipe, espera desde que passou, até
    -- alguém responder (também pelo próprio número ou com um contato na ficha).
    -- Sem CPF nem CNPJ: de "dados" só saem o nome e o que já foi tratado.
    parceira AS (
      SELECT DISTINCT ON (pc.chave) pc.chave, pc.id, pc.parceiro_id, pc.etapa, pc.situacao,
        coalesce(pa.nome, nullif(pc.dados ->> 'empresa', ''), nullif(pc.dados ->> 'nome', ''),
          nullif(pc.dados ->> 'representanteNome', '')) AS nome,
        greatest(pa.ultimo_contato, CASE WHEN pc.situacao = 'humano' THEN (
          SELECT max(o.criado_em) FROM public.whatsapp_avulsas o
          WHERE o.chave = pc.chave AND o.numero IN (${outrosNumeros}) AND o.direcao = 'enviada'
            AND NOT o.automatica AND coalesce(o.entrega, '') <> 'failed') END) AS respondida_em,
        -- Folga de 5 s: quem assume respondendo grava as duas coisas quase
        -- juntas, uma no relógio do servidor e outra no do banco.
        CASE WHEN pc.situacao = 'humano' THEN pc.humano_desde - interval '5 seconds' END AS humano_desde,
        CASE WHEN pc.situacao <> 'humano'
          THEN (pc.dados -> '_conversa' ->> 'tratadaAte')::timestamptz END AS tratada_ate
      FROM public.parceiro_conversas pc
      LEFT JOIN public.parceiros pa ON pa.id = pc.parceiro_id
      WHERE ${o.numero === NUMERO_PRINCIPAL} ${soChaveParceira}
        -- Respondeu que o assunto é o crédito dela: é cliente.
        AND pc.dados -> '_conversa' ->> 'assunto' IS DISTINCT FROM 'credito'
      ORDER BY pc.chave, pc.ultima_recebida_em DESC NULLS LAST
    ),
    msgs AS (
      ${doLead}
      -- Nomes explícitos: no número acompanhado este SELECT é o único (sem a
      -- parte dos leads acima), e é dele que vêm os nomes das colunas.
      SELECT a.chave, a.criado_em,
        (a.direcao = 'recebida') AS entrada,
        (a.direcao = 'recebida' AND (h.tratada_ate IS NULL OR a.criado_em > h.tratada_ate)) AS pendente,
        -- A resposta automática a número sem cadastro não é resposta de verdade.
        (a.direcao = 'enviada' AND NOT a.automatica AND coalesce(a.entrega, '') <> 'failed') AS conta,
        a.conteudo, a.autor_id, a.ecoada, a.entrega,
        (a.midia ->> 'mime') AS midia_mime
      FROM public.whatsapp_avulsas a
      LEFT JOIN estado ea ON ea.chave = a.chave
      LEFT JOIN parceira h ON h.chave = a.chave
      WHERE a.numero = ${o.numero} ${soChaveA} ${corteA}
        AND a.criado_em > coalesce(ea.excluida_em, '-infinity'::timestamptz)
    ),
    -- Resposta por outro canal (últimos 7 dias, ou a janela pedida), registrada no lead: ligação
    -- atendida, e-mail, reunião, contato, WhatsApp pessoal, "Revisei — dei
    -- retorno" e o antigo "Último contato registrado".
    externas AS (
      SELECT c.chave, max(i.criado_em) AS em
      FROM public.interacoes i
      JOIN chaves c ON c.lead_id = i.lead_id
      WHERE i.autor_id IS NOT NULL
        AND i.criado_em > ${externasDesde}::timestamptz
        AND (
          (i.tipo IN ('ligacao', 'email', 'reuniao', 'contato', 'whatsapp_enviado')
            AND coalesce(i.metadata ->> 'canal', '') <> 'whatsapp_ia'
            AND NOT (i.tipo = 'ligacao'
              AND coalesce(i.metadata ->> 'atendida', i.metadata ->> 'atendeu', 'true') = 'false'))
          OR (i.tipo = 'anotacao'
            AND (coalesce(i.metadata ->> 'contato', '') = 'true' OR i.conteudo = 'Último contato registrado'))
        )
      GROUP BY c.chave
    ),
    agg AS (
      SELECT m.chave,
        max(m.criado_em) AS ultima_em,
        max(m.criado_em) FILTER (WHERE m.entrada) AS ultima_entrada_em,
        max(m.criado_em) FILTER (WHERE m.pendente) AS ultima_pendente_em,
        max(m.criado_em) FILTER (WHERE m.conta) AS ultima_saida_em,
        count(*) FILTER (
          WHERE m.entrada AND m.criado_em > coalesce(e.lida_em, '-infinity'::timestamptz)
        )::int AS nao_lidas
      FROM msgs m
      LEFT JOIN estado e ON e.chave = m.chave
      GROUP BY m.chave
    ),
    conv AS (
      SELECT g.*, e.resolvida_em, e.arquivada_em,
        greatest(g.ultima_saida_em, x.em, h.respondida_em) AS ultima_resposta_em,
        -- Desde quando alguém da equipe deve resposta (null = nada em aberto).
        greatest(g.ultima_pendente_em, h.humano_desde) AS pendente_em
      FROM agg g
      LEFT JOIN estado e ON e.chave = g.chave
      LEFT JOIN externas x ON x.chave = g.chave
      LEFT JOIN parceira h ON h.chave = g.chave
    )
  `;
}

/** Mesma regra de `estaEsperando` (regras.ts), em SQL. */
function condicaoEsperando(janelaMs: number = ESPERANDO_JANELA_MS): SQL {
  const desde = new Date(Date.now() - janelaMs).toISOString();
  return sql`(conv.pendente_em > ${desde}::timestamptz
    AND conv.pendente_em > coalesce(greatest(conv.ultima_resposta_em, conv.resolvida_em, conv.arquivada_em), '-infinity'::timestamptz))`;
}

/** Mesma regra de `estaArquivada` (regras.ts), em SQL. */
const ARQUIVADA = sql`(conv.arquivada_em IS NOT NULL
  AND conv.arquivada_em >= coalesce(greatest(conv.ultima_entrada_em, conv.pendente_em), '-infinity'::timestamptz))`;

function escaparLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

type LinhaConversa = {
  chave: string;
  ultima_em: unknown;
  cursor: string;
  ultima_entrada_em: unknown;
  pendente_em: unknown;
  ultima_resposta_em: unknown;
  resolvida_em: unknown;
  arquivada_em: unknown;
  nao_lidas: number;
  ultima_entrada: boolean;
  ultima_conteudo: string | null;
  ultima_autor_id: string | null;
  ultima_ecoada: boolean;
  ultima_entrega: string | null;
  ultima_midia_mime: string | null;
  lead_id: string | null;
  lead_nome: string | null;
  lead_status: string | null;
  lead_whatsapp: string | null;
  nome_perfil: string | null;
  avulsa_telefone: string | null;
  parceira_id: string | null;
  parceira_parceiro_id: string | null;
  parceira_nome: string | null;
  parceira_etapa: EtapaConversa;
  parceira_situacao: SituacaoConversa;
};

/** Mensagem sem autor: a Heloísa, no número dela; o assistente, no do consultor. */
const autorAutomatico = (numero: string) => (numero === NUMERO_PRINCIPAL ? "heloisa" : "assistente");

function montarResumo(r: LinhaConversa, agora: Date, numero: string): ConversaResumo {
  const ultimaEntrada = aData(r.ultima_entrada_em);
  const pendente = aData(r.pendente_em);
  // O número que escreveu (wa_id, com DDI) vem primeiro; senão o do lead, com o
  // 55 se foi salvo sem ele.
  const telefone = r.avulsa_telefone?.replace(/[^0-9]/g, "") || destinoMeta(r.lead_whatsapp);
  const nome =
    r.lead_nome?.trim() || r.parceira_nome?.trim() || r.nome_perfil?.trim() || (telefone ? `+${telefone}` : r.chave);
  const fecha = janelaFechaEm(ultimaEntrada);
  return {
    chave: r.chave,
    nome,
    nomePerfil: r.nome_perfil,
    telefone,
    leadId: r.lead_id,
    leadStatus: r.lead_status,
    parceiro: r.parceira_id
      ? {
          parceiroId: r.parceira_parceiro_id,
          conversaId: r.parceira_id,
          nome: r.parceira_nome?.trim() || null,
          etapa: r.parceira_etapa,
          situacao: r.parceira_situacao,
        }
      : null,
    ultimaEm: aIso(r.ultima_em) ?? agora.toISOString(),
    ultimaPrevia: previaMensagem(r.ultima_conteudo, r.ultima_midia_mime),
    ultimaAutor: r.ultima_entrada
      ? "cliente"
      : r.ultima_autor_id
        ? "equipe"
        : r.ultima_ecoada
          ? "consultor"
          : autorAutomatico(numero),
    ultimaEntrega: r.ultima_entrega,
    naoLidas: Number(r.nao_lidas ?? 0),
    esperando: estaEsperando(
      {
        ultimaEntradaEm: pendente,
        ultimaRespostaEm: aData(r.ultima_resposta_em),
        resolvidaEm: aData(r.resolvida_em),
        arquivadaEm: aData(r.arquivada_em),
      },
      agora,
    ),
    arquivada: estaArquivada({
      arquivadaEm: aData(r.arquivada_em),
      ultimaEntradaEm: pendente && (!ultimaEntrada || pendente > ultimaEntrada) ? pendente : ultimaEntrada,
    }),
    ultimaEntradaEm: ultimaEntrada?.toISOString() ?? null,
    janelaFechaEm: fecha && janelaAberta(ultimaEntrada, agora) ? fecha.toISOString() : null,
    resolvidaEm: aIso(r.resolvida_em),
    cursor: `${r.cursor}|${r.chave}`,
  };
}

/**
 * Quais clientes escreveram e ainda não tiveram resposta, em qualquer número da
 * caixa. Devolve SÓ o lead e a hora, nunca o conteúdo: é o que o consultor vê
 * na Minha mesa (owner, 25/12/2026). A hora é a da primeira mensagem sem
 * resposta; um "ok" ou "obrigado" não conta. Best-effort: falhou, lista vazia.
 *
 * `janelaMs` olha mais para trás que os 7 dias das telas; `estrito` repassa a
 * falha. O encerramento automático usa os dois: na dúvida, não encerra.
 */
export async function clientesSemResposta(
  alvo: { consultorId: string } | { leadId: string; whatsapp: string | null },
  { janelaMs = ESPERANDO_JANELA_MS, estrito = false }: { janelaMs?: number; estrito?: boolean } = {},
): Promise<Map<string, Date>> {
  const saida = new Map<string, Date>();
  const chave = "leadId" in alvo ? chaveWhatsapp(alvo.whatsapp) : null;
  if ("leadId" in alvo && !chave) return saida;
  const doAlvo =
    "leadId" in alvo ? sql`l.id = ${alvo.leadId}` : sql`l.consultor_id = ${alvo.consultorId}`;
  // Uma folga de um dia: a resposta pode ser um pouco mais velha que a janela.
  const desde = new Date(Date.now() - janelaMs - 24 * 60 * 60 * 1000);
  for (const numero of numerosDaCaixa()) {
    try {
      const rows = (await db.execute(sql`
        WITH ${ctes({ numero: numero.id, desde, chave })},
        alvo AS (
          SELECT DISTINCT ON (c.chave) c.chave, l.id
          FROM chaves c
          JOIN public.leads l ON l.id = c.lead_id
          WHERE c.chave ~ '^[0-9]{8}$' AND l.status NOT IN ${TERMINAIS} AND ${doAlvo}
          ORDER BY c.chave, l.created_at DESC
        )
        SELECT alvo.id AS lead_id, m.criado_em, m.conteudo
        FROM conv
        JOIN alvo ON alvo.chave = conv.chave
        JOIN msgs m ON m.chave = conv.chave AND m.pendente
          AND m.criado_em > coalesce(
            greatest(conv.ultima_resposta_em, conv.resolvida_em, conv.arquivada_em),
            '-infinity'::timestamptz)
        WHERE ${condicaoEsperando(janelaMs)}
        ORDER BY m.criado_em
      `)) as unknown as { lead_id: string; criado_em: unknown; conteudo: string | null }[];
      for (const r of rows) {
        const em = aData(r.criado_em);
        if (!em || ehSoCortesia(r.conteudo)) continue;
        const atual = saida.get(r.lead_id);
        if (!atual || em < atual) saida.set(r.lead_id, em);
      }
    } catch (e) {
      if (estrito) throw e;
      console.error("[whatsapp/inbox] clientes sem resposta:", e);
    }
  }
  return saida;
}

export const POR_PAGINA_CONVERSAS = 40;

/**
 * Lista de conversas de um número, da mais recente para a mais antiga. `chave`
 * busca uma só (cabeçalho da conversa aberta). `busca`: nome do lead, do
 * parceiro ou do perfil, ou parte do telefone (4+ dígitos).
 */
export async function listarConversas(opts: {
  numero?: string;
  filtro?: FiltroConversas;
  busca?: string | null;
  cursor?: string | null;
  chave?: string | null;
  limite?: number;
}): Promise<{ conversas: ConversaResumo[]; proximo: string | null }> {
  const numero = opts.numero ?? NUMERO_PRINCIPAL;
  const limite = Math.min(Math.max(opts.limite ?? POR_PAGINA_CONVERSAS, 1), 100);
  const agora = new Date();
  const filtros: SQL[] = [];

  if (opts.chave != null && !ehChaveValida(opts.chave)) return { conversas: [], proximo: null };
  const chave = opts.chave ?? null;
  // Arquivadas só aparecem no filtro delas (e no cabeçalho da conversa aberta).
  if (!chave) filtros.push(opts.filtro === "arquivadas" ? ARQUIVADA : sql`NOT ${ARQUIVADA}`);
  switch (opts.filtro) {
    case "nao_lidas":
      filtros.push(sql`conv.nao_lidas > 0`);
      break;
    case "esperando":
      filtros.push(condicaoEsperando());
      break;
    case "sem_cadastro":
      filtros.push(sql`(p.id IS NULL AND h.parceiro_id IS NULL)`);
      break;
  }
  const busca = opts.busca?.trim().slice(0, 80);
  if (busca) {
    const digitos = busca.replace(/[^0-9]/g, "");
    if (digitos.length >= 4 && digitos.length >= busca.replace(/[\s()+-]/g, "").length) {
      const padrao = `%${digitos}%`;
      filtros.push(sql`(
        regexp_replace(coalesce(p.whatsapp, ''), '[^0-9]', '', 'g') LIKE ${padrao}
        OR coalesce(perfil.telefone, '') LIKE ${padrao}
      )`);
    } else {
      const padrao = `%${escaparLike(busca)}%`;
      filtros.push(
        sql`(p.nome ILIKE ${padrao} OR h.nome ILIKE ${padrao} OR perfil.nome_perfil ILIKE ${padrao})`,
      );
    }
  }
  const cur = lerCursor(opts.cursor);
  if (cur) {
    filtros.push(sql`(conv.ultima_em, conv.chave) < (${cur.em}::timestamptz, ${cur.id})`);
  }
  const onde = filtros.length ? sql.join(filtros, sql` AND `) : sql`true`;

  const rows = (await db.execute(sql`
    WITH ${ctes({ numero, desde: null, chave })},
    ult AS (
      SELECT DISTINCT ON (m.chave)
        m.chave, m.entrada, m.conteudo, m.autor_id, m.ecoada, m.entrega, m.midia_mime
      FROM msgs m
      ORDER BY m.chave, m.criado_em DESC
    ),
    -- O lead da conversa: o mesmo que a Heloísa escolhe (acharLead) — ativo
    -- antes de encerrado, em conversa com ela antes dos outros, mais novo.
    principal AS (
      SELECT DISTINCT ON (c.chave) c.chave, l.id, l.nome, l.status, l.whatsapp
      FROM chaves c
      JOIN public.leads l ON l.id = c.lead_id
      WHERE c.chave ~ '^[0-9]{8}$'
      ORDER BY c.chave,
        (l.status IN ${TERMINAIS}) ASC,
        (l.qualif_whatsapp_status IS NOT NULL) DESC,
        l.created_at DESC
    )
    SELECT conv.chave,
      conv.ultima_em,
      conv.ultima_em::text AS cursor,
      conv.ultima_entrada_em,
      conv.pendente_em,
      conv.ultima_resposta_em,
      conv.resolvida_em,
      conv.arquivada_em,
      conv.nao_lidas,
      ult.entrada AS ultima_entrada,
      ult.conteudo AS ultima_conteudo,
      ult.autor_id AS ultima_autor_id,
      ult.ecoada AS ultima_ecoada,
      ult.entrega AS ultima_entrega,
      ult.midia_mime AS ultima_midia_mime,
      p.id AS lead_id,
      p.nome AS lead_nome,
      p.status AS lead_status,
      p.whatsapp AS lead_whatsapp,
      perfil.nome_perfil,
      perfil.telefone AS avulsa_telefone,
      h.id AS parceira_id,
      h.parceiro_id AS parceira_parceiro_id,
      h.nome AS parceira_nome,
      h.etapa AS parceira_etapa,
      h.situacao AS parceira_situacao
    FROM conv
    JOIN ult ON ult.chave = conv.chave
    LEFT JOIN principal p ON p.chave = conv.chave
    LEFT JOIN parceira h ON h.chave = conv.chave
    LEFT JOIN LATERAL (
      SELECT a.nome_perfil, a.telefone
      FROM public.whatsapp_avulsas a
      WHERE a.numero = ${numero} AND a.chave = conv.chave AND a.direcao = 'recebida'
      ORDER BY (a.nome_perfil IS NOT NULL) DESC, a.criado_em DESC
      LIMIT 1
    ) perfil ON true
    WHERE ${onde}
    ORDER BY conv.ultima_em DESC, conv.chave DESC
    LIMIT ${limite + 1}
  `)) as unknown as LinhaConversa[];

  const temMais = rows.length > limite;
  const pagina = rows.slice(0, limite).map((r) => montarResumo(r, agora, numero));
  return {
    conversas: pagina,
    proximo: temMais ? (pagina[pagina.length - 1]?.cursor ?? null) : null,
  };
}

/**
 * Conversas esperando resposta num número. Só olha os últimos 7 dias — é o que
 * a regra considera — então custa pouco mesmo com o histórico crescendo.
 */
export async function contarEsperando(numero: string = NUMERO_PRINCIPAL): Promise<number> {
  const desde = new Date(Date.now() - ESPERANDO_JANELA_MS);
  const rows = (await db.execute(sql`
    WITH ${ctes({ numero, desde, chave: null })}
    SELECT count(*)::int AS n FROM conv WHERE ${condicaoEsperando()}
  `)) as unknown as { n: number }[];
  return Number(rows[0]?.n ?? 0);
}

/** Esperando resposta, por número da caixa (e o total, para o menu). */
export async function contarEsperandoPorNumero(): Promise<{
  total: number;
  porNumero: Record<string, number>;
}> {
  const numeros = numerosDaCaixa();
  const contas = await Promise.all(numeros.map((n) => contarEsperando(n.id)));
  const porNumero: Record<string, number> = {};
  numeros.forEach((n, i) => {
    porNumero[n.id] = contas[i] ?? 0;
  });
  return { total: contas.reduce((a, b) => a + b, 0), porNumero };
}

/**
 * Leads com esse telefone, o principal primeiro (mesma ordem do acharLead).
 * Quase sempre um só; mais de um = cadastro repetido do mesmo número.
 */
export async function leadsDaChave(chave: string): Promise<LeadDaConversa[]> {
  if (!ehChaveValida(chave)) return [];
  const rows = (await db.execute(sql`
    SELECT l.id, l.nome, l.status, l.whatsapp, l.consultor_id, u.nome AS consultor_nome, l.produto
    FROM public.leads l
    LEFT JOIN public.users u ON u.id = l.consultor_id
    WHERE l.whatsapp IS NOT NULL AND public.wa_chave(l.whatsapp) = ${chave}
    ORDER BY (l.status IN ${TERMINAIS}) ASC,
      (l.qualif_whatsapp_status IS NOT NULL) DESC,
      l.created_at DESC
  `)) as unknown as {
    id: string;
    nome: string;
    status: string;
    whatsapp: string | null;
    consultor_id: string | null;
    consultor_nome: string | null;
    produto: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    nome: r.nome,
    status: r.status,
    whatsapp: r.whatsapp,
    consultorId: r.consultor_id,
    consultorNome: r.consultor_nome,
    produto: r.produto,
  }));
}

export const POR_PAGINA_MENSAGENS = 50;

type LinhaMensagem = {
  origem: "i" | "a";
  id: string;
  criado_em: unknown;
  cursor: string;
  entrada: boolean;
  conteudo: string | null;
  autor_id: string | null;
  autor_nome: string | null;
  entrega: string | null;
  entrega_erro: string | null;
  midia_path: string | null;
  midia_mime: string | null;
  midia_nome: string | null;
  audio: string | null;
  ecoada: boolean;
  client_id: string | null;
};

/**
 * Mensagens da conversa, da mais nova para trás (`cursor` = antes desta).
 * Devolve em ordem cronológica, como na tela.
 */
export async function listarMensagens(
  chave: string,
  leadIds: string[],
  opts: { numero?: string; cursor?: string | null; limite?: number } = {},
): Promise<{ mensagens: MensagemInbox[]; anteriores: string | null }> {
  if (!ehChaveValida(chave)) return { mensagens: [], anteriores: null };
  const numero = opts.numero ?? NUMERO_PRINCIPAL;
  const limite = Math.min(Math.max(opts.limite ?? POR_PAGINA_MENSAGENS, 1), 200);
  const cur = lerCursor(opts.cursor);

  const dosLeads =
    numero === NUMERO_PRINCIPAL && leadIds.length
      ? sql`
      SELECT 'i' AS origem, i.id::text AS id, i.criado_em, i.criado_em::text AS cursor,
        (i.tipo = 'whatsapp_recebido') AS entrada,
        i.conteudo, i.autor_id, u.nome AS autor_nome,
        (i.metadata ->> 'entrega') AS entrega,
        (i.metadata ->> 'entrega_erro') AS entrega_erro,
        (i.metadata -> 'midia' ->> 'storagePath') AS midia_path,
        (i.metadata -> 'midia' ->> 'mime') AS midia_mime,
        (i.metadata -> 'midia' ->> 'nome') AS midia_nome,
        (i.metadata ->> 'audio') AS audio,
        false AS ecoada,
        (i.metadata ->> 'client_id') AS client_id
      FROM public.interacoes i
      LEFT JOIN public.users u ON u.id = i.autor_id
      WHERE i.lead_id IN (${sql.join(
        leadIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
        AND i.tipo IN ('whatsapp_recebido', 'whatsapp_enviado')
        AND (i.metadata ->> 'canal') = 'whatsapp_ia'
      UNION ALL`
      : sql``;

  const rows = (await db.execute(sql`
    SELECT * FROM (
      ${dosLeads}
      SELECT 'a' AS origem, a.id::text AS id, a.criado_em, a.criado_em::text AS cursor,
        (a.direcao = 'recebida') AS entrada,
        a.conteudo, a.autor_id, u.nome AS autor_nome,
        a.entrega, a.entrega_erro,
        (a.midia ->> 'storagePath') AS midia_path,
        (a.midia ->> 'mime') AS midia_mime,
        (a.midia ->> 'nome') AS midia_nome,
        (a.midia ->> 'audio') AS audio,
        a.ecoada,
        a.client_id::text AS client_id
      FROM public.whatsapp_avulsas a
      LEFT JOIN public.users u ON u.id = a.autor_id
      WHERE a.numero = ${numero} AND a.chave = ${chave}
    ) x
    WHERE ${cur ? sql`(x.criado_em, x.id) < (${cur.em}::timestamptz, ${cur.id})` : sql`true`}
      -- Conversa excluída da caixa: só o que veio depois do corte.
      AND x.criado_em > coalesce(
        (SELECT e.excluida_em FROM public.whatsapp_conversas e WHERE e.numero = ${numero} AND e.chave = ${chave}),
        '-infinity'::timestamptz
      )
    ORDER BY x.criado_em DESC, x.id DESC
    LIMIT ${limite + 1}
  `)) as unknown as LinhaMensagem[];

  const agora = Date.now();
  const temMais = rows.length > limite;
  const pagina = rows.slice(0, limite);
  const mensagens = pagina
    .map((r): MensagemInbox => {
      const temMidia = !!(r.midia_path && r.midia_mime);
      const criado = aData(r.criado_em);
      const travada =
        r.entrega === "enviando" && !!criado && agora - criado.getTime() > ENVIO_SEM_CONFIRMACAO_MS;
      return {
        id: `${r.origem}:${r.id}`,
        entrada: r.entrada,
        autor: r.entrada ? "cliente" : r.autor_id ? "equipe" : r.ecoada ? "consultor" : autorAutomatico(numero),
        autorNome: r.autor_nome,
        texto: temMidia ? legendaSemMarcador(r.conteudo) : r.conteudo,
        criadoEm: criado?.toISOString() ?? new Date(agora).toISOString(),
        entrega: travada ? "failed" : r.entrega,
        entregaErro: travada
          ? "Envio não confirmado. Confira com o cliente antes de mandar de novo."
          : motivoFalhaEntrega(r.entrega_erro, numero === NUMERO_PRINCIPAL),
        midia: temMidia ? { id: `${r.origem}:${r.id}`, mime: r.midia_mime!, nome: r.midia_nome } : null,
        audio: !r.entrada && ehAudioId(r.audio) ? r.audio : null,
        automatica: !r.entrada && !r.autor_id && !r.ecoada,
        clientId: r.client_id,
        cursor: `${r.cursor}|${r.id}`,
      };
    })
    .reverse();
  const maisAntiga = pagina[pagina.length - 1];
  return {
    mensagens,
    anteriores: temMais && maisAntiga ? `${maisAntiga.cursor}|${maisAntiga.id}` : null,
  };
}

// Onde ficam os arquivos que o WhatsApp traz: na pasta do lead (`<uuid>/whatsapp/…`)
// ou na de números sem cadastro / acompanhados (`whatsapp-avulsas/…`).
const CAMINHO_DE_MIDIA = /^(?:[0-9a-f-]{36}\/whatsapp\/|whatsapp-avulsas\/)[0-9A-Za-z/._-]+$/;

/** Caminho do arquivo de uma mensagem ("i:<uuid>" ou "a:<uuid>"), para a rota de mídia. */
export async function caminhoDaMidia(
  mensagemId: string,
): Promise<{ storagePath: string; mime: string; nome: string | null } | null> {
  const m = /^([ia]):([0-9a-f-]{36})$/.exec(mensagemId);
  if (!m) return null;
  const [, origem, id] = m;
  const rows = (
    origem === "i"
      ? await db.execute(sql`
          SELECT (metadata -> 'midia' ->> 'storagePath') AS path, (metadata -> 'midia' ->> 'mime') AS mime,
            (metadata -> 'midia' ->> 'nome') AS nome
          FROM public.interacoes
          WHERE id = ${id}::uuid
            AND tipo IN ('whatsapp_recebido', 'whatsapp_enviado')
            AND (metadata ->> 'canal') = 'whatsapp_ia'
        `)
      : await db.execute(sql`
          SELECT (midia ->> 'storagePath') AS path, (midia ->> 'mime') AS mime, (midia ->> 'nome') AS nome
          FROM public.whatsapp_avulsas WHERE id = ${id}::uuid
        `)
  ) as unknown as { path: string | null; mime: string | null; nome: string | null }[];
  const r = rows[0];
  // Só arquivos das pastas do WhatsApp — nunca assina um caminho qualquer
  // (metadata de interação também pode vir de quem registra contato na ficha).
  if (!r?.path || !r.mime || !CAMINHO_DE_MIDIA.test(r.path) || r.path.includes("..")) return null;
  return { storagePath: r.path, mime: r.mime, nome: r.nome };
}
