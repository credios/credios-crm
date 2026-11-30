import { and, count, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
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
import { isAdmin, isAdminOrGerente } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { contratosDoParceiro } from "@/lib/portal-parceiro/contrato/servico";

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
  const [p] = await db.select().from(parceiros).where(eq(parceiros.id, id)).limit(1);
  if (!p) notFound();

  const admin = isAdminOrGerente(user);
  if (!admin && p.consultorId !== user.id) notFound();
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
    admin
      ? db
          .select({ id: usersTable.id, nome: usersTable.nome })
          .from(usersTable)
          .where(
            and(
              eq(usersTable.ativo, true),
              inArray(usersTable.perfil, ["admin", "gerente", "consultor"]),
            ),
          )
          .orderBy(usersTable.nome)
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

  // Consultor só enxerga na lista os leads que são dele.
  const indicacoes = await db
    .select({
      leadId: leadsTable.id,
      nome: leadsTable.nome,
      produto: leadsTable.produto,
      status: leadsTable.status,
      valorCreditoCentavos: leadsTable.valorCreditoCentavos,
      valorLiberadoCentavos: leadsTable.valorLiberadoCentavos,
      createdAt: leadsTable.createdAt,
    })
    .from(leadsTable)
    .where(admin ? ehDoParceiro : and(ehDoParceiro, eq(leadsTable.consultorId, user.id)))
    .orderBy(desc(leadsTable.createdAt))
    .limit(100);

  // Comissões: custo confidencial — só admin carrega.
  const superAdmin = isAdmin(user);
  const comissoes = superAdmin
    ? await db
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
    : [];

  const ultimoLoginPortal = superAdmin
    ? await db
        .select({ em: parceiroUsuarios.ultimoLoginEm })
        .from(parceiroUsuarios)
        .where(eq(parceiroUsuarios.parceiroId, p.id))
        .limit(1)
        .then((r) => r[0]?.em ?? null)
    : null;

  const contratos = superAdmin ? await contratosDoParceiro(p.id) : [];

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
        .then((r) => r[0] ?? null)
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
        representanteNome: p.representanteNome,
        representanteCpf: p.representanteCpf,
        notas: p.notas,
        motivoPerda: p.motivoPerda,
        produtosHabilitados: p.produtosHabilitados,
        pixChave: p.pixChave,
        comissaoPadraoBps: p.comissaoPadraoBps,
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
      contratos={contratos.map((c) => ({
        id: c.id,
        versaoModelo: c.versaoModelo,
        status: c.status,
        codigoVerificacao: c.codigoVerificacao,
        assinadoEm: c.assinadoEm ? fmtDataHora.format(c.assinadoEm) : null,
        crediosAssinadoEm: c.crediosAssinadoEm ? fmtDataHora.format(c.crediosAssinadoEm) : null,
      }))}
      consultores={consultores}
      consultorAtual={consultorAtual}
      admin={admin}
      superAdmin={superAdmin}
      portalLegadoAtivo={portalLegadoAtivo}
      ultimoLoginPortal={ultimoLoginPortal ? fmtDataHora.format(ultimoLoginPortal) : null}
    />
  );
}
