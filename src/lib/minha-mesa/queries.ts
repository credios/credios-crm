import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNull,
  lt,
  not,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import {
  duplicidadesPendentes,
  interacoes,
  leadCondominio,
  leads as leadsTable,
  mensagensTemplate,
  promessasContato,
  reunioes,
  scoreSolicitacoes,
  slaAlertas,
  users as usersTable,
} from "../../../db/schema";
import { db } from "@/lib/db";
import { endOfDayBrt, startOfDayBrt, todayYmdBrt } from "@/lib/datetime/brt";
import { cadenciaDoLead, listCadencias } from "@/lib/cadencia/config";
import { prepararMensagem } from "@/lib/cadencia/render";
import { chaveDaTarefa, type CadenciaStatus } from "@/lib/cadencia/tipos";
import { PERFIS_A } from "@/lib/leads/perfil";
import { condicoesAtalhoSaude } from "@/lib/leads/busca";
import { NAO_CONTATO_TIPOS } from "@/lib/leads/interacao-tipos";
import { levaLink } from "@/lib/leads/mensagem-pronta";
import { nomeDaMensagem } from "@/lib/mensagens/catalogo";
import { fatosDosLeads } from "@/lib/mensagens/fatos";
import {
  ETAPAS_DE_ANALISE,
  mensagemDaAcao,
  sugerirMensagem,
  type AcaoComMensagem,
} from "@/lib/mensagens/sugestao";
import {
  ALTO_VALOR_CENTAVOS,
  DIAS_CADENCIA_PARADA,
  DIAS_SEM_CONTATO,
  cadenciaParada,
  chaveDaLinha,
  classificar,
  diasCorridos,
  montarGrupos,
  textoUltimoRegistro,
  type Fato,
  type FilaAcao,
  type FilaItem,
  type GrupoFila,
  type GrupoMesa,
} from "@/lib/minha-mesa/grupos";
import { pilotoIaLigado, sqlNoPiloto } from "@/lib/piloto/sql";
import { sqlPrazoDesde } from "@/lib/sla/prazo";
import type { Produto } from "@/lib/produtos";
import { INICIO_OBRIGATORIO, quandoFalado } from "@/lib/reunioes/desfecho";
import { seguro } from "@/lib/promessas/registrar";
import { clientesSemResposta } from "@/lib/whatsapp/inbox/consultas";

export type {
  FilaAcao,
  FilaItem,
  FilaItemTipo,
  GrupoFila,
  GrupoMesa,
} from "@/lib/minha-mesa/grupos";

// Filtro de produto da Mesa (?produto=). Ausente = todos os produtos.
function doProduto(produto?: Produto | null) {
  return produto ? eq(leadsTable.produto, produto) : undefined;
}

// Cadência é por (status, produto): um status pode ter cadência em CGI e não
// em condomínio. Estes helpers levam o par pra dentro do SQL.
type ParCadencia = { status: string; produto: string };

function paresComCadencia(cadencias: CadenciaStatus[]): ParCadencia[] {
  return cadencias
    .filter((c) => c.ativa)
    .map((c) => ({ status: c.statusKey, produto: c.produto }));
}

/** Condição SQL: o (status, produto) do lead tem cadência ativa. */
function leadTemCadencia(pares: ParCadencia[]) {
  return sql`(${leadsTable.status}, ${leadsTable.produto}) IN (${sql.join(
    pares.map((p) => sql`(${p.status}, ${p.produto})`),
    sql`, `,
  )})`;
}

/** `interval '5 days'` — constante inteira do código, nunca dado de usuário. */
const SEM_CONTATO = sql.raw(`interval '${DIAS_SEM_CONTATO} days'`);

const STATUS_TERMINAIS = ["fechado", "perdido", "desqualificado"];

// Teto de segurança de cada consulta (a contagem real vem das linhas devolvidas;
// ninguém tem tantos itens na mesa).
const TETO = 500;

const MS_DIA = 24 * 60 * 60 * 1000;

// ============================================================================
// FILA DA MESA — grupos Agora · Hoje · Decidir
// ============================================================================

/** Colunas do lead que toda consulta da fila devolve. */
const colunasLead = {
  leadId: leadsTable.id,
  leadNome: leadsTable.nome,
  whatsapp: leadsTable.whatsapp,
  status: leadsTable.status,
  produto: leadsTable.produto,
  origem: leadsTable.origem,
  cidade: leadsTable.cidade,
  estado: leadsTable.estado,
  valorCreditoCentavos: leadsTable.valorCreditoCentavos,
};

type LeadBase = {
  leadId: string;
  leadNome: string;
  whatsapp: string | null;
  status: string;
  produto: string;
  origem: string | null;
  cidade: string | null;
  estado: string | null;
  valorCreditoCentavos: number | null;
};

