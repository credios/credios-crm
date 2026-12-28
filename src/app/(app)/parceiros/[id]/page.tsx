import { and, count, desc, eq, inArray, max, ne, or, sql } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";

import {
  leads as leadsTable,
  parceiroComissoes,
  parceiroInteracoes,
  parceiroUsuarios,
  parceiros,
  users as usersTable,
} from "../../../../../db/schema";
import { ParceiroFicha } from "@/components/parceiros/parceiro-ficha";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
  podeAtribuirParceiros,
  podeSerResponsavel,
  podeVerParceiro,
  podeVerValoresDeParceiro,
} from "@/lib/parceiros/acesso";
import { alertasDeParceiros, escopoDoUsuario } from "@/lib/parceiros/alertas";
import { saudeDoParceiro } from "@/lib/parceiros/saude";
import { coberturaDoContrato } from "@/lib/portal-parceiro/contrato/modelo";
import { contratosDoParceiro } from "@/lib/portal-parceiro/contrato/servico";
import { listaDeProdutos } from "@/lib/portal-parceiro/produtos-texto";
import { SITUACAO_CONVERSA_LABEL } from "@/lib/whatsapp/parceiros";

import { comissoesDaFicha, conversaComHeloisa } from "./dados";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const fmtDataHora = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

export default async function ParceiroDetalhePage({ params }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (user.perfil === "marketing") redirect("/sem-permissao");

  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [p] = await db.select().from(parceiros).where(eq(parceiros.id, id)).limit(1);
  if (!p) notFound();

  // Admin/gerente veem todos; quem tem o módulo, a própria carteira.
  if (!podeVerParceiro(user, p)) notFound();
  const admin = podeAtribuirParceiros(user);
  const portalLegadoAtivo = Boolean(process.env.PORTAL_WEBHOOK_URL);

  const [timeline, consultores, consultorAtual] = await Promise.all([
    db
      .select({
        id: parceiroInteracoes.id,
        tipo: parceiroInteracoes.tipo,
        conteudo: parceiroInteracoes.conteudo,
        criadoEm: parceiroInteracoes.criadoEm,
        autorNome: usersTable.nome,
      })
      .from(parceiroInteracoes)
      .leftJoin(usersTable, eq(usersTable.id, parceiroInteracoes.autorId))
      .where(eq(parceiroInteracoes.parceiroId, id))
      .orderBy(desc(parceiroInteracoes.criadoEm))
      .limit(50),
    // Quem pode receber a carteira: ativos com o módulo (admin e gerente sempre).
    admin
      ? db
          .select({
            id: usersTable.id,
            nome: usersTable.nome,
            perfil: usersTable.perfil,
            ativo: usersTable.ativo,
            moduloParceiros: usersTable.moduloParceiros,
          })
          .from(usersTable)
          .where(
            and(
              eq(usersTable.ativo, true),
              inArray(usersTable.perfil, ["admin", "gerente", "consultor"]),
            ),
          )
          .orderBy(usersTable.nome)
          .then((rows) => rows.filter(podeSerResponsavel).map((u) => ({ id: u.id, nome: u.nome })))
      : Promise.resolve([]),
    p.consultorId
      ? db
          .select({ nome: usersTable.nome })
          .from(usersTable)
          .where(eq(usersTable.id, p.consultorId))
          .limit(1)
          .then((r) => r[0]?.nome ?? null)
      : Promise.resolve(null),
  ]);

  // Indicações = leads ligados ao parceiro (FK), mais os que vieram do portal
  // antes de a FK existir.
  const ehDoParceiro = p.portalPartnerId
    ? or(
        eq(leadsTable.parceiroId, p.id),
        eq(leadsTable.parceiroPortalId, p.portalPartnerId),
      )
    : eq(leadsTable.parceiroId, p.id);

  // O responsável vê TODAS as indicações dos parceiros dele (etapa e quem
  // atende), mesmo as que estão com outro consultor — sem valor liberado.
  const verValores = podeVerValoresDeParceiro(user);
  const indicacoes = await db
    .select({
      leadId: leadsTable.id,
      nome: leadsTable.nome,
      produto: leadsTable.produto,
      status: leadsTable.status,
      valorCreditoCentavos: leadsTable.valorCreditoCentavos,
      valorLiberadoCentavos: leadsTable.valorLiberadoCentavos,
      consultorId: leadsTable.consultorId,
      consultorNome: usersTable.nome,
      createdAt: leadsTable.createdAt,
    })
    .from(leadsTable)
    .leftJoin(usersTable, eq(usersTable.id, leadsTable.consultorId))
    .where(ehDoParceiro)
    .orderBy(desc(leadsTable.createdAt))
    .limit(100)
    .then((rows) =>
      rows.map((r) => ({
        ...r,
        valorLiberadoCentavos: verValores ? r.valorLiberadoCentavos : null,
        // Abre o lead quem pode ler leads de todos, ou quem atende este.
        podeAbrir: admin || r.consultorId === user.id,
      })),
    );

  // Comissões: valores só para o admin; o responsável vê a situação.
  const superAdmin = isAdmin(user);
  const comissoes = await db
        .select({
          id: parceiroComissoes.id,
          leadId: parceiroComissoes.leadId,
          leadNome: leadsTable.nome,
          descricao: parceiroComissoes.descricao,
          baseCentavos: parceiroComissoes.baseCentavos,
          percentualBps: parceiroComissoes.percentualBps,
          valorCentavos: parceiroComissoes.valorCentavos,
          status: parceiroComissoes.status,
          pagoEm: parceiroComissoes.pagoEm,
          observacao: parceiroComissoes.observacao,
          vencimento: parceiroComissoes.vencimento,
          temComprovante: sql<boolean>`${parceiroComissoes.comprovante} is not null`,
          temNota: sql<boolean>`${parceiroComissoes.notaFiscal} is not null`,
        })
        .from(parceiroComissoes)
        .leftJoin(leadsTable, eq(leadsTable.id, parceiroComissoes.leadId))
        .where(
          and(
            eq(parceiroComissoes.parceiroId, p.id),
            ne(parceiroComissoes.status, "cancelada"),
          ),
        )
        .orderBy(desc(parceiroComissoes.createdAt))
        .then((rows) =>
          superAdmin
            ? rows
            : rows.map((c) => ({
                ...c,
                baseCentavos: null,
                percentualBps: null,
                valorCentavos: 0,
                // A comissão automática escreve o percentual na observação.
                observacao: null,
              })),
        );

  const [
    ultimoLoginPortal,
    contratos,
    ultimaIndicacao,
    alertas,
    emissores,
    comissoesFicha,
    conversa,
  ] = await Promise.all([
    db
      .select({ em: parceiroUsuarios.ultimoLoginEm })
      .from(parceiroUsuarios)
      .where(eq(parceiroUsuarios.parceiroId, p.id))
      .limit(1)
      .then((r) => r[0]?.em ?? null),
    contratosDoParceiro(p.id),
    db
      .select({ em: max(leadsTable.createdAt) })
      .from(leadsTable)
      .where(eq(leadsTable.parceiroId, p.id))
      .then((r) => r[0]?.em ?? null),
    alertasDeParceiros(escopoDoUsuario(user)).then((a) => a.filter((x) => x.parceiroId === p.id)),
    db
      .select({ id: usersTable.id, nome: usersTable.nome })
      .from(usersTable)
      .then((rows) => new Map(rows.map((u) => [u.id, u.nome]))),
    comissoesDaFicha(p, superAdmin),
    conversaComHeloisa(p.id, superAdmin),
  ]);

  const producao = indicacoes.length > 0 || p.portalPartnerId
    ? await db
        .select({
          total: count(),
          ativos: count(
            sql`CASE WHEN ${leadsTable.status} NOT IN ('fechado','perdido','desqualificado','sem_resposta') THEN 1 END`,
          ),
          fechados: count(sql`CASE WHEN ${leadsTable.status} = 'fechado' THEN 1 END`),
          valorPipeline: sql<string>`COALESCE(SUM(CASE WHEN ${leadsTable.status} NOT IN ('fechado','perdido','desqualificado','sem_resposta') THEN ${leadsTable.valorCreditoCentavos} END), 0)`,
          valorLiberado: sql<string>`COALESCE(SUM(CASE WHEN ${leadsTable.status} = 'fechado' THEN ${leadsTable.valorLiberadoCentavos} END), 0)`,
        })
        .from(leadsTable)
        .where(ehDoParceiro)
        // Somas em R$ só para o admin.
        .then(([r]) =>
          r ? { ...r, ...(superAdmin ? {} : { valorPipeline: null, valorLiberado: null }) } : null,
        )
    : null;

  return (
    <ParceiroFicha
      p={{
        id: p.id,
        nome: p.nome,
        empresa: p.empresa,
        email: p.email,
        whatsapp: p.whatsapp,
        segmento: p.segmento,
        cidade: p.cidade,
        estado: p.estado,
        status: p.status,
        origem: p.origem,
        consultorId: p.consultorId,
        cpfCnpj: p.cpfCnpj,
        atividadeIntermediacao: p.atividadeIntermediacao,
        representanteNome: p.representanteNome,
        representanteCpf: p.representanteCpf,
        notas: p.notas,
        motivoPerda: p.motivoPerda,
        produtosHabilitados: p.produtosHabilitados,
        produtosContratados: p.produtosContratados,
        pixChave: superAdmin ? p.pixChave : null,
        portalAcesso: p.portalAcesso,
        portalPartnerId: p.portalPartnerId,
        convidadoPortalEm: p.convidadoPortalEm?.toISOString() ?? null,
        ultimoContato: p.ultimoContato ? p.ultimoContato.toISOString() : null,
      }}
      historico={timeline.map((ev) => ({
        id: ev.id,
        tipo: ev.tipo,
        conteudo: ev.conteudo,
        quando: fmtDataHora.format(ev.criadoEm),
        autorNome: ev.autorNome,
      }))}
      indicacoes={indicacoes}
      producao={producao}
      comissoes={comissoes}
      comissaoEmVigor={comissoesFicha.emVigor}
      comissaoNaEmissao={comissoesFicha.emissao}
      conversa={
        conversa && {
          situacao: SITUACAO_CONVERSA_LABEL[conversa.situacao],
          ultimaRecebida: conversa.ultimaRecebidaEm
            ? fmtDataHora.format(conversa.ultimaRecebidaEm)
            : null,
          link: conversa.link,
        }
      }
      contratos={contratos.map((c) => ({
        id: c.id,
        versaoModelo: c.versaoModelo,
        status: c.status,
        codigoVerificacao: c.codigoVerificacao,
        assinadoEm: c.assinadoEm ? fmtDataHora.format(c.assinadoEm) : null,
        crediosAssinadoEm: c.crediosAssinadoEm ? fmtDataHora.format(c.crediosAssinadoEm) : null,
        cobre: (() => {
          try {
            const t = listaDeProdutos(coberturaDoContrato(c));
            return t.charAt(0).toUpperCase() + t.slice(1);
          } catch {
            return undefined;
          }
        })(),
        emitidoPor: c.emitidoPor ? (emissores.get(c.emitidoPor) ?? null) : null,
      }))}
      consultores={consultores}
      consultorAtual={consultorAtual}
      admin={admin}
      superAdmin={superAdmin}
      alertas={alertas.map((a) => a.rotulo)}
      saude={saudeDoParceiro({ status: p.status, ativoEm: p.ativoEm, ultimaIndicacao })}
      ultimaIndicacao={ultimaIndicacao ? ultimaIndicacao.toISOString() : null}
      temAcessoPortal={p.portalAcesso !== "sem_acesso"}
      portalLegadoAtivo={portalLegadoAtivo}
      ultimoLoginPortal={ultimoLoginPortal ? fmtDataHora.format(ultimoLoginPortal) : null}
    />
  );
}
