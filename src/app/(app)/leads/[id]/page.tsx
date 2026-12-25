import { aliasedTable, and, asc, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import {
  duplicidadesPendentes,
  interacoes,
  leadAnotacoes,
  leadBancos,
  leadDocumentos,
  leads as leadsTable,
  mensagensTemplate,
  parceiros as parceirosTable,
  reunioes,
  scoreSolicitacoes,
  users as usersTable,
} from "../../../../../db/schema";
import { LeadBancosCard } from "@/components/leads/lead-bancos-card";
import { LeadCadastroCard } from "@/components/leads/lead-cadastro-card";
import {
  type CondominioDetailData,
  LeadCondominioCard,
  LeadCondominioFinanceiroCard,
  LeadCondominioOperacaoCard,
  LeadSindicoCard,
} from "@/components/leads/lead-condominio-cards";
import { LeadAtividade } from "@/components/leads/lead-atividade";
import { LeadDetailHeader } from "@/components/leads/lead-detail-header";
import {
  type LeadDetailData,
  LeadConjugeCard,
  LeadContatoCard,
  LeadEnderecoImovelCard,
  LeadOperacaoCard,
  LeadOrigemCard,
  LeadParceriaCard,
  LeadPessoaisCard,
  LeadQualificacaoCard,
} from "@/components/leads/lead-detail-sections";
import { LeadDocumentosCard, type LeadDoc } from "@/components/leads/lead-documentos-card";
import {
  type AbaDef,
  FichaAbasProvider,
  LeadFichaCorpo,
} from "@/components/leads/lead-ficha-abas";
import {
  AbaSkeleton,
  CabecalhoSkeleton,
  CorpoSkeleton,
} from "@/components/leads/lead-ficha-skeleton";
import { PropostaBotao, type PropostaConfig } from "@/components/leads/lead-proposta-card";
import { LeadPreAnaliseCard } from "@/components/leads/lead-pre-analise-card";
import { LeadScoreCard } from "@/components/leads/lead-score-card";
import { SecaoErro } from "@/components/leads/lead-secao-erro";
import { LeadSituacao } from "@/components/leads/lead-situacao";
import { LeadWhatsappConversa } from "@/components/leads/lead-whatsapp-conversa";
import { DuplicidadeAviso, ProximoPasso } from "@/components/leads/proximo-passo";
import type { SimulacaoFundoDefaults } from "@/components/leads/simulacao-fundo-dialog";
import { ValoresSuspeitosBanner } from "@/components/leads/valores-suspeitos-banner";
import { Section } from "@/components/shared/section";
import { SkeletonTimeline } from "@/components/shared/skeletons";
import { getAppUser } from "@/lib/auth/get-app-user";
import { maskLeadForPerfil, maskMetadataInteracao } from "@/lib/auth/mascaramento";
import { checkPermission } from "@/lib/auth/permissions";
import type { Perfil } from "@/lib/auth/types";
import { cadenciaDoLead, listCadencias } from "@/lib/cadencia/config";
import { STATUS_LEAD_LABEL } from "@/lib/constants";
import { buscarCondominio } from "@/lib/condominio/persist";
import { db } from "@/lib/db";
import { situacaoDocumentos } from "@/lib/documentos/leitura";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { minutosUteisEntre } from "@/lib/horario-comercial";
import { calcularProximoPasso, formatarDiaMes } from "@/lib/leads/proximo-passo";
import { listConsultoresAtivos } from "@/lib/leads/list-leads";
import { conversasComHeloisa, primeiraMensagemDoConsultor } from "@/lib/leads/conversa-heloisa";
import { motivoMensagemIndisponivel } from "@/lib/leads/mensagem-pronta";
import { montarSituacao } from "@/lib/leads/situacao";
import { promessaAberta } from "@/lib/promessas/registrar";
import { cabeRetomarConversa } from "@/lib/promessas/regras";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import type { ValoresSuspeitos } from "@/lib/leads/valores-suspeitos";
import { ultimaPreAnalise } from "@/lib/pre-analise/gerar";
import { ehCgi } from "@/lib/produtos";
import { INICIO_OBRIGATORIO, nivelDaPendencia, quandoFalado } from "@/lib/reunioes/desfecho";
import type { CadastroPf } from "@/lib/score/cadastro-pf";
import { ultimaConsultaScore } from "@/lib/score/directd";
import { getSimulacaoConfig } from "@/lib/simulador/config";
import type { SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";
import { listAllStatuses } from "@/lib/status/queries";
import { renderTemplate, type TemplateLeadVars } from "@/lib/templates";
import { consultorFezContato } from "@/lib/whatsapp/handoff";

type Props = { params: Promise<{ id: string }> };

const TIMELINE_PAGE_SIZE = 30;

type LeadRow = typeof leadsTable.$inferSelect;

/** Tudo que os blocos da ficha precisam saber do usuário e do lead. */
type Contexto = {
  row: LeadRow;
  lead: LeadDetailData;
  condominio: CondominioDetailData | null;
  cgi: boolean;
  usuario: { id: string; nome: string; perfil: Perfil };
  isAdmin: boolean;
  isGerente: boolean;
  isMarketing: boolean;
  canEdit: boolean;
  canAssign: boolean;
  canCreateInteracao: boolean;
  canManageBank: boolean;
  canEditAnotacao: boolean;
  canDeleteAnotacao: boolean;
  /** Dono do lead (ou lead sem dono que o usuário pode conduzir): vê as ações. */
  ehDono: boolean;
};

export default async function LeadDetailPage({ params }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");

  const { id } = await params;

  // Fetch crítico: o próprio lead. Tudo o resto vai em Suspense, em streaming,
  // pra renderizar a ficha o mais rápido possível.
  const [row] = await db
    .select()
    .from(leadsTable)
    .where(eq(leadsTable.id, id))
    .limit(1);
  if (!row) notFound();

  if (
    !checkPermission(user, "lead.read", { type: "lead", consultorId: row.consultorId })
  ) {
    redirect("/sem-permissao");
  }

  const masked = maskLeadForPerfil(row, user.perfil);
  const isMarketing = user.perfil === "marketing";
  // Cônjuge, imóvel em garantia, qualificação da Heloísa, score, portal de
  // documentos e proposta em faixa só existem no CGI.
  const cgi = ehCgi(row);

  // Condomínio: os dados próprios vêm da tabela-irmã. Lead antigo sem linha
  // ainda (ex.: indicação do portal antes da 0049) abre com tudo vazio.
  let condominio: CondominioDetailData | null = null;
  if (row.produto === "CONDOMINIO") {
    const c = await buscarCondominio(row.id);
    condominio = {
      cnpj: c?.cnpj ?? null,
      cep: c?.cep ?? null,
      logradouro: c?.logradouro ?? null,
      numero: c?.numero ?? null,
      complemento: c?.complemento ?? null,
      bairro: c?.bairro ?? null,
      sindicoNome: c?.sindicoNome ?? null,
      sindicoCpf: c?.sindicoCpf ?? null,
      sindicoProfissional: c?.sindicoProfissional ?? null,
      sindicoMandatoFim: c?.sindicoMandatoFim ?? null,
      administradora: c?.administradora ?? null,
      numUnidades: c?.numUnidades ?? null,
      arrecadacaoMensalCentavos: c?.arrecadacaoMensalCentavos ?? null,
      inadimplenciaBps: c?.inadimplenciaBps ?? null,
      fundoReservaCentavos: c?.fundoReservaCentavos ?? null,
      finalidadeDetalhes: c?.finalidadeDetalhes ?? null,
      prazoDesejadoMeses: c?.prazoDesejadoMeses ?? null,
      obraOrcada: c?.obraOrcada ?? null,
      assembleiaStatus: c?.assembleiaStatus ?? null,
      assembleiaData: c?.assembleiaData ?? null,
    };
  }

  const lead: LeadDetailData = {
    id: row.id,
    nome: masked.nome,
    cpf: masked.cpf,
    estadoCivil: masked.estadoCivil,
    ocupacao: masked.ocupacao,
    rendaMensalCentavos: masked.rendaMensalCentavos,
    whatsapp: masked.whatsapp,
    email: masked.email,
    cidade: masked.cidade,
    estado: masked.estado,
    produto: masked.produto,
    objetivoCredito: masked.objetivoCredito,
    tipoImovel: masked.tipoImovel,
    tipoImovelDetalhes: masked.tipoImovelDetalhes,
    situacaoImovel: masked.situacaoImovel,
    tipoPessoa: masked.tipoPessoa,
    valorImovelCentavos: masked.valorImovelCentavos,
    saldoDevedorCentavos: masked.saldoDevedorCentavos,
    valorCreditoCentavos: masked.valorCreditoCentavos,
    // Endereço do imóvel — não é PII sensível, vem direto do row.
    imovelCep: row.imovelCep ?? null,
    imovelLogradouro: row.imovelLogradouro ?? null,
    imovelNumero: row.imovelNumero ?? null,
    imovelComplemento: row.imovelComplemento ?? null,
    imovelBairro: row.imovelBairro ?? null,
    // Cônjuge — CPF/email/WhatsApp são PII, vêm de `masked` (marketing vê ofuscado).
    conjugeNome: row.conjugeNome ?? null,
    conjugeCpf: masked.conjugeCpf ?? null,
    conjugeEmail: masked.conjugeEmail ?? null,
    conjugeNascimento: row.conjugeNascimento ?? null,
    conjugeWhatsapp: masked.conjugeWhatsapp ?? null,
    conjugeCompoeRenda: row.conjugeCompoeRenda ?? null,
    conjugeRendaCentavos: row.conjugeRendaCentavos ?? null,
    conjugeOcupacao: row.conjugeOcupacao ?? null,
    qualifObjetivo: row.qualifObjetivo ?? null,
    qualifTitularidade: row.qualifTitularidade ?? null,
    qualifImovelRegularizado: row.qualifImovelRegularizado ?? null,
    qualifPendenciaJuridica: row.qualifPendenciaJuridica ?? null,
    qualifUrgencia: row.qualifUrgencia ?? null,
    qualifWhatsappStatus: row.qualifWhatsappStatus ?? null,
    qualifWhatsappEm: row.qualifWhatsappEm ? row.qualifWhatsappEm.toISOString() : null,
    bancoAprovador: masked.bancoAprovador ?? null,
    valorLiberadoCentavos: masked.valorLiberadoCentavos ?? null,
    comissaoCentavos: masked.comissaoCentavos ?? null,
    dataFechamento: masked.dataFechamento,
    parceiroNome: row.parceiroNome ?? null,
    parceiroPortalId: row.parceiroPortalId ?? null,
    parceiroId: row.parceiroId ?? null,
    observacoesParceiro: row.observacoesParceiro ?? null,
    channel: masked.channel ?? null,
    source: masked.source ?? null,
    paid: masked.paid ?? null,
    origem: masked.origem,
    utmSource: masked.utmSource,
    utmMedium: masked.utmMedium,
    utmCampaign: masked.utmCampaign,
    utmTerm: masked.utmTerm,
    utmContent: masked.utmContent,
    gclid: masked.gclid,
    rede: masked.rede,
    dispositivo: masked.dispositivo,
    palavraChave: masked.palavraChave,
    grupoAnuncios: masked.grupoAnuncios,
    criativo: masked.criativo,
    tipoCorrespondencia: masked.tipoCorrespondencia,
    referrer: masked.referrer,
    paginaEntrada: masked.paginaEntrada,
    // Jornada multi-touch (sem PII — landing pages e referrers) direto do row.
    touches: (row.touches as LeadDetailData["touches"]) ?? null,
  };

  const canEdit = checkPermission(user, "lead.update", {
    type: "lead",
    consultorId: row.consultorId,
  });
  const canAssign = checkPermission(user, "lead.assign");
  const canCreateInteracao = checkPermission(user, "interacao.create", {
    type: "lead",
    consultorId: row.consultorId,
  });
  const canManageBank = checkPermission(user, "lead_bank.manage", {
    type: "lead",
    consultorId: row.consultorId,
  });
  const canEditAnotacao = checkPermission(user, "lead_anotacao.update", {
    type: "lead",
    consultorId: row.consultorId,
  });
  const canDeleteAnotacao = checkPermission(user, "lead_anotacao.delete");

  // A cobrança do próximo passo é de QUEM É DONO do lead — admin/gerente vendo
  // lead alheio não é cobrado pelo desfecho do consultor (feedback do owner).
  const ehDono =
    row.consultorId === user.id ||
    (!row.consultorId &&
      checkPermission(user, "lead.change_status", {
        type: "lead",
        consultorId: row.consultorId,
      }));

  const ctx: Contexto = {
    row,
    lead,
    condominio,
    cgi,
    usuario: { id: user.id, nome: user.nome, perfil: user.perfil },
    isAdmin: user.perfil === "admin",
    isGerente: user.perfil === "gerente",
    isMarketing,
    canEdit,
    canAssign,
    canCreateInteracao,
    canManageBank,
    canEditAnotacao,
    canDeleteAnotacao,
    ehDono,
  };

  return (
    <FichaAbasProvider abaInicial={isMarketing ? "credito" : "atividade"}>
      {/* Cabeçalho: faixa 1 (fixa) e destaques. Depende de configuração e de listas. */}
      <Suspense fallback={<CabecalhoSkeleton />}>
        <CabecalhoBlock ctx={ctx} />
      </Suspense>

      {/* Corpo: próximo passo, painel de dados e abas. */}
      <Suspense fallback={<CorpoSkeleton />}>
        <CorpoBlock ctx={ctx} />
      </Suspense>
    </FichaAbasProvider>
  );
}

// ============================================================================
// Funções de apoio
// ============================================================================

const fmtReuniao = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** "terça, 01/12, 14:00" */
function quandoReuniao(d: Date): string {
  return fmtReuniao.format(d).replace("-feira", "");
}

const fmtDataCurta = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
});