function novoItem(
  base: LeadBase,
  fato: Fato,
  agora: Date,
  acao: FilaAcao,
): FilaItem {
  return {
    chave: chaveDaLinha(base.leadId, fato, acao, agora),
    leadId: base.leadId,
    leadNome: base.leadNome,
    whatsapp: base.whatsapp,
    status: base.status,
    produto: base.produto,
    origem: base.origem,
    cidade: base.cidade,
    estado: base.estado,
    valorCreditoCentavos: base.valorCreditoCentavos,
    perfil: null,
    ...classificar(fato, agora),
    acao,
    // Preenchidos depois, só nas linhas que vão ao navegador.
    mensagem: null,
    tarefa: null,
    ultimoRegistro: null,
  };
}

export type FilaMesa = {
  grupos: Record<GrupoMesa, GrupoFila>;
  /** A faxina é dosada (20 por dia): o que entrou hoje e o que ainda espera. */
  faxina: { hoje: number; aguardando: number };
};

export async function getFilaMesa(
  consultorId: string,
  produto: Produto | null,
  /** Nome de quem é dono da mesa — assina a prévia das mensagens. */
  consultorNome: string | null,
): Promise<FilaMesa> {
  const agora = new Date();
  // docs_paradas e esfriando foram substituídos pela CADÊNCIA (playbook
  // executável): cada linha já é uma ação pronta com data pra acontecer.
  const [cadencias, esperando] = await Promise.all([
    listCadencias(),
    // Só o lead e a hora: o conteúdo da conversa não vem para cá.
    clientesSemResposta({ consultorId }),
  ]);
  const comCadencia = paresComCadencia(cadencias);

  const [
    promessas,
    reunioesSemDesfecho,
    primeiroContato,
    docsNovos,
    cadencia,
    semNoticia,
    altoValorParado,
    faxina,
    responderam,
  ] = await Promise.all([
    qPromessas(consultorId, produto, agora),
    qReuniaoSemDesfecho(consultorId, produto, agora),
    qPrimeiroContato(consultorId, produto, agora),
    qDocsNovos(consultorId, produto, agora),
    qCadenciaDue(consultorId, produto, agora, cadencias),
    qSemNoticia(consultorId, produto, agora),
    qAltoValorParado(consultorId, comCadencia, produto, agora),
    qFaxina(consultorId, produto, agora, cadencias),
    qResponderam(consultorId, produto, agora, esperando),
  ]);

  // No prazo, o primeiro contato já cobra a resposta. Depois que envelhece, quem
  // escreveu volta como "Respondeu".
  const noPrazo = new Set(primeiroContato.filter((i) => i.grupo === "agora").map((i) => i.leadId));

  const candidatos: FilaItem[] = [
    ...promessas,
    ...responderam.filter((i) => !noPrazo.has(i.leadId)),
    ...reunioesSemDesfecho,
    ...primeiroContato,
    ...docsNovos,
    ...cadencia,
    ...semNoticia,
    ...altoValorParado,
    ...faxina.itens,
  ];

  await anexarPerfil(candidatos);
  const grupos = montarGrupos(candidatos);

  // Só as linhas que vão ao navegador ganham o último registro e a mensagem.
  const enviados = [...grupos.agora.itens, ...grupos.hoje.itens, ...grupos.decidir.itens];
  await Promise.all([
    anexarUltimoRegistro(enviados),
    anexarMensagens(enviados, cadencias, esperando, consultorNome),
  ]);

  const faxinaHoje = grupos.decidir.itens.filter((i) => i.motivoTipo === "faxina").length;
  return {
    grupos,
    faxina: {
      hoje: faxinaHoje,
      aguardando: Math.max(0, faxina.restantes - faxina.itens.length),
    },
  };
}

/** O que cada linha faz com mensagem; null = a linha não manda nada. */
function acaoComMensagem(i: FilaItem): AcaoComMensagem | null {
  switch (i.acao.tipo) {
    case "promessa":
    case "mensagem":
    case "ligacao":
    case "decisao":
      return i.acao.tipo;
    case "faxina":
      return "retomar";
    case "contato_direto":
      return i.motivoTipo === "dar_noticia"
        ? "dar_noticia"
        : i.motivoTipo === "alto_valor_parado"
          ? "retomar"
          : "primeiro_contato";
    default:
      return null;
  }
}

/** O corpo bruto do webhook é grande e a mesa não usa. */
const CADASTRO_SEM_PAYLOAD = (() => {
  const { rawPayload, ...colunas } = getTableColumns(leadsTable);
  void rawPayload;
  return colunas;
})();

/**
 * A mensagem de cada linha: a mesma sugestão da ficha (`sugerirMensagem`), já com
 * os dados do cliente e sem criar link nenhum. Best-effort: sem ela, a linha
 * ainda abre a conversa.
 */
