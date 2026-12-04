import { and, eq, inArray, ne, sql } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";

import { parceiros as parceirosTable, users as usersTable } from "../../../../../db/schema";
import { LeadCondominioCreateForm } from "@/components/leads/lead-condominio-create-form";
import { LeadCreateForm } from "@/components/leads/lead-create-form";
import { NovoLeadProduto } from "@/components/leads/novo-lead-produto";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdminOrGerente } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import type { Produto } from "@/lib/produtos";
import { listActiveSources } from "@/lib/tracking/resolver";

type Props = {
  // nome/whatsapp: "Criar lead" da caixa de entrada do WhatsApp já preenche.
  searchParams: Promise<{ produto?: string; nome?: string; whatsapp?: string }>;
};

export default async function NovoLeadPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!["admin", "gerente", "consultor"].includes(user.perfil)) {
    redirect("/sem-permissao");
  }

  let consultores: { id: string; nome: string }[] = [];
  if (isAdminOrGerente(user)) {
    consultores = await db
      .select({ id: usersTable.id, nome: usersTable.nome })
      .from(usersTable)
      .where(
        and(
          eq(usersTable.ativo, true),
          inArray(usersTable.perfil, ["admin", "gerente", "consultor"]),
        ),
      )
      .orderBy(usersTable.nome);
  }

  // Sources ativos da tabela tracking_sources (substitui o enum ORIGENS).
  const sources = await listActiveSources();

  const { produto: produtoParam, nome: nomeParam, whatsapp: whatsappParam } = await searchParams;
  const inicial = {
    nome: typeof nomeParam === "string" ? nomeParam.trim().slice(0, 120) : "",
    whatsapp: typeof whatsappParam === "string" ? whatsappParam.replace(/[^0-9+]/g, "").slice(0, 20) : "",
  };
  const produto: Produto = produtoParam === "CONDOMINIO" ? "CONDOMINIO" : "CGI";

  // Parceiros selecionáveis como indicador (só nome — a gestão é em /parceiros).
  const parceiros = (
          await db
            .select({
              id: parceirosTable.id,
              nome: parceirosTable.nome,
              empresa: parceirosTable.empresa,
            })
            .from(parceirosTable)
            .where(
              and(
                ne(parceirosTable.status, "perdido"),
                sql`${parceirosTable.produtosHabilitados} @> ARRAY[${produto}]::text[]`,
              ),
            )
            .orderBy(parceirosTable.nome)
        ).map((p) => ({
          id: p.id,
          nome: p.empresa ? `${p.nome} (${p.empresa})` : p.nome,
        }));

  const usuario = { id: user.id, nome: user.nome, perfil: user.perfil };

  return (
    <>
      <PageWidth width="form" />
      <PageHeader
        breadcrumb={
          <Link
            href="/leads"
            className="text-sm font-normal text-fg-secondary hover:text-fg-primary"
          >
            Leads <span className="text-fg-faint-2">/</span>
          </Link>
        }
        title="Novo lead"
      />
      <NovoLeadProduto produto={produto} />
      {produto === "CONDOMINIO" ? (
        <LeadCondominioCreateForm
          currentUser={usuario}
          consultores={consultores}
          sources={sources}
          parceiros={parceiros}
        />
      ) : (
        <LeadCreateForm
          currentUser={usuario}
          consultores={consultores}
          sources={sources}
          parceiros={parceiros}
          inicial={inicial}
        />
      )}
    </>
  );
}