function fimDoDiaBrt(agora: Date): Date {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
  // Brasília não tem horário de verão desde 2019: UTC-3 o ano todo.
  return new Date(`${ymd}T23:59:59.999-03:00`);
}

/** Valores do lead e configuração vigente para o diálogo "Gerar proposta". */
function propostaDe(cfg: SimulacaoFaixaConfig, lead: LeadDetailData): PropostaConfig {
  return {
    defaults: {
      valorCreditoCentavos: lead.valorCreditoCentavos,
      valorImovelCentavos: lead.valorImovelCentavos,
    },
    tipoPessoa: lead.tipoPessoa,
    config: cfg,
  };
}

function rotuloDoStatus(chave: string, statuses: { key: string; label: string }[]): string {
  return statuses.find((s) => s.key === chave)?.label ?? STATUS_LEAD_LABEL[chave] ?? chave;
}

// ============================================================================
// Cabeçalho
// ============================================================================

async function CabecalhoBlock({ ctx }: { ctx: Contexto }) {
  const { row, lead, condominio, cgi, isMarketing, canEdit, canAssign, isAdmin } = ctx;

  const [statuses, consultores, consultorRow, templatesRows, parceirosLista, simConfig, mensagensParadas, conversas] =
    await Promise.all([
      listAllStatuses().catch(() => []),
      canAssign ? listConsultoresAtivos().catch(() => []) : Promise.resolve([]),
      row.consultorId
        ? db
            .select({ nome: usersTable.nome })
            .from(usersTable)
            .where(eq(usersTable.id, row.consultorId))
            .limit(1)
            .then((r) => r[0] ?? null)
            .catch(() => null)
        : Promise.resolve(null),
      // Mensagens prontas do status atual (playbook editado pelo admin).
      isMarketing
        ? Promise.resolve([])
        : db
            .select()
            .from(mensagensTemplate)
            .where(
              and(
                eq(mensagensTemplate.ativa, true),
                eq(mensagensTemplate.produto, row.produto),
                sql`${mensagensTemplate.statusAplicavel} @> ARRAY[${row.status}]::text[]`,
              ),
            )
            .orderBy(mensagensTemplate.ordem)
            .catch(() => []),
      // Parceiro que indicou: só admin e gerente definem.
      canAssign
        ? db
            .select({
              id: parceirosTable.id,
              nome: parceirosTable.nome,
              empresa: parceirosTable.empresa,
              responsavelId: parceirosTable.consultorId,
            })
            .from(parceirosTable)
            .where(
              sql`(${parceirosTable.status} NOT IN ('perdido', 'encerrado') AND ${parceirosTable.produtosHabilitados} @> ARRAY[${row.produto}]::text[]) OR ${parceirosTable.id} = ${row.parceiroId}`,
            )
            .orderBy(parceirosTable.nome)
            .catch(() => [])
        : Promise.resolve([]),
      cgi && !isMarketing ? getSimulacaoConfig().catch(() => null) : Promise.resolve(null),
      canEdit ? contatoBloqueado(row.whatsapp) : Promise.resolve(false),
      cgi && !isMarketing ? conversasComHeloisa([row.id]) : Promise.resolve(null),
    ]);

  const vars: TemplateLeadVars = {
    nome: lead.nome,
    cidade: lead.cidade,
    estado: lead.estado,
    valorCreditoCentavos: lead.valorCreditoCentavos,
    valorImovelCentavos: lead.valorImovelCentavos,
    consultor: consultorRow?.nome ?? ctx.usuario.nome,
    sindico: condominio?.sindicoNome ?? null,
    ...conversas?.get(row.id),
  };

  // Simulação do fundo: CGI e condomínio, quem opera o lead (não marketing).
  const simulacaoFundo: SimulacaoFundoDefaults | null =
    !isMarketing && (cgi || condominio)
      ? {
          valorCreditoCentavos: lead.valorCreditoCentavos,
          produto: condominio ? "CONDOMINIO" : "CGI",
          tomador: condominio || row.tipoPessoa === "Pessoa Jurídica" ? "PJ" : "PF",
        }
      : null;

  const proposta = cgi && !isMarketing && simConfig ? propostaDe(simConfig, lead) : null;

  return (
    <LeadDetailHeader
      lead={{
        id: row.id,
        nome: lead.nome,
        status: row.status,
        produto: row.produto,
        perfil: cgi ? row.perfilLead : null,
        whatsapp: lead.whatsapp,
        email: lead.email,
        temCpf: Boolean(row.cpf),
        valorCreditoCentavos: lead.valorCreditoCentavos,
        valorImovelCentavos: lead.valorImovelCentavos,
        rendaMensalCentavos: lead.rendaMensalCentavos,
        ultimoContato: row.ultimoContato ? row.ultimoContato.toISOString() : null,
        consultorId: row.consultorId,
        consultorNome: consultorRow?.nome ?? null,
        condominio: condominio
          ? {
              unidades: condominio.numUnidades,
              arrecadacaoMensalCentavos: condominio.arrecadacaoMensalCentavos,
              inadimplenciaBps: condominio.inadimplenciaBps,
            }
          : null,
      }}
      canEdit={canEdit}
      canAssign={canAssign}
      isAdmin={isAdmin}
      isMarketing={isMarketing}
      consultores={consultores.map((c) => ({ id: c.id, nome: c.nome }))}
      simulacaoFundo={simulacaoFundo}
      proposta={proposta}
      parceiros={
        canAssign
          ? {
              atual: row.parceiroId,
              lista: parceirosLista.map((p) => ({
                id: p.id,
                nome: p.empresa ? `${p.nome} (${p.empresa})` : p.nome,
                responsavelId: p.responsavelId,
                responsavelNome: p.responsavelId
                  ? (consultores.find((c) => c.id === p.responsavelId)?.nome ?? null)
                  : null,
              })),
              consultorAtualId: row.consultorId,
            }
          : null
      }
      portalDocs={cgi && !isMarketing && canEdit}
      mensagensParadas={mensagensParadas}
      consultarScore={cgi && isAdmin}
      whatsappMenu={{
        vars,
        templates: templatesRows.map((t) => ({
          id: t.id,
          nome: t.nome,
          ordem: t.ordem,
          conteudo: t.conteudo,
        })),
        statusRotulo: rotuloDoStatus(row.status, statuses),
      }}
    />
  );
}

