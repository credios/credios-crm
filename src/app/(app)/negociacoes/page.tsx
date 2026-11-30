import { redirect } from "next/navigation";

import { FiltroProdutoMesa } from "@/components/minha-mesa/filtro-produto";
import { ConsultorFilter } from "@/components/negociacoes/consultor-filter";
import { NegociacoesBoard } from "@/components/negociacoes/negociacoes-board";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { LeadsSections } from "@/components/shared/secoes";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin, isAdminOrGerente } from "@/lib/auth/permissions";
import { listConsultoresAtivos } from "@/lib/leads/list-leads";
import { getNegociacoesAbertas } from "@/lib/negociacoes/queries";
import { PRODUTOS_ATIVOS, type Produto } from "@/lib/produtos";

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

  const veTodos = isAdminOrGerente(user);
  const raw = await searchParams;
  const consultorParam =
    typeof raw.consultor === "string" && raw.consultor ? raw.consultor : undefined;
  const produto =
    typeof raw.produto === "string" && (PRODUTOS_ATIVOS as readonly string[]).includes(raw.produto)
      ? (raw.produto as Produto)
      : null;

  // Escopo: só admin e gerente veem outros consultores — e abrem em "todos os
  // consultores". O consultor SEMPRE vê só as próprias (decidido aqui no
  // servidor, não dá pra burlar via querystring).
  //   - sem parâmetro      → todos os consultores (admin e gerente)
  //   - "meus"             → as do próprio usuário
  //   - <consultorId>      → as daquele consultor
  let scopeConsultorId: string | null = user.id;
  if (veTodos) {
    if (!consultorParam || consultorParam === "todos") scopeConsultorId = null;
    else if (consultorParam === "meus") scopeConsultorId = user.id;
    else scopeConsultorId = consultorParam;
  }

  const [items, consultores] = await Promise.all([
    getNegociacoesAbertas(scopeConsultorId, produto),
    veTodos ? listConsultoresAtivos().catch(() => []) : Promise.resolve([]),
  ]);

  // Valor mostrado no filtro (reflete a URL).
  const selecionado = veTodos ? (consultorParam ?? "todos") : "meus";
  // Mostra o dono em cada item só quando a visão mistura donos.
  const mostrarConsultor = scopeConsultorId === null;

  return (
    <>
      <PageWidth width="full" />
      <PageHeader
        title="Em negociação"
        count={items.length}
        tabs={<LeadsSections />}
        actions={
          <>
            <FiltroProdutoMesa
              atual={produto}
              consultorParam={veTodos ? (consultorParam ?? null) : null}
              base="/negociacoes"
            />
            {veTodos && <ConsultorFilter consultores={consultores} value={selecionado} />}
          </>
        }
      />

      <NegociacoesBoard
        items={items}
        mostrarConsultor={mostrarConsultor}
        podeFechar={isAdmin(user)}
      />
    </>
  );
}
