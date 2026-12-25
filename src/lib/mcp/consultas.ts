import "server-only";

import { and, desc, eq, inArray, isNull, lt, not, or, sql } from "drizzle-orm";

import {
  interacoes,
  leadAnotacoes,
  leadCondominio,
  leads as leadsTable,
  reunioes,
  users as usersTable,
} from "../../../db/schema";
import type { AppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import { formatBrlInteiro } from "@/lib/formatters/currency";
import { formatPhoneBr } from "@/lib/formatters/phone";
import { TIPOS_VISIVEIS, tituloDoContato } from "@/lib/leads/atividade";
import { isEventoSistema } from "@/lib/leads/interacao-tipos";
import { listLeads } from "@/lib/leads/list-leads";
import { textoDaInteracao, type RotulosTimeline } from "@/lib/leads/timeline-texto";
import { urlDoCrm } from "@/lib/mcp/acesso";
import { cortar, eventoPermitido, EVENTOS_PERMITIDOS, semDadosRestritos } from "@/lib/mcp/regras";
import { GRUPOS, type FilaItem } from "@/lib/minha-mesa/grupos";
import { getFilaMesa, getProximasReunioes } from "@/lib/minha-mesa/queries";
import { PRODUTO_LABEL, type Produto } from "@/lib/produtos";
import { listAllStatuses } from "@/lib/status/queries";
import { listLeadsQuerySchema } from "@/lib/validators/lead";

// Consultas do conector do Claude. SÓ LEITURA: nada aqui grava, nem auditoria
// (tests/mcp-conector.test.ts falha se aparecer insert/update/delete).
//
// Toda consulta leva o id do consultor no filtro, e as colunas são escolhidas
// uma a uma: campo novo em `leads` não aparece sozinho no conector.

/** Mensagem que o Claude pode repassar à pessoa. */
export class ErroDoConector extends Error {}

const ITENS_POR_GRUPO = 15;
const LEADS_POR_PAGINA = 20;

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const quando = (d: Date | string | null | undefined) => (d ? dataHora.format(new Date(d)) : null);
const reais = (c: number | null | undefined) => (c == null ? null : formatBrlInteiro(c));
const produtoLegivel = (p: string) => PRODUTO_LABEL[p as Produto] ?? p;
const linkDoLead = (id: string) => `${urlDoCrm()}/leads/${id}`;
const livre = (t: string | null | undefined, max = 1500) => cortar(semDadosRestritos(t), max);

async function rotulosDeStatus(): Promise<Record<string, string>> {
  const todos = await listAllStatuses();
  return Object.fromEntries(todos.map((s) => [s.key, s.label]));
}

/** Remove chaves vazias: resposta menor e sem "null" para o Claude interpretar. */
function semVazios<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ""),
  ) as Partial<T>;
}

export async function minhaMesa(user: AppUser, produto: Produto | null) {
  const [fila, proximas, status] = await Promise.all([
    getFilaMesa(user.id, produto, user.nome),
    getProximasReunioes(user.id, produto),
    rotulosDeStatus(),
  ]);

  const item = (i: FilaItem) =>
    semVazios({
      lead_id: i.leadId,
      nome: i.leadNome,
      motivo: i.motivo,
      instrucao: i.instrucao,
      etapa: status[i.status] ?? i.status,
      produto: produtoLegivel(i.produto),
      valor_buscado: reais(i.valorCreditoCentavos),
      perfil: i.perfil,
      // No fim da etapa o texto é a despedida, só para quem for encerrar.
      mensagem_sugerida: i.acao.tipo === "decisao" ? null : livre(i.mensagem?.texto ?? null, 600),
      ultimo_registro: i.ultimoRegistro
        ? `${quando(i.ultimoRegistro.quando)}: ${livre(i.ultimoRegistro.texto, 200)}`
        : null,
      link: linkDoLead(i.leadId),
    });

  return {
    ...Object.fromEntries(
      GRUPOS.map((g) => [
        g,
        {
          total: fila.grupos[g].total,
          atrasados: fila.grupos[g].atrasados,
          itens: fila.grupos[g].itens.slice(0, ITENS_POR_GRUPO).map(item),
        },
      ]),
    ),
    reunioes_de_hoje: proximas.filter((r) => r.hoje).map((r) => reuniao(r, status)),
  };
}

function reuniao(
  r: Awaited<ReturnType<typeof getProximasReunioes>>[number],
  status: Record<string, string>,
) {
  return semVazios({
    lead_id: r.leadId,
    nome: r.leadNome,
    inicio: quando(r.inicio),
    etapa: status[r.leadStatus] ?? r.leadStatus,
    valor_buscado: reais(r.valorCreditoCentavos),
    link_da_reuniao: r.meetLink,
    link: linkDoLead(r.leadId),
  });
}

