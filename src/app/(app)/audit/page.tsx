import { and, desc, eq, gte, ilike, lte, sql } from "drizzle-orm";
import { redirect } from "next/navigation";

import { auditLog, users as usersTable } from "../../../../db/schema";
import { AuditPageClient } from "@/components/audit/audit-page-client";
import { PageHeader } from "@/components/shared/page-header";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { listConsultoresAtivos } from "@/lib/leads/list-leads";
import { auditQuerySchema } from "@/lib/validators/audit";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AuditPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  const raw = await searchParams;
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") flat[k] = v;
    else if (Array.isArray(v) && v.length > 0) flat[k] = v[0]!;
  }
  const q = auditQuerySchema.parse(flat);

  const conds = [];
  if (q.usuarioId) conds.push(eq(auditLog.usuarioId, q.usuarioId));
  if (q.acao) conds.push(ilike(auditLog.acao, `%${q.acao}%`));
  if (q.recursoTipo) conds.push(eq(auditLog.recursoTipo, q.recursoTipo));
  if (q.dataDe)
    conds.push(gte(auditLog.criadoEm, new Date(`${q.dataDe}T00:00:00Z`)));
  if (q.dataAte)
    conds.push(lte(auditLog.criadoEm, new Date(`${q.dataAte}T23:59:59Z`)));
  const where = conds.length > 0 ? and(...conds) : undefined;

  const offset = (q.page - 1) * q.pageSize;

  const [rows, totals, consultores] = await Promise.all([
    db
      .select({
        id: auditLog.id,
        acao: auditLog.acao,
        recursoTipo: auditLog.recursoTipo,
        recursoId: auditLog.recursoId,
        metadata: auditLog.metadata,
        ip: auditLog.ip,
        userAgent: auditLog.userAgent,
        criadoEm: auditLog.criadoEm,
        usuarioId: auditLog.usuarioId,
        usuarioNome: usersTable.nome,
        usuarioEmail: usersTable.email,
      })
      .from(auditLog)
      .leftJoin(usersTable, eq(usersTable.id, auditLog.usuarioId))
      .where(where)
      .orderBy(desc(auditLog.criadoEm))
      .limit(q.pageSize)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(auditLog)
      .where(where),
    listConsultoresAtivos(),
  ]);

  const total = totals[0]?.total ?? 0;
  const initial = {
    data: rows.map((r) => ({
      ...r,
      criadoEm: r.criadoEm.toISOString(),
    })),
    pagination: {
      page: q.page,
      pageSize: q.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
    },
  };

  return (
    <>
      <PageHeader
        title="Auditoria"
        count={total}
        description="Registro de quem fez o quê no CRM e quando. Só administradores veem esta página."
      />
      <AuditPageClient consultores={consultores} initial={initial} />
    </>
  );
}