// ============================================================================
// Corpo: próximo passo, painel de dados e abas
// ============================================================================

async function CorpoBlock({ ctx }: { ctx: Contexto }) {
  const { row, lead, condominio, cgi, isAdmin, isGerente, isMarketing } = ctx;
  const operacional = !isMarketing;
  const agora = new Date();

  const statuses = await listAllStatuses().catch(() => []);
  const statusRef = statuses.find((s) => s.key === row.status);
  const encerrado = statusRef?.eTerminal ?? false;
  const fechado = row.status === "fechado";
  const statusRotulo = rotuloDoStatus(row.status, statuses);
  const temDono = Boolean(row.consultorId);
  const emAndamento = operacional && !encerrado;

  const [
    cadencias,
    consultorRow,
    reuniaoSemDesfecho,
    reuniaoFutura,
    documentosNovos,
    contagens,
    fezContato,
    consulta,
    solicitacao,
    docsSit,
    preAnalise,
    bancosRows,
    docsRows,
    duplicidade,
    encerramento,
    simConfig,
    promessa,
    mensagensParadas,
  ] = await Promise.all([
    emAndamento ? listCadencias().catch(() => []) : Promise.resolve([]),
    row.consultorId
      ? db
          .select({ nome: usersTable.nome })
          .from(usersTable)
          .where(eq(usersTable.id, row.consultorId))
          .limit(1)
          .then((r) => r[0] ?? null)
          .catch(() => null)
      : Promise.resolve(null),
    // Reunião sem registro. Aqui vale desde o COMEÇO (dá para ir escrevendo
    // durante a conversa); as cobranças contam do fim. Nas antigas, some se o
    // status já mudou depois da reunião.
    emAndamento
      ? db
          .select({ id: reunioes.id, inicio: reunioes.inicio, fim: reunioes.fim, meetLink: reunioes.meetLink })
          .from(reunioes)
          .where(
            and(
              eq(reunioes.leadId, row.id),
              eq(reunioes.status, "agendada"),
              sql`${reunioes.inicio} <= now()`,
              or(
                gte(reunioes.inicio, INICIO_OBRIGATORIO),
                sql`not exists (
                  select 1 from ${interacoes} i
                  where i.lead_id = ${row.id}
                    and i.tipo = 'mudanca_status'
                    and i.criado_em > ${reunioes.inicio}
                )`,
              ),
            ),
          )
          .orderBy(desc(reunioes.inicio))
          .limit(1)
          .then((r) => r[0] ?? null)
          .catch(() => null)
      : Promise.resolve(null),
    emAndamento
      ? db
          .select({ inicio: reunioes.inicio, meetLink: reunioes.meetLink })
          .from(reunioes)
          .where(
            and(
              eq(reunioes.leadId, row.id),
              eq(reunioes.status, "agendada"),
              gte(reunioes.inicio, sql`now()`),
            ),
          )
          .orderBy(asc(reunioes.inicio))
          .limit(1)
          .then((r) => r[0] ?? null)
          .catch(() => null)
      : Promise.resolve(null),
    // Documentos do portal que o consultor ainda não viu (nenhuma interação
    // humana depois deles) — mesma definição da Mesa.
    cgi && emAndamento
      ? db
          .select({ n: sql<number>`count(*)::int` })
          .from(interacoes)
          .where(
            and(
              eq(interacoes.leadId, row.id),
              eq(interacoes.tipo, "documento_recebido"),
              sql`${interacoes.criadoEm} > coalesce((
                select max(i2.criado_em) from ${interacoes} i2
                where i2.lead_id = ${row.id} and i2.autor_id is not null
              ), '-infinity')`,
            ),
          )
          .then((r) => r[0]?.n ?? 0)
          .catch(() => 0)
      : Promise.resolve(0),
    // Contadores das abas: contatos registrados e conversa da Heloísa.
    operacional
      ? db
          .select({
            // Conversa = mensagens do número da Credios: Heloísa, cliente e as
            // respostas da equipe pela caixa de entrada do WhatsApp.
            conversaTotal: sql<number>`count(*) filter (where (${interacoes.autorId} is null or ${interacoes.metadata} ->> 'canal' = 'whatsapp_ia') and ${interacoes.tipo} in ('whatsapp_enviado','whatsapp_recebido'))::int`,
            conversaUltima: sql<Date | string | null>`max(${interacoes.criadoEm}) filter (where (${interacoes.autorId} is null or ${interacoes.metadata} ->> 'canal' = 'whatsapp_ia') and ${interacoes.tipo} in ('whatsapp_enviado','whatsapp_recebido'))`,
            contatos: sql<number>`count(*) filter (where ${interacoes.tipo} in ('ligacao','email','reuniao','contato','contato_banco','analise_credito_solicitada','vistoria_realizada','documento_recebido') or (${interacoes.tipo} in ('whatsapp_enviado','whatsapp_recebido') and ${interacoes.autorId} is not null))::int`,
          })
          .from(interacoes)
          .where(eq(interacoes.leadId, row.id))
          .then((r) => r[0] ?? null)
          .catch(() => null)
      : Promise.resolve(null),
    row.status === "novo" && temDono && operacional
      ? consultorFezContato(row.id).catch(() => false)
      : Promise.resolve(false),
    // Score de crédito (Direct Data/QUOD): todos os perfis, marketing incluído.
    cgi ? ultimaConsultaScore(row.id).catch(() => null) : Promise.resolve(null),
    cgi && operacional
      ? db
          .select({
            id: scoreSolicitacoes.id,
            criadoEm: scoreSolicitacoes.criadoEm,
            solicitanteNome: usersTable.nome,
          })
          .from(scoreSolicitacoes)
          .innerJoin(usersTable, eq(usersTable.id, scoreSolicitacoes.solicitadoPor))
          .where(
            and(eq(scoreSolicitacoes.leadId, row.id), eq(scoreSolicitacoes.status, "pendente")),
          )
          .limit(1)
          .then((r) => r[0] ?? null)
          .catch(() => null)
      : Promise.resolve(null),
    cgi && operacional ? situacaoDocumentos(row.id).catch(() => null) : Promise.resolve(null),
    cgi && operacional ? ultimaPreAnalise(row.id).catch(() => null) : Promise.resolve(null),
    cgi && operacional
      ? db
          .select()
          .from(leadBancos)
          .where(eq(leadBancos.leadId, row.id))
          .orderBy(leadBancos.banco)
          .catch(() => null)
      : Promise.resolve([]),
    cgi && operacional
      ? db
          .select({
            id: leadDocumentos.id,
            tipo: leadDocumentos.tipo,
            categoria: leadDocumentos.categoria,
            rotulo: leadDocumentos.rotulo,
            filenameOriginal: leadDocumentos.filenameOriginal,
            tamanhoBytes: leadDocumentos.tamanhoBytes,
            origem: leadDocumentos.origem,
            createdAt: leadDocumentos.createdAt,
          })
          .from(leadDocumentos)
          .where(eq(leadDocumentos.leadId, row.id))
          .orderBy(leadDocumentos.categoria, desc(leadDocumentos.createdAt))
          .catch(() => null)
      : Promise.resolve([]),
    // Possível duplicidade de CPF (decisão 41): só admin e gerente.
    isAdmin || isGerente
      ? db
          .select({
            novoId: duplicidadesPendentes.novoLeadId,
            existenteId: duplicidadesPendentes.leadExistenteId,
          })
          .from(duplicidadesPendentes)
          .where(
            and(
              isNull(duplicidadesPendentes.resolvidoEm),
              or(
                eq(duplicidadesPendentes.novoLeadId, row.id),
                eq(duplicidadesPendentes.leadExistenteId, row.id),
              ),
            ),
          )
          .limit(1)
          .then(async (r) => {
            const d = r[0];
            if (!d) return null;
            const outroId = d.novoId === row.id ? d.existenteId : d.novoId;
            const [outro] = await db
              .select({ id: leadsTable.id, nome: leadsTable.nome, status: leadsTable.status })
              .from(leadsTable)
              .where(eq(leadsTable.id, outroId))
              .limit(1);
            return outro ?? null;
          })
          .catch(() => null)
      : Promise.resolve(null),
    // Quem encerrou, quando e por quê.
    encerrado && operacional
      ? db
          .select({ autorNome: usersTable.nome, criadoEm: interacoes.criadoEm })
          .from(interacoes)
          .leftJoin(usersTable, eq(usersTable.id, interacoes.autorId))
          .where(and(eq(interacoes.leadId, row.id), eq(interacoes.tipo, "mudanca_status")))
          .orderBy(desc(interacoes.criadoEm))
          .limit(1)
          .then((r) => r[0] ?? null)
          .catch(() => null)
      : Promise.resolve(null),
    cgi && operacional ? getSimulacaoConfig().catch(() => null) : Promise.resolve(null),
    // Cliente que ouviu uma hora para o contato e ainda espera.
    operacional ? promessaAberta(row.id) : Promise.resolve(null),
    // Pediu para não receber mensagens automáticas.
    operacional ? contatoBloqueado(row.whatsapp) : Promise.resolve(false),
  ]);

  // Quem fez a última consulta de score (null = automática, ao agendar reunião).
  const scoreAutorNome = consulta?.consultadoPor
    ? await db
        .select({ nome: usersTable.nome })
        .from(usersTable)
        .where(eq(usersTable.id, consulta.consultadoPor))
        .limit(1)
        .then((r) => r[0]?.nome ?? null)
        .catch(() => null)
    : null;

  // ── Próximo passo ─────────────────────────────────────────────────────────
  const heloisaConduzindo =
    cgi && operacional && !encerrado && row.qualifWhatsappStatus !== "concluida";

  const cad = emAndamento ? cadenciaDoLead(cadencias, row) : undefined;
  const passoCad =
    cad && row.cadenciaPasso != null && row.cadenciaProximaEm
      ? cad.passos[row.cadenciaPasso]
      : undefined;

  const minutosDesde = row.atribuidoEm ? (agora.getTime() - row.atribuidoEm.getTime()) / 60_000 : null;
  const minutosUteis =
    row.status === "novo" && row.atribuidoEm && temDono && !fezContato
      ? minutosUteisEntre(row.atribuidoEm, agora)
      : null;

  // Já contou tudo à Heloísa e nenhum consultor falou com ele: a primeira
  // mensagem retoma a conversa, em qualquer passo que abra o WhatsApp.
  const primeiraMensagem =
    cgi && emAndamento && ctx.ehDono && lead.whatsapp
      ? await primeiraMensagemDoConsultor(
          { ...lead, id: row.id },
          consultorRow?.nome ?? ctx.usuario.nome,
        )
      : null;

  const retoma = Boolean(primeiraMensagem) && (!promessa || cabeRetomarConversa(promessa.motivo));

  const passo = operacional
    ? calcularProximoPasso({
        agora,
        fimDoDia: fimDoDiaBrt(agora),
        usuario: {
          perfil: isAdmin ? "admin" : isGerente ? "gerente" : "consultor",
          ehDono: ctx.ehDono,
          podeEditar: ctx.canEdit,
          podeAtribuir: ctx.canAssign,
          ehAdmin: isAdmin,
        },
        lead: {
          status: row.status,
          statusRotulo,
          encerrado,
          fechado,
          perfil: cgi ? row.perfilLead : null,
          produto: row.produto,
          temDono,
          consultorNome: consultorRow?.nome ?? null,
          atribuidoEm: row.atribuidoEm,
          temWhatsapp: Boolean(lead.whatsapp),
        },
        heloisa: { conduzindo: heloisaConduzindo, mensagens: contagens?.conversaTotal ?? 0 },
        consultorFezContato: fezContato,
        retomaConversa: retoma,
        minutosUteisDesdeAtribuicao: minutosUteis,
        minutosDesdeAtribuicao: minutosDesde,
        reuniaoSemDesfecho: reuniaoSemDesfecho
          ? {
              quando: quandoFalado(reuniaoSemDesfecho.inicio),
              emAndamento: reuniaoSemDesfecho.fim > new Date(),
              // As antigas são cobradas como antes: sem prazo e sem congelar.
              nivel:
                cgi && reuniaoSemDesfecho.inicio >= INICIO_OBRIGATORIO
                  ? nivelDaPendencia(reuniaoSemDesfecho.fim)
                  : null,
            }
          : null,
        reuniaoFutura: reuniaoFutura
          ? { quando: quandoReuniao(reuniaoFutura.inicio), temLink: Boolean(reuniaoFutura.meetLink) }
          : null,
        cadencia:
          cad && passoCad && row.cadenciaPasso != null && row.cadenciaProximaEm
            ? {
                passo: row.cadenciaPasso,
                total: cad.passos.length,
                titulo: passoCad.titulo,
                tipo: passoCad.tipo,
                venceEm: row.cadenciaProximaEm,
                temMensagem: passoCad.tipo === "ligacao" && Boolean(passoCad.templateId),
              }
            : null,
        documentosNovos,
        promessa: promessa && {
          para: promessa.prometidaPara,
          pedida: promessa.horaPedida,
          dita: promessa.ditaAoCliente,
          motivo: promessa.motivo,
          assunto: promessa.assunto,
        },
        encerramento: encerrado
          ? {
              motivo: row.motivoDesqualificacao,
              por: encerramento?.autorNome ?? null,
              quando: encerramento ? fmtDataCurta.format(encerramento.criadoEm) : null,
            }
          : null,
      })
    : null;

  // Prévia da mensagem do passo: o texto do playbook, sem gerar link por lead.
  let previa: string | null = null;
  if (passo && ctx.ehDono && lead.whatsapp) {
    const vars: TemplateLeadVars = {
      nome: lead.nome,
      cidade: lead.cidade,
      estado: lead.estado,
      valorCreditoCentavos: lead.valorCreditoCentavos,
      valorImovelCentavos: lead.valorImovelCentavos,
      consultor: consultorRow?.nome ?? ctx.usuario.nome,
      sindico: condominio?.sindicoNome ?? null,
    };
    if (retoma && ["primeiro_contato", "promessa", "cadencia"].includes(passo.tipo)) {
      if (passo.cadencia?.tipo !== "ligacao") previa = primeiraMensagem;
    } else if (passo.cadencia?.tipo === "mensagem" && passoCad?.templateId) {
      const [t] = await db
        .select({ conteudo: mensagensTemplate.conteudo })
        .from(mensagensTemplate)
        .where(eq(mensagensTemplate.id, passoCad.templateId))
        .limit(1)
        .catch(() => []);
      if (t) {
        previa = renderTemplate(t.conteudo, vars)
          .replace(/\{\{link_agenda\}\}/g, "[link da agenda]")
          .replace(/\{\{link_docs\}\}/g, "[link do portal de documentos]");
      }
    } else if (passo.tipo === "primeiro_contato") {
      const templates = await db
        .select({ conteudo: mensagensTemplate.conteudo })
        .from(mensagensTemplate)
        .where(
          and(
            eq(mensagensTemplate.ativa, true),
            eq(mensagensTemplate.produto, row.produto),
            sql`${mensagensTemplate.statusAplicavel} @> ARRAY['novo']::text[]`,
          ),
        )
        .orderBy(mensagensTemplate.ordem)
        .catch(() => []);
      const t = templates.find(
        (x) => !motivoMensagemIndisponivel(x.conteudo, vars, { podeGerarLinkDocs: false }),
      );
      if (t) previa = renderTemplate(t.conteudo, vars);
    }
  }

  // ── Situação ──────────────────────────────────────────────────────────────
  const bancosPorStatus: Record<string, number> = {};
  for (const b of bancosRows ?? []) {
    bancosPorStatus[b.status] = (bancosPorStatus[b.status] ?? 0) + 1;
  }
  const linhasSituacao = montarSituacao({
    cgi,
    isMarketing,
    isAdmin,
    encerrado,
    statusRotulo,
    motivoEncerramento: row.motivoDesqualificacao,
    atendimento: {
      heloisaConduzindo,
      consultorNome: consultorRow?.nome ?? null,
      desde: row.atribuidoEm ? formatarDiaMes(row.atribuidoEm) : null,
    },
    mensagensParadas,
    qualificacao: cgi ? row.qualifWhatsappStatus : null,
    reuniao: reuniaoFutura
      ? quandoReuniao(reuniaoFutura.inicio)
      : reuniaoSemDesfecho
        ? `${quandoReuniao(reuniaoSemDesfecho.inicio)} · sem registro`
        : null,
    score: consulta ? { valor: consulta.score, faixa: consulta.faixa } : null,
    temCpf: Boolean(row.cpf),
    documentos: docsSit
      ? {
          recebidos: docsSit.itens.filter((i) => i.ok).length,
          essenciais: docsSit.itens.length,
          algumRecebido: docsSit.algumRecebido,
        }
      : null,
    preAnalise: preAnalise?.semaforo ?? null,
    bancos: bancosPorStatus,
    fechamento:
      lead.bancoAprovador || lead.valorLiberadoCentavos != null || lead.comissaoCentavos != null
        ? {
            banco: lead.bancoAprovador,
            valorLiberado:
              lead.valorLiberadoCentavos != null
                ? formatBrlFromCents(lead.valorLiberadoCentavos)
                : null,
            comissao:
              lead.comissaoCentavos != null ? formatBrlFromCents(lead.comissaoCentavos) : null,
            data: lead.dataFechamento
              ? lead.dataFechamento.split("-").reverse().slice(0, 2).join("/")
              : null,
          }
        : null,
  });
  const semSituacao = linhasSituacao.length === 0;

  // ── Painel de dados (344 px) ──────────────────────────────────────────────
  const origem = (
    <LeadOrigemCard
      lead={lead}
      detalhado={isAdmin || isMarketing}
      primeira={isMarketing}
    />
  );
  const painel = (
    <>
      {isMarketing && origem}
      <LeadSituacao linhas={linhasSituacao} primeira={!isMarketing} />
      {condominio ? (
        <>
          <LeadCondominioCard lead={lead} condominio={condominio} canEdit={ctx.canEdit} primeira={!isMarketing && semSituacao} />
          <LeadSindicoCard lead={lead} condominio={condominio} canEdit={ctx.canEdit} />
          <LeadContatoCard lead={lead} canEdit={ctx.canEdit} />
          <LeadCondominioOperacaoCard lead={lead} condominio={condominio} canEdit={ctx.canEdit} />
          <LeadCondominioFinanceiroCard lead={lead} condominio={condominio} canEdit={ctx.canEdit} />
        </>
      ) : (
        <>
          <LeadContatoCard lead={lead} canEdit={ctx.canEdit} primeira={!isMarketing && semSituacao} />
          <LeadOperacaoCard lead={lead} canEdit={ctx.canEdit} />
          <LeadPessoaisCard lead={lead} canEdit={ctx.canEdit} />
          {cgi && <LeadConjugeCard lead={lead} canEdit={ctx.canEdit} />}
          {cgi && <LeadEnderecoImovelCard lead={lead} canEdit={ctx.canEdit} />}
        </>
      )}
      <LeadParceriaCard lead={lead} />
      {!isMarketing && origem}
    </>
  );

  // ── Abas (792 px) ─────────────────────────────────────────────────────────
  const abas: AbaDef[] = [];

  if (operacional) {
    abas.push({
      id: "atividade",
      rotulo: "Atividade",
      contador: contagens?.contatos ?? null,
      manter: true,
      conteudo: (
        <Suspense fallback={<SkeletonTimeline items={4} />}>
          <TimelineBlock
            ctx={ctx}
            conversa={
              contagens && contagens.conversaTotal > 0
                ? {
                    total: contagens.conversaTotal,
                    ultimaEm: contagens.conversaUltima
                      ? new Date(contagens.conversaUltima).toISOString()
                      : null,
                  }
                : null
            }
          />
        </Suspense>
      ),
    });
  }

  // Conversa: o resumo da qualificação da Heloísa e o chat (só CGI; não marketing).
  const temQualificacao = Boolean(
    lead.qualifWhatsappStatus ||
      lead.qualifObjetivo ||
      lead.qualifTitularidade ||
      lead.qualifImovelRegularizado ||
      lead.qualifPendenciaJuridica ||
      lead.qualifUrgencia,
  );
  const conversaTotal = contagens?.conversaTotal ?? 0;
  if (cgi && operacional && (conversaTotal > 0 || temQualificacao)) {
    abas.push({
      id: "conversa",
      rotulo: "Conversa",
      contador: conversaTotal,
      conteudo: (
        <div>
          <LeadQualificacaoCard lead={lead} />
          <Suspense fallback={<AbaSkeleton />}>
            <ConversaBlock leadId={row.id} />
          </Suspense>
        </div>
      ),
    });
  }

  // Crédito: score e cadastro PF (todos os perfis, marketing incluído), e para
  // quem opera: pré-análise, bancos e proposta. Condomínio é crédito próprio e
  // não tem bancos nem proposta em faixa (decisão 36): sem esta aba.
  if (cgi) {
    const proposta = operacional && simConfig ? propostaDe(simConfig, lead) : null;
    abas.push({
      id: "credito",
      rotulo: "Crédito",
      conteudo: (
        <div>
          <div className="grid gap-6 md:grid-cols-2">
            <LeadScoreCard
              leadId={row.id}
              temCpf={Boolean(row.cpf)}
              isAdmin={isAdmin}
              podeSolicitar={operacional}
              consulta={
                consulta
                  ? {
                      score: consulta.score,
                      faixa: consulta.faixa,
                      criadoEm: consulta.criadoEm.toISOString(),
                      autorNome: scoreAutorNome,
                    }
                  : null
              }
              solicitacao={
                solicitacao
                  ? {
                      id: solicitacao.id,
                      solicitanteNome: solicitacao.solicitanteNome,
                      criadoEm: solicitacao.criadoEm.toISOString(),
                    }
                  : null
              }
            />
            {row.cadastroPf != null && row.cadastroPfEm && (
              <LeadCadastroCard
                cadastro={row.cadastroPf as CadastroPf}
                consultadoLabel={labelIdadeConsulta(row.cadastroPfEm)}
                declarado={{ nome: row.nome, rendaMensalCentavos: row.rendaMensalCentavos }}
              />
            )}
          </div>
          {operacional && (
            <LeadPreAnaliseCard
              leadId={row.id}
              preAnalise={
                preAnalise
                  ? {
                      semaforo: preAnalise.semaforo,
                      resultado: preAnalise.resultado,
                      dados: preAnalise.dados,
                      arquivos: preAnalise.arquivos.length,
                      origem: preAnalise.origem,
                      geradaEm: preAnalise.geradaEm,
                    }
                  : null
              }
              docsFaltando={docsSit ? docsSit.faltando.map((i) => i.rotulo) : []}
              temDocumentos={Boolean(docsSit?.algumRecebido)}
            />
          )}
          {operacional &&
            (bancosRows === null ? (
              <SecaoErro o_que="os bancos" />
            ) : (
              <LeadBancosCard leadId={row.id} rows={bancosRows} canEdit={ctx.canManageBank} />
            ))}
          {proposta && (
            <Section
              title="Proposta ao cliente"
              className="mt-4 pt-4"
              action={<PropostaBotao leadId={row.id} {...proposta} />}
            >
              <p className="text-sm text-fg-secondary">
                PDF com a faixa de taxas e as parcelas por prazo, pronto para enviar. Os valores do
                lead já vêm preenchidos.
              </p>
            </Section>
          )}
        </div>
      ),
    });
  }

  // Documentos: o que o cliente já mandou e o que falta, e o link do portal.
  if (cgi && operacional) {
    abas.push({
      id: "documentos",
      rotulo: "Documentos",
      contador:
        docsSit && docsSit.algumRecebido
          ? `${docsSit.itens.filter((i) => i.ok).length}/${docsSit.itens.length}`
          : null,
      conteudo:
        docsRows === null ? (
          <SecaoErro o_que="os documentos" />
        ) : (
          <LeadDocumentosCard
            leadId={row.id}
            docs={docsRows.map((r): LeadDoc => ({ ...r, createdAt: r.createdAt.toISOString() }))}
            essenciais={(docsSit?.itens ?? []).map((i) => ({
              rotulo: i.rotulo,
              ok: i.ok,
              pendencia: i.pendencia,
            }))}
            canGerarLink={ctx.canEdit}
            leadTemEmail={Boolean(row.email)}
          />
        ),
    });
  }

  return (
    <div className="space-y-4">
      {passo && (
        <ProximoPasso
          leadId={row.id}
          passo={passo}
          whatsapp={lead.whatsapp}
          mensagem={previa}
          reuniao={
            reuniaoSemDesfecho
              ? {
                  reuniaoId: reuniaoSemDesfecho.id,
                  leadId: row.id,
                  leadNome: row.nome,
                  leadWhatsapp: lead.whatsapp,
                  quando: quandoFalado(reuniaoSemDesfecho.inicio),
                }
              : null
          }
          meetLink={reuniaoSemDesfecho?.meetLink ?? reuniaoFutura?.meetLink ?? null}
          documentosNovos={documentosNovos}
        />
      )}

      {(isAdmin || isGerente) &&
        row.valoresSuspeitos != null &&
        row.valoresRevisadoEm == null && (
          <ValoresSuspeitosBanner
            leadId={row.id}
            valoresSuspeitos={row.valoresSuspeitos as ValoresSuspeitos}
          />
        )}

      {duplicidade && (
        <DuplicidadeAviso
          outroId={duplicidade.id}
          outroNome={duplicidade.nome}
          outroStatus={duplicidade.status}
        />
      )}

      {isMarketing && (
        <p className="text-xs text-fg-tertiary">
          O histórico de atendimento não aparece para o marketing.
        </p>
      )}

      <LeadFichaCorpo painel={painel} abas={abas} />
    </div>
  );
}