async function anexarMensagens(
  itens: FilaItem[],
  cadencias: CadenciaStatus[],
  esperando: Map<string, Date>,
  consultorNome: string | null,
): Promise<void> {
  const ids = itens.map((i) => i.leadId);
  if (ids.length === 0) return;
  try {
    const [linhas, sindicos, modelos] = await Promise.all([
      db.select(CADASTRO_SEM_PAYLOAD).from(leadsTable).where(inArray(leadsTable.id, ids)),
      db
        .select({ leadId: leadCondominio.leadId, nome: leadCondominio.sindicoNome })
        .from(leadCondominio)
        .where(inArray(leadCondominio.leadId, ids)),
      db
        .select({
          id: mensagensTemplate.id,
          nome: mensagensTemplate.nome,
          conteudo: mensagensTemplate.conteudo,
          ativa: mensagensTemplate.ativa,
          produto: mensagensTemplate.produto,
        })
        .from(mensagensTemplate),
    ]);
    const cadastros = linhas.map((l) => ({ ...l, rawPayload: null }));
    const sindicoDe = new Map(sindicos.map((c) => [c.leadId, c.nome]));
    const fatos = await fatosDosLeads(cadastros, { cadencias, esperando });
    const conteudos = new Map(modelos.map((m) => [m.id, m.conteudo]));
    const porId = new Map(cadastros.map((l) => [l.id, l]));
    await Promise.all(
      itens.map(async (item) => {
        const lead = porId.get(item.leadId);
        const doLead = fatos.get(item.leadId);
        const acao = acaoComMensagem(item);
        if (!lead || !doLead) return;
        item.tarefa = chaveDaTarefa(lead);
        if (!acao) return;
        // Desligada em Configurações, a mensagem não sai daqui.
        const emUso = (idDaMensagem: string) =>
          modelos.find((m) => m.id === idDaMensagem && m.ativa && m.produto === lead.produto);
        const sugestao = sugerirMensagem(doLead.fatos);
        const id = mensagemDaAcao({
          acao,
          produto: lead.produto,
          sugestao: sugestao?.mensagemId && !emUso(sugestao.mensagemId) ? null : sugestao,
          tarefaId:
            cadenciaDoLead(cadencias, lead)?.passos[lead.cadenciaPasso ?? -1]?.templateId ?? null,
        });
        const modelo = id ? emUso(id) : undefined;
        if (!modelo) return;
        const texto = await prepararMensagem(lead, modelo.id, consultorNome, {
          previa: true,
          conteudos,
          dados: {
            reuniao: doLead.reuniao,
            conversa: doLead.conversa,
            sindico: sindicoDe.get(lead.id) ?? null,
          },
        });
        if (!texto) return;
        item.mensagem = {
          id: modelo.id,
          nome: nomeDaMensagem(modelo.nome),
          texto,
          levaLink: levaLink(modelo.conteudo),
        };
      }),
    );
  } catch (e) {
    console.error("[mesa] mensagens da fila:", e);
  }
}

/** Selo AA, A ou B (e a prioridade do Perfil A no "Agora"). */
async function anexarPerfil(itens: FilaItem[]): Promise<void> {
  const ids = Array.from(new Set(itens.map((i) => i.leadId)));
  if (ids.length === 0) return;
  const perfis = await db
    .select({ id: leadsTable.id, perfil: leadsTable.perfilLead })
    .from(leadsTable)
    .where(and(inArray(leadsTable.id, ids), inArray(leadsTable.perfilLead, [...PERFIS_A, "B"])));
  const porId = new Map(perfis.map((p) => [p.id, p.perfil]));
  for (const item of itens) item.perfil = porId.get(item.leadId) ?? null;
}

/** Última interação de contato de cada lead (uma linha de contexto na linha aberta). */
async function anexarUltimoRegistro(itens: FilaItem[]): Promise<void> {
  const ids = Array.from(new Set(itens.map((i) => i.leadId)));
  if (ids.length === 0) return;
  const rows = await db
    .selectDistinctOn([interacoes.leadId], {
      leadId: interacoes.leadId,
      tipo: interacoes.tipo,
      conteudo: interacoes.conteudo,
      criadoEm: interacoes.criadoEm,
    })
    .from(interacoes)
    .where(
      and(
        inArray(interacoes.leadId, ids),
        notInArray(interacoes.tipo, ["mudanca_status", "mudanca_atribuicao", "evento_sistema"]),
      ),
    )
    .orderBy(interacoes.leadId, desc(interacoes.criadoEm));
  const porLead = new Map(rows.map((r) => [r.leadId, r]));
  for (const item of itens) {
    const r = porLead.get(item.leadId);
    item.ultimoRegistro = r
      ? { texto: textoUltimoRegistro(r.tipo, r.conteudo), quando: r.criadoEm.toISOString() }
      : null;
  }
}

