import "server-only";

import {
  and,
  asc,
  desc,
  eq,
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
import { prepararMensagemPasso } from "@/lib/cadencia/render";
import type { CadenciaStatus } from "@/lib/cadencia/tipos";
import { condicoesAtalhoSaude } from "@/lib/leads/busca";
import { conversasComHeloisa, modeloDeQuemConversou } from "@/lib/leads/conversa-heloisa";
import { NAO_CONTATO_TIPOS } from "@/lib/leads/interacao-tipos";
import {
  ALTO_VALOR_CENTAVOS,
  DIAS_CADENCIA_PARADA,
  DIAS_SEM_CONTATO,
  cadenciaParada,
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
import type { Produto } from "@/lib/produtos";
import { INICIO_OBRIGATORIO, quandoFalado } from "@/lib/reunioes/desfecho";
import { seguro } from "@/lib/promessas/registrar";
import { cabeRetomarConversa } from "@/lib/promessas/regras";
import { renderTemplate } from "@/lib/templates";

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

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

function brl(centavos: number | null): string | null {
  if (!centavos) return null;
  return (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

// Mensagens default das linhas fora da cadência (1º contato / reativação /
// update). Sem emoji fora do BMP — pré-preenchidas via wa.me.
function msgPrimeiroContato(
  nome: string,
  valorCentavos: number | null,
  produto: string,
): string {
  const v = brl(valorCentavos);
  // Condomínio: `nome` é o do condomínio e o contato é o síndico — sem
  // primeiro nome, e o produto é outro.
  if (produto === "CONDOMINIO") {
    return `Olá! Aqui é da Credios — sou o consultor responsável pela solicitação de crédito do ${nome.trim()}${v ? ` (${v})` : ""}. Posso te ligar rapidinho pra entender a necessidade do condomínio e já encaminhar a análise?`;
  }
  return `Olá, ${primeiroNome(nome)}! Aqui é da Credios — sou o consultor responsável pela sua solicitação de crédito com garantia de imóvel${v ? ` de ${v}` : ""}. Posso te ligar rapidinho pra entender o seu caso e já acelerar a análise?`;
}

function msgUpdateNegociacao(nome: string): string {
  return `Oi, ${primeiroNome(nome)}! Passando pra te dar um retorno: a sua operação segue em análise e estou acompanhando de perto com os bancos. Qualquer novidade te aviso na hora. Precisa de algo enquanto isso?`;
}

function msgReativacao(nome: string, valorCentavos: number | null): string {
  const v = brl(valorCentavos);
  return `Oi, ${primeiroNome(nome)}! Não quero deixar o seu crédito${v ? ` de ${v}` : ""} parado. Me diz um horário bom hoje que eu te chamo e a gente define o próximo passo?`;
}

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
  previa: string | null = null,
): FilaItem {
  return {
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
    previa,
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
  const cadencias = await listCadencias();
  const comCadencia = paresComCadencia(cadencias);

  const [
    promessas,
    reunioesSemDesfecho,
    primeiroContato,
    docsNovos,
    cadencia,
    negociacaoParada,
    altoValorParado,
    faxina,
  ] = await Promise.all([
    qPromessas(consultorId, produto, agora),
    qReuniaoSemDesfecho(consultorId, produto, agora),
    qPrimeiroContato(consultorId, produto, agora),
    qDocsNovos(consultorId, produto, agora),
    qCadenciaDue(consultorId, produto, agora, cadencias, consultorNome),
    qNegociacaoParada(consultorId, produto, agora),
    qAltoValorParado(consultorId, comCadencia, produto, agora),
    qFaxina(consultorId, produto, agora, cadencias),
  ]);

  await retomarConversas([...promessas, ...primeiroContato, ...cadencia], consultorNome);

  const candidatos: FilaItem[] = [
    ...promessas,
    ...reunioesSemDesfecho,
    ...primeiroContato,
    ...docsNovos,
    ...cadencia,
    ...negociacaoParada,
    ...altoValorParado,
    ...faxina.itens,
  ];

  await anexarPerfil(candidatos);
  const grupos = montarGrupos(candidatos);

  // Só as linhas que vão ao navegador ganham o último registro.
  const enviados = [...grupos.agora.itens, ...grupos.hoje.itens, ...grupos.decidir.itens];
  await anexarUltimoRegistro(enviados);

  const faxinaHoje = grupos.decidir.itens.filter((i) => i.motivoTipo === "faxina").length;
  return {
    grupos,
    faxina: {
      hoje: faxinaHoje,
      aguardando: Math.max(0, faxina.restantes - faxina.itens.length),
    },
  };
}

/**
 * Quem já contou tudo à Heloísa e ainda não falou com o consultor recebe a
 * mensagem que retoma a conversa, em vez de "posso te ligar pra entender o seu
 * caso?". No passo da cadência, o servidor manda o mesmo texto (rota cadencia).
 */
async function retomarConversas(itens: FilaItem[], consultorNome: string | null): Promise<void> {
  const alvo = itens.filter(
    (i) =>
      (i.acao.tipo === "promessa" && i.acao.retoma) ||
      i.acao.tipo === "contato_direto" ||
      i.acao.tipo === "mensagem",
  );
  const conversas = await conversasComHeloisa(alvo.map((i) => i.leadId));
  if (conversas.size === 0) return;
  const modelo = await modeloDeQuemConversou();
  for (const item of alvo) {
    const conversa = conversas.get(item.leadId);
    if (!conversa) continue;
    const mensagem = renderTemplate(modelo, {
      nome: item.leadNome,
      cidade: item.cidade,
      estado: item.estado,
      valorCreditoCentavos: item.valorCreditoCentavos,
      valorImovelCentavos: null,
      consultor: consultorNome,
      ...conversa,
    });
    item.previa = mensagem;
    if (item.acao.tipo === "promessa" || item.acao.tipo === "contato_direto") {
      item.acao = { ...item.acao, mensagem };
    }
  }
}

/** Selo A1/A2 (e a prioridade do Perfil A no "Agora"). */
async function anexarPerfil(itens: FilaItem[]): Promise<void> {
  const ids = Array.from(new Set(itens.map((i) => i.leadId)));
  if (ids.length === 0) return;
  const perfis = await db
    .select({ id: leadsTable.id, perfil: leadsTable.perfilLead })
    .from(leadsTable)
    .where(and(inArray(leadsTable.id, ids), inArray(leadsTable.perfilLead, ["A1", "A2"])));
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
        { tipo: "promessa", retoma: cabeRetomarConversa(r.motivo) },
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
  const [comAlerta, recentes] = await Promise.all([
    db
      .select({ ...colunasLead, atribuidoEm: leadsTable.atribuidoEm, perfilLead: leadsTable.perfilLead })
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
      .select({ ...colunasLead, atribuidoEm: leadsTable.atribuidoEm, perfilLead: leadsTable.perfilLead })
      .from(leadsTable)
      .where(
        and(
          eq(leadsTable.consultorId, consultorId),
          doProduto(produto),
          eq(leadsTable.status, "novo"),
          gte(leadsTable.atribuidoEm, new Date(agora.getTime() - 3 * MS_DIA)),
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
    { base: LeadBase; atribuidoEm: Date | null; perfil: string | null; alerta: boolean }
  >();
  for (const r of recentes) {
    mapa.set(r.leadId, { base: r, atribuidoEm: r.atribuidoEm, perfil: r.perfilLead, alerta: false });
  }
  for (const r of comAlerta) {
    mapa.set(r.leadId, { base: r, atribuidoEm: r.atribuidoEm, perfil: r.perfilLead, alerta: true });
  }

  return Array.from(mapa.values()).map(({ base, atribuidoEm, perfil, alerta }) => {
    const mensagem = msgPrimeiroContato(base.leadNome, base.valorCreditoCentavos, base.produto);
    return novoItem(
      base,
      { tipo: "primeiro_contato", atribuidoEm, perfil, alertaAberto: alerta },
      agora,
      { tipo: "contato_direto", canal: "whatsapp", mensagem },
      mensagem,
    );
  });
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
  consultorNome: string | null,
): Promise<FilaItem[]> {
  // Passos da cadência vencendo HOJE (ou atrasados) — o coração da Mesa:
  // cada linha já diz o que fazer, com que mensagem, e tem botão de 1 toque.
  // Passo de decisão (fim da cadência) cai em "Decidir"; os outros em "Hoje".
  const fimHoje = endOfDayBrt(todayYmdBrt(agora));
  const rows = await db
    .select({
      ...colunasLead,
      valorImovelCentavos: leadsTable.valorImovelCentavos,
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

  // Os textos dos modelos, de uma vez só (a prévia não busca um a um).
  const idsModelo = Array.from(
    new Set(
      cadencias.flatMap((c) =>
        c.passos.map((p) => p.templateId).filter((t): t is string => !!t),
      ),
    ),
  );
  const conteudos = new Map<string, string>();
  if (idsModelo.length > 0) {
    const modelos = await db
      .select({ id: mensagensTemplate.id, conteudo: mensagensTemplate.conteudo })
      .from(mensagensTemplate)
      .where(inArray(mensagensTemplate.id, idsModelo));
    for (const m of modelos) conteudos.set(m.id, m.conteudo);
  }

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

    // Prévia: a mensagem do passo (ou a de apoio da ligação), sem criar link nenhum.
    const previa = passo.templateId
      ? await prepararMensagemPasso(
          {
            id: r.leadId,
            nome: r.leadNome,
            cidade: r.cidade,
            estado: r.estado,
            valorCreditoCentavos: r.valorCreditoCentavos,
            valorImovelCentavos: r.valorImovelCentavos,
            produto: r.produto,
          },
          { ...passo, tipo: "mensagem" },
          consultorNome,
          { previa: true, conteudos },
        ).catch(() => null)
      : null;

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
          temMensagem: passo.tipo === "ligacao" && !!passo.templateId,
          passoIdx: r.cadenciaPasso ?? 0,
          totalPassos: cad.passos.length,
          passoTitulo: passo.titulo,
          energia: passo.energia,
          atrasoDias,
        },
        previa,
      ),
    );
  }
  return out;
}

async function qNegociacaoParada(
  consultorId: string,
  produto: Produto | null,
  agora: Date,
): Promise<FilaItem[]> {
  const rows = await db
    .select({ ...colunasLead, updatedAt: leadsTable.updatedAt })
    .from(leadsTable)
    .where(
      and(
        eq(leadsTable.consultorId, consultorId),
        doProduto(produto),
        eq(leadsTable.status, "em_negociacao"),
        lt(leadsTable.updatedAt, sql`now() - ${SEM_CONTATO}`),
      ),
    )
    .limit(TETO);
  return rows.map((r) => {
    const mensagem = msgUpdateNegociacao(r.leadNome);
    return novoItem(
      r,
      { tipo: "negociacao_parada", diasParado: diasCorridos(r.updatedAt, agora) },
      agora,
      { tipo: "contato_direto", canal: "ligacao", mensagem },
      mensagem,
    );
  });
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
        notInArray(leadsTable.status, STATUS_TERMINAIS),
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
    const mensagem = msgReativacao(r.leadNome, r.valorCreditoCentavos);
    return novoItem(
      r,
      {
        tipo: "alto_valor_parado",
        diasSemContato: referencia ? diasCorridos(referencia, agora) : DIAS_SEM_CONTATO,
      },
      agora,
      { tipo: "contato_direto", canal: "whatsapp", mensagem },
      mensagem,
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