export async function minhasReunioes(user: AppUser, produto: Produto | null) {
  const [proximas, status] = await Promise.all([
    getProximasReunioes(user.id, produto),
    rotulosDeStatus(),
  ]);
  return { total: proximas.length, reunioes: proximas.map((r) => reuniao(r, status)) };
}

export async function buscarLeads(
  user: AppUser,
  f: { texto?: string; etapas?: string[]; produto?: Produto; incluir_encerrados?: boolean; pagina?: number },
) {
  const status = await rotulosDeStatus();
  const desconhecidas = (f.etapas ?? []).filter((e) => !(e in status));
  if (desconhecidas.length > 0) {
    throw new ErroDoConector(
      `Etapa desconhecida: ${desconhecidas.join(", ")}. Use uma destas chaves: ${Object.entries(status)
        .map(([k, l]) => `${k} (${l})`)
        .join(", ")}.`,
    );
  }

  const filtros = listLeadsQuerySchema.parse({
    page: f.pagina ?? 1,
    pageSize: LEADS_POR_PAGINA,
    status: f.etapas?.join(",") || undefined,
    produto: f.produto,
    q: f.texto?.trim() || undefined,
    // `listLeads` já restringe pelo perfil; aqui o filtro vai explícito também.
    consultorId: user.id,
  });
  const { data, pagination } = await listLeads(
    {
      ...filtros,
      incluirEncerrados: f.incluir_encerrados ?? false,
      incluirFechados: f.incluir_encerrados ?? false,
    },
    user,
  );

  return {
    total: pagination.total,
    pagina: pagination.page,
    paginas: pagination.totalPages,
    leads: data.map((l) =>
      semVazios({
        lead_id: l.id,
        nome: l.nome,
        etapa: status[l.status] ?? l.status,
        produto: produtoLegivel(l.produto),
        valor_buscado: reais(l.valorCreditoCentavos),
        valor_do_imovel: reais(l.valorImovelCentavos),
        cidade: [l.cidade, l.estado].filter(Boolean).join("/"),
        origem: l.origem,
        perfil: l.perfilLead === "padrao" ? null : l.perfilLead,
        primeiro_contato_atrasado: l.slaAtrasado || null,
        ultimo_contato: quando(l.ultimoContato),
        criado_em: quando(l.createdAt),
        link: linkDoLead(l.id),
      }),
    ),
  };
}

/** Lead do próprio consultor, ou erro. Lead alheio e inexistente dão a mesma resposta. */
function doConsultor(user: AppUser, leadId: string) {
  return and(eq(leadsTable.id, leadId), eq(leadsTable.consultorId, user.id));
}
const naoEncontrado = () => new ErroDoConector("Lead não encontrado entre os seus leads.");