/** Clientes que ouviram uma hora para hoje (ou que já passou) e ainda esperam. */
async function qPromessas(
  consultorId: string,
  produto: Produto | null,
  agora: Date,
): Promise<FilaItem[]> {
  return seguro("fila da mesa", [], async () => {
    const rows = await db
      .select({
        ...colunasLead,
        para: promessasContato.prometidaPara,
        pedida: promessasContato.horaPedida,
        dita: promessasContato.ditaAoCliente,
        motivo: promessasContato.motivo,
        assunto: promessasContato.assunto,
      })
      .from(promessasContato)
      .innerJoin(leadsTable, eq(leadsTable.id, promessasContato.leadId))
      .where(
        and(
          eq(promessasContato.status, "aberta"),
          // Quem o cliente ouviu que vai falar com ele. Trocar o dono do lead
          // leva a promessa junto (reatribuirLead).
          sql`coalesce(${promessasContato.consultorId}, ${leadsTable.consultorId}) = ${consultorId}`,
          doProduto(produto),
          // As de outro dia aparecem no dia (a ficha mostra desde já).
          lt(promessasContato.prometidaPara, endOfDayBrt(todayYmdBrt(agora))),
        ),
      )
      .limit(TETO);
    return rows.map((r) =>
      novoItem(
        r,
        { tipo: "promessa", para: r.para, pedida: r.pedida, dita: r.dita, motivo: r.motivo, assunto: r.assunto },
        agora,
        { tipo: "promessa" },
      ),
    );
  });
}

async function qReuniaoSemDesfecho(
  consultorId: string,
  produto: Produto | null,
  agora: Date,
): Promise<FilaItem[]> {
  // Reunião que já terminou e ninguém registrou como foi. Passou de 7 dias, a
  // linha vira decisão (grupo Decidir), não urgência.
  const rows = await db
    .select({
      reuniaoId: reunioes.id,
      inicio: reunioes.inicio,
      ...colunasLead,
    })
    .from(reunioes)
    .innerJoin(leadsTable, eq(leadsTable.id, reunioes.leadId))
    .where(
      and(
        eq(reunioes.consultorId, consultorId),
        doProduto(produto),
        eq(reunioes.status, "agendada"),
        lt(reunioes.fim, sql`now()`),
        // Lead já encerrado (desqualificado/perdido/fechado) não volta pra Mesa
        // cobrando desfecho — a decisão sobre o lead já foi tomada.
        notInArray(leadsTable.status, STATUS_TERMINAIS),
        // Só para as antigas: status mudou DEPOIS da reunião → ela aconteceu.
        // As da regra nova saem daqui apenas com o registro.
        or(
          gte(reunioes.inicio, INICIO_OBRIGATORIO),
          sql`not exists (
            select 1 from ${interacoes} i
            where i.lead_id = ${leadsTable.id}
              and i.tipo = 'mudanca_status'
              and i.criado_em > ${reunioes.inicio}
          )`,
        ),
      ),
    )
    .limit(TETO);
  return rows.map((r) =>
    novoItem(r, { tipo: "reuniao_sem_desfecho", inicio: r.inicio }, agora, {
      tipo: "desfecho_reuniao",
      reuniaoId: r.reuniaoId,
      quando: quandoFalado(r.inicio, agora),
    }),
  );
}

