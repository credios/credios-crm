import { and, eq, inArray } from "drizzle-orm";
import { Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { users as usersTable } from "../../../../db/schema";
import { ConvidarEmLote } from "@/components/parceiros/convidar-em-lote";
import { ParceirosAtencao } from "@/components/parceiros/parceiros-atencao";
import { ParceirosBarra } from "@/components/parceiros/parceiros-barra";
import { ParceirosQuadro } from "@/components/parceiros/parceiros-quadro";
import { ParceirosSecoes } from "@/components/parceiros/parceiros-secoes";
import { ParceirosTabela } from "@/components/parceiros/parceiros-tabela";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { Button } from "@/components/ui/button";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import {
  podeCadastrarParceiro,
  podeSerResponsavel,
  podeVerValoresDeParceiro,
  temModuloParceiros,
  veTodosOsParceiros,
} from "@/lib/parceiros/acesso";
import { alertasDeParceiros, escopoDoUsuario } from "@/lib/parceiros/alertas";
import { PARCEIRO_STATUS } from "@/lib/parceiros/constants";
import {
  bateComBusca,
  contarPorFiltro,
  lerFiltroParceiros,
  lerSegmentoParceiro,
  pertenceAoFiltro,
  RESPONSAVEL_EU,
  RESPONSAVEL_SEM_DONO,
  termoDeBuscaParceiro,
} from "@/lib/parceiros/filtros";
import { listarParceirosComMetricas } from "@/lib/parceiros/lista";
import {
  lerOrdem,
  ordenarLinhas,
  passaNosFiltros,
  SITUACAO_CONTRATO_ROTULO,
  SITUACAO_PORTAL_ROTULO,
  type FiltrosExtras,
} from "@/lib/parceiros/lista-regras";
import { parceirosParaConvidar } from "@/lib/portal-parceiro/lote";
import { periodFromFilters } from "@/lib/reports/period";
import { PERIODO_PRESETS, type PeriodoPreset, type ReportFilters } from "@/lib/validators/report";

export const dynamic = "force-dynamic";

// Lista de parceiros (plano de 04/12/2026, 5.1): métricas do período, filtros
// de produto/contrato/portal/indicações, seleção em massa e o quadro dos
// prospects. Quem tem o módulo vê a própria carteira; admin e gerente, todos.

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? undefined;
const LIMITE = 500;

export default async function ParceirosPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!temModuloParceiros(user) || user.perfil === "marketing") redirect("/sem-permissao");

  const sp = await searchParams;
  const gestor = veTodosOsParceiros(user);
  const verValores = podeVerValoresDeParceiro(user);

  const filtroLido = lerFiltroParceiros(um(sp.filtro));
  // A triagem é de quem distribui; para os demais o link cai em "todos".
  const filtro = !gestor && filtroLido === "triagem" ? "todos" : filtroLido;
  const termo = termoDeBuscaParceiro(um(sp.q));
  const segmento = lerSegmentoParceiro(um(sp.segmento));
  const responsavel = gestor ? (um(sp.responsavel) ?? null) : null;
  const visao = um(sp.visao) === "quadro" ? "quadro" : "lista";
  const ordem = lerOrdem(um(sp.ordem));

  const presetLido = um(sp.periodo);
  const preset: PeriodoPreset = (PERIODO_PRESETS as readonly string[]).includes(presetLido ?? "")
    ? (presetLido as PeriodoPreset)
    : "90d";
  const periodo = periodFromFilters({
    periodo: preset,
    dataDe: um(sp.dataDe),
    dataAte: um(sp.dataAte),
  } as ReportFilters);

  const extras: FiltrosExtras = {
    produto: (["CGI", "CONDOMINIO", "ambos"] as const).find((x) => x === um(sp.produto)) ?? null,
    contrato:
      (Object.keys(SITUACAO_CONTRATO_ROTULO) as (keyof typeof SITUACAO_CONTRATO_ROTULO)[]).find(
        (x) => x === um(sp.contrato),
      ) ?? null,
    portal:
      (Object.keys(SITUACAO_PORTAL_ROTULO) as (keyof typeof SITUACAO_PORTAL_ROTULO)[]).find(
        (x) => x === um(sp.portal),
      ) ?? null,
    indicou: um(sp.indicou) === "sim" ? "sim" : um(sp.indicou) === "nao" ? "nao" : null,
  };

  // Escopo: carteira própria para quem não é gestor; gestor pode pedir a dele.
  const escopoUserId = !gestor ? user.id : responsavel === RESPONSAVEL_EU ? user.id : null;

  const alertas = await alertasDeParceiros(escopoDoUsuario(user)).catch(() => []);
  const [todas, responsaveis, paraConvidar] = await Promise.all([
    listarParceirosComMetricas({
      escopoUserId,
      de: periodo.from,
      ate: periodo.to,
      verValores,
      alertas,
    }),
    gestor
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
    isAdmin(user) ? parceirosParaConvidar().then((r) => r.length) : Promise.resolve(0),
  ]);

  // Recorte comum aos contadores e à lista (tudo, menos o estágio).
  const statusLegado = um(sp.status);
  const recorte = todas.filter(
    (l) =>
      bateComBusca(l, termo) &&
      (!segmento || l.segmento === segmento) &&
      (responsavel === RESPONSAVEL_SEM_DONO
        ? l.consultorId === null
        : responsavel && responsavel !== RESPONSAVEL_EU
          ? l.consultorId === responsavel
          : true) &&
      passaNosFiltros(l, extras) &&
      (!statusLegado ||
        !(PARCEIRO_STATUS as readonly string[]).includes(statusLegado) ||
        l.status === statusLegado),
  );
  const contagem = contarPorFiltro(recorte);
  const filtradas = ordenarLinhas(
    recorte.filter((l) => pertenceAoFiltro(l, filtro)),
    ordem,
  );
  const linhas = filtradas.slice(0, LIMITE);
  const filtrando =
    Boolean(termo || segmento || responsavel) ||
    Object.values(extras).some(Boolean) ||
    filtro !== "todos";

  return (
    <>
      <PageWidth width="full" />
      <PageHeader
        title="Parceiros"
        count={contagem.todos}
        description={
          gestor
            ? undefined
            : "Sua carteira: os clientes que estes parceiros indicarem vêm para você."
        }
        actions={
          <>
            {isAdmin(user) && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href="/parceiros/comissoes">Comissões</Link>}
              />
            )}
            {podeCadastrarParceiro(user) && (
              <Button
                nativeButton={false}
                render={
                  <Link href="/parceiros/novo">
                    <Plus className="size-4" /> Novo parceiro
                  </Link>
                }
              />
            )}
          </>
        }
      />
      <ParceirosSecoes gestor={gestor} admin={isAdmin(user)} />

      {paraConvidar > 0 && <ConvidarEmLote quantidade={paraConvidar} />}
      <ParceirosAtencao alertas={alertas} />

      <ParceirosBarra
        filtro={filtro}
        contagem={contagem}
        q={termo ?? ""}
        responsavel={responsavel}
        responsaveis={responsaveis}
        periodo={preset}
        periodoRotulo={periodo.label}
        ordem={ordem}
        visao={visao}
      />

      {visao === "quadro" ? (
        <ParceirosQuadro linhas={recorte} />
      ) : (
        <>
          <ParceirosTabela
            linhas={linhas}
            gestor={gestor}
            verValores={verValores}
            responsaveis={responsaveis}
            periodoRotulo={periodo.label}
            mensagemVazia={
              filtrando
                ? "Nenhum parceiro com estes filtros. Mude a busca ou os filtros."
                : gestor
                  ? "Candidatos do site aparecem aqui automaticamente."
                  : "Cadastre seu primeiro parceiro em “Novo parceiro”."
            }
          />
          {filtradas.length > LIMITE && (
            <p className="mt-2 text-xs text-fg-secondary">
              Mostrando {LIMITE} de {filtradas.length}. Use os filtros para achar o resto.
            </p>
          )}
        </>
      )}
    </>
  );
}
