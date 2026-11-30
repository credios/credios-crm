import { redirect } from "next/navigation";

import { FiltroProdutoMesa } from "@/components/minha-mesa/filtro-produto";
import { ConsultorFilter } from "@/components/negociacoes/consultor-filter";
import { NegociacoesBoard } from "@/components/negociacoes/negociacoes-board";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { listConsultoresAtivos } from "@/lib/leads/list-leads";
import { getNegociacoesAbertas } from "@/lib/negociacoes/queries";
import { PRODUTOS_ATIVOS, type Produto } from "@/lib/produtos";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { LeadsSections } from "@/components/shared/secoes";

export const revalidate = 30;
export const maxDuration = 30;

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NegociacoesPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  // Marketing não atende leads — manda pra /leads (igual à Minha mesa).
  if (user.perfil === "marketing") redirect("/leads");

  const admin = isAdmin(user);
  const raw = await searchParams;
  const consultorParam =
    typeof raw.consultor === "string" ? raw.consultor : undefined;
  const produto =
    typeof raw.produto === "string" && (PRODUTOS_ATIVOS as readonly string[]).includes(raw.produto)
      ? (raw.produto as Produto)
      : null;

  // Escopo: só admin pode ver outros consultores. Demais perfis SEMPRE veem
  // apenas as próprias negociações (enforced aqui no servidor, não dá pra
  // burlar via querystring).
  //   - "meus" (default) → as do próprio usuário
  //   - "todos"          → null (todos os consultores)
  //   - <consultorId>    → as daquele consultor
  let scopeConsultorId: string | null = user.id;
  if (admin && consultorParam && consultorParam !== "meus") {
    scopeConsultorId = consultorParam === "todos" ? null : consultorParam;
  }

  const [items, consultores] = await Promise.all([
    getNegociacoesAbertas(scopeConsultorId, produto),
    admin ? listConsultoresAtivos().catch(() => []) : Promise.resolve([]),
  ]);

  // Valor selecionado no seletor (pra refletir a URL).
  const selecionado =
    admin && consultorParam && consultorParam !== "meus" ? consultorParam : "meus";
  // Mostra o consultor dono em cada card só quando a visão mistura donos (todos).
  const mostrarConsultor = scopeConsultorId === null;

  return (
    <>
      <PageWidth width="full" />
    <div className="space-y-6">
      <PageHeader
        title="Em negociação"
        tabs={<LeadsSections />}
        actions={
          <>
            <FiltroProdutoMesa
              atual={produto}
              consultorParam={admin && consultorParam ? consultorParam : null}
              base="/negociacoes"
            />
            {admin && (
              <ConsultorFilter consultores={consultores} value={selecionado} />
            )}
          </>
        }
      />

      <NegociacoesBoard items={items} mostrarConsultor={mostrarConsultor} />
    </div>
    </>
  );
}