async function qPrimeiroContato(
  consultorId: string,
  produto: Produto | null,
  agora: Date,
): Promise<FilaItem[]> {
  // Lead 'novo' sem primeiro contato: (a) os que têm alerta de atraso em aberto,
  // de qualquer idade; (b) os atribuídos nos últimos 3 dias, ainda dentro do
  // prazo (ou prestes a estourar). A idade decide o grupo (`classificar`).
  const colunas = {
    ...colunasLead,
    atribuidoEm: leadsTable.atribuidoEm,
    prazoDesde: sql<Date | null>`${sql.raw(sqlPrazoDesde('"leads"'))}`.mapWith(leadsTable.atribuidoEm),
    perfilLead: leadsTable.perfilLead,
  };
  const [comAlerta, recentes] = await Promise.all([
    db
      .select(colunas)
      .from(slaAlertas)
      .innerJoin(leadsTable, eq(leadsTable.id, slaAlertas.leadId))
      .where(
        and(
          eq(leadsTable.consultorId, consultorId),
          doProduto(produto),
          eq(slaAlertas.tipo, "primeiro_contato_atrasado"),
          isNull(slaAlertas.resolvidoEm),
          // SLA de 1º contato só faz sentido em 'novo' — lead encerrado (ou que
          // já avançou de estágio) não pode cobrar 1º contato na Mesa.
          eq(leadsTable.status, "novo"),
        ),
      )
      .limit(TETO),
    db
      .select(colunas)
      .from(leadsTable)
      .where(
        and(
          eq(leadsTable.consultorId, consultorId),
          doProduto(produto),
          eq(leadsTable.status, "novo"),
          gte(leadsTable.atribuidoEm, new Date(agora.getTime() - 3 * MS_DIA)),
          // Escolheu ser atendido pela Heloísa: sem cobrança de primeiro contato.
          pilotoIaLigado() ? sql`NOT ${sql.raw(sqlNoPiloto('"leads"."id"'))}` : undefined,
          // Sem primeiro contato: nenhum contato depois que o lead foi atribuído.
          or(
            isNull(leadsTable.ultimoContato),
            lt(leadsTable.ultimoContato, leadsTable.atribuidoEm),
          ),
        ),
      )
      .limit(TETO),
  ]);

  const mapa = new Map<
    string,
    { base: LeadBase & { atribuidoEm: Date | null; prazoDesde: Date | null; perfilLead: string | null }; alerta: boolean }
  >();
  for (const r of recentes) {
    mapa.set(r.leadId, { base: r, alerta: false });
  }
  for (const r of comAlerta) {
    mapa.set(r.leadId, { base: r, alerta: true });
  }

  return Array.from(mapa.values()).map(({ base, alerta }) =>
    novoItem(
      base,
      {
        tipo: "primeiro_contato",
        atribuidoEm: base.atribuidoEm,
        prazoDesde: base.prazoDesde,
        perfil: base.perfilLead,
        alertaAberto: alerta,
      },
      agora,
      { tipo: "contato_direto", canal: "whatsapp" },
    ),
  );
}

/** Clientes que escreveram por último, em qualquer número da caixa de entrada. */
async function qResponderam(
  consultorId: string,
  produto: Produto | null,
  agora: Date,
  esperando: Map<string, Date>,
): Promise<FilaItem[]> {
  const ids = Array.from(esperando.keys());
  if (ids.length === 0) return [];
  const rows = await db
    .select(colunasLead)
    .from(leadsTable)
    .where(
      and(
        eq(leadsTable.consultorId, consultorId),
        doProduto(produto),
        notInArray(leadsTable.status, STATUS_TERMINAIS),
        inArray(leadsTable.id, ids),
      ),
    );
  return rows.map((r) =>
    novoItem(r, { tipo: "respondeu", desde: esperando.get(r.leadId)! }, agora, {
      tipo: "respondeu",
    }),
  );
}

async function qDocsNovos(
  consultorId: string,
  produto: Produto | null,
  agora: Date,
): Promise<FilaItem[]> {
  // Cliente anexou documento(s) pelo portal e o consultor ainda não fez NADA
  // depois disso (nenhuma interação manual) → linha cobrando revisão. Some
  // assim que o consultor age no lead (registrar contato, "Revisei", status…).
  const rows = await db
    .select({
      ...colunasLead,
      docsNovos: sql<number>`(
        select count(*)::int from ${interacoes} d
        where d.lead_id = ${leadsTable.id}
          and d.tipo = 'documento_recebido'
          and d.criado_em > coalesce((
            select max(i.criado_em) from ${interacoes} i
            where i.lead_id = ${leadsTable.id} and i.autor_id is not null
          ), '-infinity')
      )`,
    })
    .from(leadsTable)
    .where(
      and(
        eq(leadsTable.consultorId, consultorId),
        doProduto(produto),
        notInArray(leadsTable.status, STATUS_TERMINAIS),
        // Pré-filtro BARATO (índice parcial de documento_recebido): a imensa
        // maioria dos leads não tem doc nenhum e sai aqui sem tocar no max().
        sql`exists (
          select 1 from ${interacoes} d
          where d.lead_id = ${leadsTable.id}
            and d.tipo = 'documento_recebido'
        )`,
      ),
    )
    .limit(TETO);
  return rows
    .filter((r) => r.docsNovos > 0)
    .map((r) =>
      novoItem(r, { tipo: "docs_novos", quantidade: r.docsNovos }, agora, {
        tipo: "revisar_docs",
        quantidade: r.docsNovos,
      }),
    );
}

