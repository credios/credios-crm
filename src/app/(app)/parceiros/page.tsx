import { and, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { parceiros, users as usersTable } from "../../../../db/schema";
import { ConvidarEmLote } from "@/components/parceiros/convidar-em-lote";
import { ParceirosBarra } from "@/components/parceiros/parceiros-barra";
import { ParceirosTabela, type ParceiroLinha } from "@/components/parceiros/parceiros-tabela";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { Button } from "@/components/ui/button";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin, isAdminOrGerente } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { PARCEIRO_STATUS } from "@/lib/parceiros/constants";
import {
  lerFiltroParceiros,
  lerSegmentoParceiro,
  padraoDeBusca,
  RESPONSAVEL_SEM_DONO,
  STATUS_EM_ANDAMENTO,
  termoDeBuscaParceiro,
} from "@/lib/parceiros/filtros";
import { getParceirosAtencao } from "@/lib/parceiros/mesa";
import { parceirosParaConvidar } from "@/lib/portal-parceiro/lote";

export const dynamic = "force-dynamic";

// Lista de parceiros: UMA tabela, sem kanban. A triagem é o filtro "Triagem"
// (com "Chamar" e "Fazer triagem" na linha). Consultor vê só os seus.

type Props = {
  searchParams: Promise<{
    filtro?: string;
    status?: string;
    q?: string;
    segmento?: string;
    responsavel?: string;
  }>;
};

export default async function ParceirosPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (user.perfil === "marketing") redirect("/sem-permissao");

  const sp = await searchParams;
  const admin = isAdminOrGerente(user);
  // A triagem é do admin e do gerente; para o consultor o link cai em "todos".
  const filtroLido = lerFiltroParceiros(sp.filtro);
  const filtro = !admin && filtroLido === "triagem" ? "todos" : filtroLido;
  const termo = termoDeBuscaParceiro(sp.q);
  const segmento = lerSegmentoParceiro(sp.segmento);
  const responsavel = admin && sp.responsavel ? sp.responsavel : null;

  const escopo = admin ? undefined : eq(parceiros.consultorId, user.id);

  // Recorte comum aos contadores e à lista: escopo, busca, segmento e
  // responsável. Os contadores do alternador mostram quanto cada filtro
  // devolveria dentro deste recorte.
  const recorte: (SQL | undefined)[] = [escopo];
  if (termo) {
    const padrao = padraoDeBusca(termo);
    recorte.push(or(ilike(parceiros.nome, padrao), ilike(parceiros.empresa, padrao)));
  }
  if (segmento) recorte.push(eq(parceiros.segmento, segmento));
  if (responsavel === RESPONSAVEL_SEM_DONO) recorte.push(isNull(parceiros.consultorId));
  else if (responsavel) recorte.push(eq(parceiros.consultorId, responsavel));
  const base = and(...recorte);

  const emAndamento = STATUS_EM_ANDAMENTO.map((s) => `'${s}'`).join(",");
  const [contagem] = await db
    .select({
      todos: count(),
      triagem: count(
        sql`CASE WHEN ${parceiros.status} = 'novo' AND ${parceiros.consultorId} IS NULL THEN 1 END`,
      ),
      andamento: count(sql`CASE WHEN ${parceiros.status} IN (${sql.raw(emAndamento)}) THEN 1 END`),
      ativos: count(sql`CASE WHEN ${parceiros.status} = 'ativo' THEN 1 END`),
      perdidos: count(sql`CASE WHEN ${parceiros.status} = 'perdido' THEN 1 END`),
    })
    .from(parceiros)
    .where(base);

  // Link antigo (?status=novo) continua valendo quando não há filtro novo.
  const statusLegado =
    sp.status && (PARCEIRO_STATUS as readonly string[]).includes(sp.status) ? sp.status : null;
  const porFiltro: SQL | undefined =
    filtro === "triagem"
      ? and(eq(parceiros.status, "novo"), isNull(parceiros.consultorId))
      : filtro === "andamento"
        ? inArray(parceiros.status, [...STATUS_EM_ANDAMENTO])
        : filtro === "ativos"
          ? eq(parceiros.status, "ativo")
          : filtro === "perdidos"
            ? eq(parceiros.status, "perdido")
            : statusLegado
              ? eq(parceiros.status, statusLegado)
              : undefined;

  const [lista, atencao, consultores] = await Promise.all([
    db
      .select({
        id: parceiros.id,
        nome: parceiros.nome,
        empresa: parceiros.empresa,
        segmento: parceiros.segmento,
        cidade: parceiros.cidade,
        estado: parceiros.estado,
        status: parceiros.status,
        whatsapp: parceiros.whatsapp,
        ultimoContato: parceiros.ultimoContato,
        createdAt: parceiros.createdAt,
        consultorNome: usersTable.nome,
        semDono: isNull(parceiros.consultorId),
      })
      .from(parceiros)
      .leftJoin(usersTable, eq(usersTable.id, parceiros.consultorId))
      .where(and(base, porFiltro))
      .orderBy(desc(parceiros.createdAt))
      .limit(300),
    // Parceiros do consultor que precisam de atenção (sem contato, esfriando):
    // viram um aviso na coluna "Últ. contato" em vez de um bloco à parte.
    getParceirosAtencao(user.id),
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
  ]);

  const motivoAtencao = new Map(atencao.map((a) => [a.id, a.motivo]));
  const linhas: ParceiroLinha[] = lista.map((p) => ({
    id: p.id,
    nome: p.nome,
    empresa: p.empresa,
    segmento: p.segmento,
    cidade: p.cidade,
    estado: p.estado,
    status: p.status,
    whatsapp: p.whatsapp,
    semDono: Boolean(p.semDono),
    consultorNome: p.consultorNome,
    ultimoContato: p.ultimoContato ? p.ultimoContato.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    atencao: motivoAtencao.get(p.id) ?? null,
  }));

  const paraConvidar = isAdmin(user) ? (await parceirosParaConvidar()).length : 0;
  const filtrando = Boolean(termo || segmento || responsavel);

  return (
    <>
      <PageWidth width="full" />
      <PageHeader
        title="Parceiros"
        count={contagem?.todos ?? 0}
        actions={
          isAdmin(user) ? (
            <>
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href="/parceiros/comissoes">Comissões</Link>}
              />
              <Button
                nativeButton={false}
                render={
                  <Link href="/parceiros/novo">
                    <Plus className="size-4" /> Novo parceiro
                  </Link>
                }
              />
            </>
          ) : undefined
        }
      />

      {paraConvidar > 0 && <ConvidarEmLote quantidade={paraConvidar} />}

      <ParceirosBarra
        filtro={filtro}
        contagem={{
          todos: contagem?.todos ?? 0,
          triagem: contagem?.triagem ?? 0,
          andamento: contagem?.andamento ?? 0,
          ativos: contagem?.ativos ?? 0,
          perdidos: contagem?.perdidos ?? 0,
        }}
        q={termo ?? ""}
        segmento={segmento}
        responsavel={responsavel}
        responsaveis={consultores}
      />

      <ParceirosTabela
        parceiros={linhas}
        admin={admin}
        mensagemVazia={
          filtrando || filtro !== "todos"
            ? "Nenhum parceiro com estes filtros. Mude a busca ou o filtro."
            : "Candidatos do site aparecem aqui automaticamente."
        }
      />
    </>
  );
}