export async function fichaDoLead(user: AppUser, leadId: string) {
  const [l] = await db
    .select({
      id: leadsTable.id,
      nome: leadsTable.nome,
      status: leadsTable.status,
      produto: leadsTable.produto,
      perfilLead: leadsTable.perfilLead,
      whatsapp: leadsTable.whatsapp,
      email: leadsTable.email,
      cidade: leadsTable.cidade,
      estado: leadsTable.estado,
      estadoCivil: leadsTable.estadoCivil,
      ocupacao: leadsTable.ocupacao,
      rendaMensalCentavos: leadsTable.rendaMensalCentavos,
      tipoPessoa: leadsTable.tipoPessoa,
      objetivoCredito: leadsTable.objetivoCredito,
      tipoImovel: leadsTable.tipoImovel,
      tipoImovelDetalhes: leadsTable.tipoImovelDetalhes,
      situacaoImovel: leadsTable.situacaoImovel,
      valorImovelCentavos: leadsTable.valorImovelCentavos,
      saldoDevedorCentavos: leadsTable.saldoDevedorCentavos,
      valorCreditoCentavos: leadsTable.valorCreditoCentavos,
      conjugeNome: leadsTable.conjugeNome,
      conjugeCompoeRenda: leadsTable.conjugeCompoeRenda,
      conjugeRendaCentavos: leadsTable.conjugeRendaCentavos,
      conjugeOcupacao: leadsTable.conjugeOcupacao,
      qualifObjetivo: leadsTable.qualifObjetivo,
      qualifTitularidade: leadsTable.qualifTitularidade,
      qualifImovelRegularizado: leadsTable.qualifImovelRegularizado,
      qualifPendenciaJuridica: leadsTable.qualifPendenciaJuridica,
      qualifUrgencia: leadsTable.qualifUrgencia,
      origem: leadsTable.origem,
      parceiroNome: leadsTable.parceiroNome,
      observacoesParceiro: leadsTable.observacoesParceiro,
      motivoDesqualificacao: leadsTable.motivoDesqualificacao,
      cadenciaProximaEm: leadsTable.cadenciaProximaEm,
      ultimoContato: leadsTable.ultimoContato,
      atribuidoEm: leadsTable.atribuidoEm,
      createdAt: leadsTable.createdAt,
    })
    .from(leadsTable)
    .where(doConsultor(user, leadId))
    .limit(1);
  if (!l) throw naoEncontrado();

  const [status, anotacoes, encontros, condominios] = await Promise.all([
    rotulosDeStatus(),
    db
      .select({
        titulo: leadAnotacoes.titulo,
        conteudo: leadAnotacoes.conteudo,
        autor: usersTable.nome,
        createdAt: leadAnotacoes.createdAt,
      })
      .from(leadAnotacoes)
      .leftJoin(usersTable, eq(usersTable.id, leadAnotacoes.autorId))
      .where(eq(leadAnotacoes.leadId, l.id))
      .orderBy(desc(leadAnotacoes.createdAt))
      .limit(20),
    db
      .select({ inicio: reunioes.inicio, status: reunioes.status, meetLink: reunioes.meetLink })
      .from(reunioes)
      .where(and(eq(reunioes.leadId, l.id), eq(reunioes.consultorId, user.id)))
      .orderBy(desc(reunioes.inicio))
      .limit(5),
    l.produto === "CONDOMINIO"
      ? db
          .select({
            cnpj: leadCondominio.cnpj,
            sindico: leadCondominio.sindicoNome,
            administradora: leadCondominio.administradora,
            unidades: leadCondominio.numUnidades,
            arrecadacaoMensalCentavos: leadCondominio.arrecadacaoMensalCentavos,
            inadimplenciaBps: leadCondominio.inadimplenciaBps,
            fundoReservaCentavos: leadCondominio.fundoReservaCentavos,
            finalidadeDetalhes: leadCondominio.finalidadeDetalhes,
            prazoDesejadoMeses: leadCondominio.prazoDesejadoMeses,
            assembleiaStatus: leadCondominio.assembleiaStatus,
            assembleiaData: leadCondominio.assembleiaData,
          })
          .from(leadCondominio)
          .where(eq(leadCondominio.leadId, l.id))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const ltv =
    l.valorImovelCentavos && l.valorCreditoCentavos
      ? `${(((l.valorCreditoCentavos + (l.saldoDevedorCentavos ?? 0)) / l.valorImovelCentavos) * 100).toFixed(1).replace(".", ",")}%`
      : null;
  const c = condominios[0];

  return semVazios({
    lead_id: l.id,
    nome: l.nome,
    etapa: status[l.status] ?? l.status,
    motivo_do_encerramento: livre(l.motivoDesqualificacao, 300),
    produto: produtoLegivel(l.produto),
    perfil: l.perfilLead === "padrao" ? null : l.perfilLead,
    contato: semVazios({
      whatsapp: l.whatsapp ? formatPhoneBr(l.whatsapp) : null,
      email: l.email,
      cidade: [l.cidade, l.estado].filter(Boolean).join("/"),
    }),
    cliente: semVazios({
      estado_civil: l.estadoCivil,
      ocupacao: l.ocupacao,
      renda_mensal_declarada: reais(l.rendaMensalCentavos),
      tipo_pessoa: l.tipoPessoa,
      conjuge: l.conjugeNome,
      conjuge_compoe_renda: l.conjugeCompoeRenda,
      conjuge_renda: reais(l.conjugeRendaCentavos),
      conjuge_ocupacao: l.conjugeOcupacao,
    }),
    operacao: semVazios({
      valor_buscado: reais(l.valorCreditoCentavos),
      valor_do_imovel: reais(l.valorImovelCentavos),
      saldo_devedor: reais(l.saldoDevedorCentavos),
      ltv_com_saldo_devedor: ltv,
      objetivo: livre(l.objetivoCredito, 300),
      tipo_de_imovel: l.tipoImovel,
      detalhes_do_imovel: livre(l.tipoImovelDetalhes, 300),
      situacao_do_imovel: l.situacaoImovel,
    }),
    qualificacao_da_heloisa: semVazios({
      objetivo: livre(l.qualifObjetivo, 500),
      titularidade: livre(l.qualifTitularidade, 300),
      imovel_regularizado: livre(l.qualifImovelRegularizado, 300),
      pendencia_juridica: livre(l.qualifPendenciaJuridica, 500),
      urgencia: livre(l.qualifUrgencia, 300),
    }),
    condominio: c
      ? semVazios({
          cnpj: c.cnpj,
          sindico: c.sindico,
          administradora: c.administradora,
          unidades: c.unidades,
          arrecadacao_mensal: reais(c.arrecadacaoMensalCentavos),
          inadimplencia:
            c.inadimplenciaBps == null ? null : `${(c.inadimplenciaBps / 100).toFixed(2).replace(".", ",")}%`,
          fundo_de_reserva: reais(c.fundoReservaCentavos),
          finalidade: livre(c.finalidadeDetalhes, 500),
          prazo_desejado_meses: c.prazoDesejadoMeses,
          assembleia: c.assembleiaStatus,
          data_da_assembleia: c.assembleiaData,
        })
      : null,
    origem: l.origem,
    parceiro: l.parceiroNome,
    observacoes_do_parceiro: livre(l.observacoesParceiro),
    criado_em: quando(l.createdAt),
    atribuido_em: quando(l.atribuidoEm),
    ultimo_contato: quando(l.ultimoContato),
    proximo_passo_da_cadencia: quando(l.cadenciaProximaEm),
    reunioes: encontros.map((r) =>
      semVazios({
        inicio: quando(r.inicio),
        situacao: r.status,
        link_da_reuniao: r.status === "agendada" ? r.meetLink : null,
      }),
    ),
    anotacoes: anotacoes.map((a) =>
      semVazios({
        em: quando(a.createdAt),
        autor: a.autor,
        titulo: livre(a.titulo, 200),
        texto: livre(a.conteudo),
      }),
    ),
    link: linkDoLead(l.id),
  });
}

/** Mensagens do número da Credios: cliente, Heloísa e equipe pela caixa de entrada. */
const DA_CONVERSA = and(
  inArray(interacoes.tipo, ["whatsapp_recebido", "whatsapp_enviado"]),
  or(isNull(interacoes.autorId), sql`coalesce(${interacoes.metadata} ->> 'canal', '') = 'whatsapp_ia'`),
)!;

export async function historicoDoLead(
  user: AppUser,
  f: { lead_id: string; parte: "atividade" | "conversa"; limite: number; antes_de?: string },
) {
  const [dono] = await db
    .select({ id: leadsTable.id, nome: leadsTable.nome })
    .from(leadsTable)
    .where(doConsultor(user, f.lead_id))
    .limit(1);
  if (!dono) throw naoEncontrado();

  const filtro =
    f.parte === "conversa"
      ? DA_CONVERSA
      : and(
          inArray(interacoes.tipo, [...TIPOS_VISIVEIS] as (typeof interacoes.$inferSelect)["tipo"][]),
          not(DA_CONVERSA),
          or(
            not(eq(interacoes.tipo, "evento_sistema")),
            inArray(sql`coalesce(${interacoes.metadata} ->> 'kind', '')`, [...EVENTOS_PERMITIDOS]),
          ),
        );

  const [rows, status, pessoas] = await Promise.all([
    db
      .select({
        tipo: interacoes.tipo,
        conteudo: interacoes.conteudo,
        metadata: interacoes.metadata,
        criadoEm: interacoes.criadoEm,
        autorNome: usersTable.nome,
      })
      .from(interacoes)
      .leftJoin(usersTable, eq(usersTable.id, interacoes.autorId))
      .where(
        and(
          eq(interacoes.leadId, dono.id),
          filtro,
          f.antes_de ? lt(interacoes.criadoEm, new Date(f.antes_de)) : undefined,
        ),
      )
      .orderBy(desc(interacoes.criadoEm))
      .limit(f.limite),
    rotulosDeStatus(),
    db.select({ id: usersTable.id, nome: usersTable.nome }).from(usersTable),
  ]);
  const rotulos: RotulosTimeline = {
    status,
    usuarios: Object.fromEntries(pessoas.map((p) => [p.id, p.nome])),
  };

  return {
    lead_id: dono.id,
    nome: dono.nome,
    parte: f.parte,
    ordem: "do mais recente para o mais antigo",
    itens: rows.filter(eventoPermitido).map((r) =>
      semVazios({
        em: quando(r.criadoEm),
        quem:
          f.parte === "conversa"
            ? r.tipo === "whatsapp_recebido"
              ? "Cliente"
              : (r.autorNome ?? "Heloísa")
            : r.autorNome,
        tipo: f.parte === "conversa" ? null : isEventoSistema(r.tipo) ? "Sistema" : tituloDoContato(r),
        texto: livre(textoDaInteracao(r, rotulos)),
      }),
    ),
    // Passar em `antes_de` para ver os mais antigos.
    ...(rows.length === f.limite ? { continua_em: rows.at(-1)!.criadoEm.toISOString() } : {}),
    link: linkDoLead(dono.id),
  };
}