async function qCadenciaDue(
  consultorId: string,
  produto: Produto | null,
  agora: Date,
  cadencias: CadenciaStatus[],
): Promise<FilaItem[]> {
  // Passos da cadência vencendo HOJE (ou atrasados) — o coração da Mesa:
  // cada linha já diz o que fazer, com que mensagem, e tem botão de 1 toque.
  // Passo de decisão (fim da cadência) cai em "Decidir"; os outros em "Hoje".
  const fimHoje = endOfDayBrt(todayYmdBrt(agora));
  const rows = await db
    .select({
      ...colunasLead,
      cadenciaPasso: leadsTable.cadenciaPasso,
      cadenciaProximaEm: leadsTable.cadenciaProximaEm,
      ultimoContato: leadsTable.ultimoContato,
      atribuidoEm: leadsTable.atribuidoEm,
    })
    .from(leadsTable)
    .where(
      and(
        eq(leadsTable.consultorId, consultorId),
        doProduto(produto),
        notInArray(leadsTable.status, STATUS_TERMINAIS),
        sql`${leadsTable.cadenciaPasso} is not null`,
        lt(leadsTable.cadenciaProximaEm, fimHoje),
      ),
    )
    .limit(TETO);
  if (rows.length === 0) return [];

  const out: FilaItem[] = [];
  for (const r of rows) {
    const cad = cadenciaDoLead(cadencias, r);
    const passo = cad?.passos[r.cadenciaPasso ?? -1];
    if (!cad || !passo) continue; // config mudou — some da fila, hook realinha
    const atrasoDias = r.cadenciaProximaEm
      ? Math.max(0, Math.floor((agora.getTime() - r.cadenciaProximaEm.getTime()) / MS_DIA))
      : 0;
    const referencia = r.ultimoContato ?? r.atribuidoEm;
    const diasSemContato = referencia ? diasCorridos(referencia, agora) : null;
    // Cadência parada há uma semana ou mais: não é tarefa de hoje, é decisão
    // (a faxina, em `qFaxina`, pega esse lead com Manter/Encerrar).
    if (cadenciaParada({ passoTipo: passo.tipo, atrasoDias, diasSemContato })) continue;

    out.push(
      novoItem(
        r,
        {
          tipo: "cadencia",
          passoTipo: passo.tipo,
          passoIdx: r.cadenciaPasso ?? 0,
          totalPassos: cad.passos.length,
          titulo: passo.titulo,
          energia: passo.energia,
          atrasoDias,
          diasSemContato,
        },
        agora,
        {
          tipo: passo.tipo,
          passoIdx: r.cadenciaPasso ?? 0,
          totalPassos: cad.passos.length,
          passoTitulo: passo.titulo,
          energia: passo.energia,
          atrasoDias,
        },
      ),
    );
  }
  return out;
}

/**
 * "Dar notícia": em análise e em negociação ninguém cobra o cliente, a Credios é
 * que deve notícia. Conta do último CONTATO (antes contava qualquer alteração do
 * cadastro, e a linha sumia sem ninguém ter falado com ele).
 */
async function qSemNoticia(
  consultorId: string,
  produto: Produto | null,
  agora: Date,
): Promise<FilaItem[]> {
  const referencia = sql`coalesce(${leadsTable.ultimoContato}, ${leadsTable.atribuidoEm}, ${leadsTable.createdAt})`;
  const rows = await db
    .select({
      ...colunasLead,
      ultimoContato: leadsTable.ultimoContato,
      atribuidoEm: leadsTable.atribuidoEm,
      createdAt: leadsTable.createdAt,
    })
    .from(leadsTable)
    .where(
      and(
        eq(leadsTable.consultorId, consultorId),
        doProduto(produto),
        inArray(leadsTable.status, ETAPAS_DE_ANALISE),
        sql`${referencia} < now() - ${SEM_CONTATO}`,
      ),
    )
    .limit(TETO);
  return rows.map((r) =>
    novoItem(
      r,
      {
        tipo: "dar_noticia",
        diasSemContato: diasCorridos(r.ultimoContato ?? r.atribuidoEm ?? r.createdAt, agora),
      },
      agora,
      { tipo: "contato_direto", canal: "whatsapp" },
    ),
  );
}

async function qAltoValorParado(
  consultorId: string,
  comCadencia: ParCadencia[],
  produto: Produto | null,
  agora: Date,
): Promise<FilaItem[]> {
  const rows = await db
    .select({
      ...colunasLead,
      ultimoContato: leadsTable.ultimoContato,
      atribuidoEm: leadsTable.atribuidoEm,
    })
    .from(leadsTable)
    .where(
      and(
        eq(leadsTable.consultorId, consultorId),
        doProduto(produto),
        gte(leadsTable.valorCreditoCentavos, ALTO_VALOR_CENTAVOS),
        // Estágios com cadência ficam de fora: quem tem cadência ativa aparece
        // na linha de cadência; quem não tem, na FAXINA. Duplicar aqui só
        // afogava a fila com linhas antigas sem ação pronta.
        // Análise e negociação têm a linha própria ("Sem notícia há X dias").
        notInArray(leadsTable.status, [...STATUS_TERMINAIS, ...ETAPAS_DE_ANALISE]),
        // Com reunião marcada, o próximo contato já tem dia e hora.
        sql`not exists (
          select 1 from ${reunioes} r
          where r.lead_id = ${leadsTable.id} and r.status = 'agendada' and r.inicio > now()
        )`,
        ...(comCadencia.length > 0 ? [not(leadTemCadencia(comCadencia))] : []),
        or(
          and(
            isNull(leadsTable.ultimoContato),
            lt(leadsTable.atribuidoEm, sql`now() - ${SEM_CONTATO}`),
          ),
          lt(leadsTable.ultimoContato, sql`now() - ${SEM_CONTATO}`),
        ),
      ),
    )
    .limit(TETO);
  return rows.map((r) => {
    const referencia = r.ultimoContato ?? r.atribuidoEm;
    return novoItem(
      r,
      {
        tipo: "alto_valor_parado",
        diasSemContato: referencia ? diasCorridos(referencia, agora) : DIAS_SEM_CONTATO,
      },
      agora,
      { tipo: "contato_direto", canal: "whatsapp" },
    );
  });
}