// ============================================================================
// Blocos das abas
// ============================================================================

async function ConversaBlock({ leadId }: { leadId: string }) {
  // Ambas as pontas da conversa (recebido + enviado), em ordem cronológica.
  // Só mensagens do número da Credios: Heloísa e cliente (sem autor) e as
  // respostas da equipe pela caixa de entrada do WhatsApp (autor + canal
  // whatsapp_ia). Registro manual do consultor (WhatsApp pessoal) fica na Atividade.
  const rows = await db
    .select({
      id: interacoes.id,
      tipo: interacoes.tipo,
      conteudo: interacoes.conteudo,
      criadoEm: interacoes.criadoEm,
      metadata: interacoes.metadata,
      autorNome: usersTable.nome,
    })
    .from(interacoes)
    .leftJoin(usersTable, eq(usersTable.id, interacoes.autorId))
    .where(
      and(
        eq(interacoes.leadId, leadId),
        inArray(interacoes.tipo, ["whatsapp_recebido", "whatsapp_enviado"]),
        or(isNull(interacoes.autorId), sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`),
      ),
    )
    .orderBy(interacoes.criadoEm)
    .limit(200)
    .catch(() => null);

  if (rows === null) return <SecaoErro o_que="a conversa" />;
  if (rows.length === 0) return null;

  return (
    <LeadWhatsappConversa
      mensagens={rows.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        conteudo: r.conteudo,
        criadoEm: r.criadoEm.toISOString(),
        entrega: (r.metadata as { entrega?: string } | null)?.entrega ?? null,
        autorNome: r.autorNome ?? null,
      }))}
    />
  );
}

async function TimelineBlock({
  ctx,
  conversa,
}: {
  ctx: Contexto;
  conversa: { total: number; ultimaEm: string | null } | null;
}) {
  const leadId = ctx.row.id;
  // Carrega os contatos (primeira página) e todas as anotações em paralelo.
  // Anotações não paginam (típico ter dezenas, não milhares; limite de 200 por
  // defesa). Junta com users pra trazer o nome do autor.
  const usersTableAlias = aliasedTable(usersTable, "u_anot");
  const [interacoesRows, anotacoesRows, statusRows, usuariosRows] = await Promise.all([
    db
      .select({
        id: interacoes.id,
        tipo: interacoes.tipo,
        conteudo: interacoes.conteudo,
        metadata: interacoes.metadata,
        criadoEm: interacoes.criadoEm,
        autorId: interacoes.autorId,
        autorNome: usersTable.nome,
      })
      .from(interacoes)
      .leftJoin(usersTable, eq(usersTable.id, interacoes.autorId))
      .where(eq(interacoes.leadId, leadId))
      .orderBy(desc(interacoes.criadoEm))
      .limit(TIMELINE_PAGE_SIZE)
      .catch(() => null),
    db
      .select({
        id: leadAnotacoes.id,
        titulo: leadAnotacoes.titulo,
        conteudo: leadAnotacoes.conteudo,
        autorId: leadAnotacoes.autorId,
        autorNome: usersTableAlias.nome,
        editadoEm: leadAnotacoes.editadoEm,
        editadoPor: leadAnotacoes.editadoPor,
        createdAt: leadAnotacoes.createdAt,
        updatedAt: leadAnotacoes.updatedAt,
      })
      .from(leadAnotacoes)
      .leftJoin(usersTableAlias, eq(usersTableAlias.id, leadAnotacoes.autorId))
      .where(eq(leadAnotacoes.leadId, leadId))
      .orderBy(desc(leadAnotacoes.createdAt))
      .limit(200)
      .catch(() => null),
    // Nomes para o texto dos eventos do sistema (status e usuários).
    listAllStatuses().catch(() => []),
    db
      .select({ id: usersTable.id, nome: usersTable.nome })
      .from(usersTable)
      .catch(() => []),
  ]);
  const rotulos = {
    status: Object.fromEntries(statusRows.map((s) => [s.key, s.label])),
    usuarios: Object.fromEntries(
      usuariosRows.filter((u) => u.nome).map((u) => [u.id, u.nome as string]),
    ),
  };

  if (interacoesRows === null) return <SecaoErro o_que="a atividade" />;

  const initialInteracoes = interacoesRows.map((i) => ({
    id: i.id,
    tipo: i.tipo,
    conteudo: i.conteudo,
    metadata: maskMetadataInteracao(i.metadata, ctx.usuario.perfil),
    criadoEm: i.criadoEm.toISOString(),
    autorId: i.autorId,
    autorNome: i.autorNome,
  }));

  const initialAnotacoes = (anotacoesRows ?? []).map((a) => ({
    id: a.id,
    titulo: a.titulo,
    conteudo: a.conteudo,
    autorId: a.autorId,
    autorNome: a.autorNome,
    editadoEm: a.editadoEm?.toISOString() ?? null,
    editadoPor: a.editadoPor,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  }));

  return (
    <LeadAtividade
      leadId={leadId}
      initialInteracoes={initialInteracoes}
      canCreate={ctx.canCreateInteracao}
      mayHaveMore={initialInteracoes.length === TIMELINE_PAGE_SIZE}
      pageSize={TIMELINE_PAGE_SIZE}
      rotulos={rotulos}
      initialAnotacoes={initialAnotacoes}
      canEditAnotacao={ctx.canEditAnotacao}
      canDeleteAnotacao={ctx.canDeleteAnotacao}
      conversa={conversa}
      usuarioNome={ctx.usuario.nome}
      usuarioId={ctx.usuario.id}
    />
  );
}

function labelIdadeConsulta(em: Date): string {
  const dias = Math.floor((Date.now() - em.getTime()) / 86_400_000);
  return dias < 1 ? "hoje" : `há ${dias}d`;
}