// ============================================================================
// FAXINA — leads antigos sem cadência: vira parte do grupo Decidir
// ============================================================================

const FAXINA_QUOTA_DIA = 20;

/**
 * Leads em status com cadência que não andam: SEM cadência ativa (antigos, de
 * antes do playbook executável) ou com o passo vencido há 7+ dias, e sem
 * contato há 5+ dias. O consultor decide em 1 toque: retomar a cadência ou
 * encerrar. Dosado em 20/dia pra não afogar a Mesa.
 */
async function qFaxina(
  consultorId: string,
  produto: Produto | null,
  agora: Date,
  cadencias: CadenciaStatus[],
): Promise<{ itens: FilaItem[]; restantes: number }> {
  const comCadencia = paresComCadencia(cadencias);
  if (comCadencia.length === 0) return { itens: [], restantes: 0 };
  const inicioDia = startOfDayBrt(todayYmdBrt(agora));

  const [feitasRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.autorId, consultorId),
        gte(interacoes.criadoEm, inicioDia),
        sql`(${interacoes.metadata} ->> 'faxina') = 'true'`,
      ),
    );
  const quotaRestante = Math.max(0, FAXINA_QUOTA_DIA - (feitasRow?.count ?? 0));

  const base = and(
    eq(leadsTable.consultorId, consultorId),
    doProduto(produto),
    notInArray(leadsTable.status, STATUS_TERMINAIS),
    leadTemCadencia(comCadencia),
    // Sem cadência ativa, OU com a cadência parada há `DIAS_CADENCIA_PARADA`
    // dias ou mais (os mesmos que tiram o passo de "Hoje", em `qCadenciaDue`).
    or(
      isNull(leadsTable.cadenciaPasso),
      sql`${leadsTable.cadenciaProximaEm} <= now() - interval '${sql.raw(String(DIAS_CADENCIA_PARADA))} days'`,
    ),
    sql`coalesce(${leadsTable.ultimoContato}, ${leadsTable.atribuidoEm}, ${leadsTable.createdAt}) < now() - ${SEM_CONTATO}`,
  );

  const [totalRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(leadsTable)
    .where(base);
  const restantes = totalRow?.count ?? 0;
  if (quotaRestante === 0 || restantes === 0) return { itens: [], restantes };

  const rows = await db
    .select({
      ...colunasLead,
      ultimoContato: leadsTable.ultimoContato,
      atribuidoEm: leadsTable.atribuidoEm,
      createdAt: leadsTable.createdAt,
    })
    .from(leadsTable)
    .where(base)
    .orderBy(desc(leadsTable.valorCreditoCentavos))
    .limit(quotaRestante);

  return {
    restantes,
    itens: rows.map((r) => {
      const referencia = r.ultimoContato ?? r.atribuidoEm ?? r.createdAt;
      const diasParado = diasCorridos(referencia, agora);
      return novoItem(r, { tipo: "faxina", diasParado }, agora, { tipo: "faxina", diasParado });
    }),
  };
}

// ============================================================================
// NÚMEROS DA FAIXA E DO TRILHO
// ============================================================================

/** Quantos leads o consultor contatou hoje (contato real, não bastidor). */
export async function getContatosHoje(
  consultorId: string,
  produto: Produto | null,
): Promise<number> {
  const inicioDia = startOfDayBrt(todayYmdBrt());
  const [row] = await db
    .select({ count: sql<number>`count(distinct ${interacoes.leadId})::int` })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.autorId, consultorId),
        gte(interacoes.criadoEm, inicioDia),
        produto
          ? sql`exists (select 1 from ${leadsTable} l where l.id = ${interacoes.leadId} and l.produto = ${produto})`
          : undefined,
        // Exclui eventos de sistema E acontecimentos da operação — só
        // contatos reais com o cliente contam como "contatado hoje".
        notInArray(interacoes.tipo, [...NAO_CONTATO_TIPOS]),
      ),
    );
  return row?.count ?? 0;
}

/**
 * Leads ativos sem contato há mais de 5 dias — o número do link "ver na lista".
 * Usa as mesmas condições do filtro `?ultimoContato=esfriando` da lista, para o
 * número e o total da lista aberta pelo link serem o mesmo.
 */
export async function getSemContato(
  consultorId: string,
  produto: Produto | null,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(leadsTable)
    .where(
      and(
        eq(leadsTable.consultorId, consultorId),
        doProduto(produto),
        ...condicoesAtalhoSaude({ ultimoContato: "esfriando" }),
      ),
    );
  return row?.count ?? 0;
}

// ─── Próximas reuniões ──────────────────────────────────────────────────────

export type ProximaReuniao = {
  reuniaoId: string;
  inicio: Date;
  meetLink: string | null;
  leadId: string;
  leadNome: string;
  leadWhatsapp: string | null;
  leadStatus: string;
  valorCreditoCentavos: number | null;
  hoje: boolean;
};

/** TODAS as reuniões agendadas ainda por acontecer do consultor, na ordem em
 *  que vão acontecer — a agenda de compromissos da Mesa. (As que já passaram
 *  sem desfecho viram linha de cobrança na fila, não entram aqui.) */
export async function getProximasReunioes(
  consultorId: string,
  produto?: Produto | null,
): Promise<ProximaReuniao[]> {
  const rows = await db
    .select({
      reuniaoId: reunioes.id,
      inicio: reunioes.inicio,
      meetLink: reunioes.meetLink,
      leadId: leadsTable.id,
      leadNome: leadsTable.nome,
      leadWhatsapp: leadsTable.whatsapp,
      leadStatus: leadsTable.status,
      valorCreditoCentavos: leadsTable.valorCreditoCentavos,
    })
    .from(reunioes)
    .innerJoin(leadsTable, eq(leadsTable.id, reunioes.leadId))
    .where(
      and(
        eq(reunioes.consultorId, consultorId),
        doProduto(produto),
        eq(reunioes.status, "agendada"),
        gte(reunioes.inicio, sql`now()`),
        notInArray(leadsTable.status, STATUS_TERMINAIS),
      ),
    )
    .orderBy(asc(reunioes.inicio));

  const hojeYmd = todayYmdBrt();
  const ymdBrt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return rows.map((r) => ({ ...r, hoje: ymdBrt.format(r.inicio) === hojeYmd }));
}

// ─── Pendências do admin ────────────────────────────────────────────────────

export type SolicitacaoScorePendente = {
  id: string;
  criadoEm: Date;
  solicitanteNome: string;
  leadId: string;
  leadNome: string;
  valorCreditoCentavos: number | null;
};

/** Fila de aprovação do ADMIN: consultas de score pedidas pelos consultores. */
export async function getSolicitacoesScorePendentes(): Promise<
  SolicitacaoScorePendente[]
> {
  return db
    .select({
      id: scoreSolicitacoes.id,
      criadoEm: scoreSolicitacoes.criadoEm,
      solicitanteNome: usersTable.nome,
      leadId: leadsTable.id,
      leadNome: leadsTable.nome,
      valorCreditoCentavos: leadsTable.valorCreditoCentavos,
    })
    .from(scoreSolicitacoes)
    .innerJoin(leadsTable, eq(leadsTable.id, scoreSolicitacoes.leadId))
    .innerJoin(usersTable, eq(usersTable.id, scoreSolicitacoes.solicitadoPor))
    .where(eq(scoreSolicitacoes.status, "pendente"))
    .orderBy(asc(scoreSolicitacoes.criadoEm))
    .limit(20);
}

/** Contagem de duplicidades de CPF pendentes (pendência do admin na Mesa). */
export async function getDuplicidadesPendentesCount(): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(duplicidadesPendentes)
    .where(isNull(duplicidadesPendentes.resolvidoEm));
  return Number(r?.n ?? 0);
}

export type ValoresARevisar = {
  total: number;
  /** Os primeiros, para a linha do trilho abrir a ficha de cada um. */
  leads: { leadId: string; nome: string }[];
};

/** Leads ativos cujos valores o detector do formulário marcou e ninguém revisou. */
export async function getValoresARevisar(): Promise<ValoresARevisar> {
  const where = and(
    sql`${leadsTable.valoresSuspeitos} IS NOT NULL`,
    isNull(leadsTable.valoresRevisadoEm),
    notInArray(leadsTable.status, STATUS_TERMINAIS),
  );
  const [totalRow, leads] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(leadsTable).where(where),
    db
      .select({ leadId: leadsTable.id, nome: leadsTable.nome })
      .from(leadsTable)
      .where(where)
      .orderBy(desc(leadsTable.createdAt))
      .limit(5),
  ]);
  return { total: Number(totalRow[0]?.n ?? 0), leads };
}
