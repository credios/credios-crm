import { sql } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PainelPeriodo } from "@/components/parceiros/painel-periodo";
import { ParceirosSecoes } from "@/components/parceiros/parceiros-secoes";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { Section } from "@/components/shared/section";
import { Stat, StatGroup } from "@/components/shared/stat";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { podeVerValoresDeParceiro, veTodosOsParceiros } from "@/lib/parceiros/acesso";
import { alertasDeParceiros } from "@/lib/parceiros/alertas";
import { listarParceirosComMetricas } from "@/lib/parceiros/lista";
import { conversao } from "@/lib/parceiros/lista-regras";
import { periodFromFilters } from "@/lib/reports/period";
import { PERIODO_PRESETS, type PeriodoPreset, type ReportFilters } from "@/lib/validators/report";

export const dynamic = "force-dynamic";

// Painel do Programa de Parceiros (plano de 04/12/2026, 5.4): como o canal
// está indo e como cada responsável cuida da carteira. Admin e gerente;
// valores só para o admin.

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? undefined;
const pct = (n: number | null) =>
  n == null ? "—" : `${Math.round(n * 100).toLocaleString("pt-BR")}%`;
const dias = (n: number | null) => (n == null ? "—" : `${Math.round(n)} d`);

export default async function PainelParceirosPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!veTodosOsParceiros(user)) redirect("/parceiros");
  const verValores = podeVerValoresDeParceiro(user);

  const sp = await searchParams;
  const presetLido = um(sp.periodo);
  const preset: PeriodoPreset = (PERIODO_PRESETS as readonly string[]).includes(presetLido ?? "")
    ? (presetLido as PeriodoPreset)
    : "90d";
  const periodo = periodFromFilters({
    periodo: preset,
    dataDe: um(sp.dataDe),
    dataAte: um(sp.dataAte),
  } as ReportFilters);
  const deIso = periodo.from.toISOString();
  const ateIso = periodo.to.toISOString();

  const alertas = await alertasDeParceiros({ todos: true, admin: isAdmin(user) }).catch(() => []);
  const [linhas, [totais], [tempos], pararam] = await Promise.all([
    listarParceirosComMetricas({
      escopoUserId: null,
      de: periodo.from,
      ate: periodo.to,
      verValores,
      alertas,
    }),
    db.execute<{ total: number; de_parceiros: number }>(sql`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE parceiro_id IS NOT NULL)::int AS de_parceiros
      FROM public.leads
      WHERE created_at BETWEEN ${deIso}::timestamptz AND ${ateIso}::timestamptz
    `),
    // Tempo médio de cada passagem do funil de recrutamento (todos os tempos).
    db.execute<{ ate_contrato: number | null; ate_assinar: number | null; ate_indicar: number | null }>(sql`
      SELECT
        avg(extract(epoch FROM (p.convidado_portal_em - p.created_at)) / 86400)
          FILTER (WHERE p.convidado_portal_em IS NOT NULL) AS ate_contrato,
        avg(extract(epoch FROM (p.ativo_em - coalesce(p.convidado_portal_em, p.created_at))) / 86400)
          FILTER (WHERE p.ativo_em IS NOT NULL) AS ate_assinar,
        avg(extract(epoch FROM (pl.primeira - p.ativo_em)) / 86400)
          FILTER (WHERE p.ativo_em IS NOT NULL AND pl.primeira > p.ativo_em) AS ate_indicar
      FROM public.parceiros p
      LEFT JOIN LATERAL (
        SELECT min(l.created_at) AS primeira FROM public.leads l WHERE l.parceiro_id = p.id
      ) pl ON true
    `),
    // Indicaram no trimestre anterior e nada nos últimos 90 dias.
    db.execute<{ id: string; nome: string; antes: number; responsavel: string | null }>(sql`
      SELECT p.id, p.nome, u.nome AS responsavel,
             count(*) FILTER (WHERE l.created_at BETWEEN now() - interval '180 days' AND now() - interval '90 days')::int AS antes
      FROM public.parceiros p
      JOIN public.leads l ON l.parceiro_id = p.id
      LEFT JOIN public.users u ON u.id = p.consultor_id
      WHERE p.status = 'ativo'
      GROUP BY p.id, p.nome, u.nome
      HAVING count(*) FILTER (WHERE l.created_at BETWEEN now() - interval '180 days' AND now() - interval '90 days') > 0
         AND count(*) FILTER (WHERE l.created_at > now() - interval '90 days') = 0
      ORDER BY antes DESC
      LIMIT 10
    `),
  ]);

  const ativos = linhas.filter((l) => l.status === "ativo");
  const indicaram = ativos.filter((l) => l.leadsPeriodo > 0).length;
  const leads180 = linhas.reduce((s, l) => s + l.leads180, 0);
  const fechados180 = linhas.reduce((s, l) => s + l.fechados180, 0);
  const liberado = linhas.reduce((s, l) => s + (l.valorLiberadoPeriodo ?? 0), 0);
  const aPagar = linhas.reduce((s, l) => s + (l.comissaoAPagar ?? 0), 0);

  const etapas = [
    { rotulo: "Prospects", n: linhas.filter((l) => ["novo", "em_contato", "reuniao", "proposta_enviada"].includes(l.status)).length },
    { rotulo: "Contrato enviado", n: linhas.filter((l) => l.status === "convidado_portal").length },
    { rotulo: "Ativos", n: ativos.length },
    { rotulo: "Já indicaram", n: ativos.filter((l) => l.ultimaIndicacao).length },
  ];

  // Por responsável.
  type Linha = {
    nome: string;
    carteira: number;
    prospects: number;
    ativos: number;
    produtivos: number;
    leads: number;
    fechados: number;
    leads180: number;
    fechados180: number;
    alertas: number;
  };
  const alertasPor = new Map<string, number>();
  for (const { parceiroId } of alertas) {
    if (parceiroId) alertasPor.set(parceiroId, (alertasPor.get(parceiroId) ?? 0) + 1);
  }
  const porResp = new Map<string, Linha>();
  for (const l of linhas) {
    const chave = l.consultorNome ?? "— Sem responsável";
    const r =
      porResp.get(chave) ??
      { nome: chave, carteira: 0, prospects: 0, ativos: 0, produtivos: 0, leads: 0, fechados: 0, leads180: 0, fechados180: 0, alertas: 0 };
    r.carteira++;
    if (["novo", "em_contato", "reuniao", "proposta_enviada", "convidado_portal"].includes(l.status)) r.prospects++;
    if (l.status === "ativo") r.ativos++;
    if (l.saude === "produtivo") r.produtivos++;
    r.leads += l.leadsPeriodo;
    r.fechados += l.fechadosPeriodo;
    r.leads180 += l.leads180;
    r.fechados180 += l.fechados180;
    r.alertas += alertasPor.get(l.id) ?? 0;
    porResp.set(chave, r);
  }
  const responsaveis = [...porResp.values()].sort((a, b) => b.leads - a.leads || b.carteira - a.carteira);
  const top = [...linhas].filter((l) => l.leadsPeriodo > 0).sort((a, b) => b.leadsPeriodo - a.leadsPeriodo).slice(0, 10);

  return (
    <>
      <PageWidth width="full" />
      <PageHeader title="Parceiros" description="Como o programa de parceiros está indo." />
      <ParceirosSecoes gestor admin={isAdmin(user)} />
      <PainelPeriodo periodo={preset} rotulo={periodo.label} />

      <StatGroup>
        <Stat label="Parceiros ativos" value={ativos.length} hint={`${indicaram} indicaram no período`} />
        <Stat
          label="Ativos que indicaram"
          value={pct(ativos.length ? indicaram / ativos.length : null)}
          hint={periodo.label}
        />
        <Stat
          label="Leads de parceiros"
          value={totais?.de_parceiros ?? 0}
          hint={`${pct(totais?.total ? (totais.de_parceiros ?? 0) / totais.total : null)} de todos os leads`}
        />
        <Stat
          label="Conversão"
          value={pct(leads180 ? fechados180 / leads180 : null)}
          hint="fechados ÷ indicados, 180 dias"
        />
        {verValores && <Stat label="Liberado no período" value={<Money centavos={liberado} />} />}
        {verValores && <Stat label="Comissões em aberto" value={<Money centavos={aPagar} />} />}
      </StatGroup>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Section title="Funil de recrutamento">
          <ol className="space-y-2">
            {etapas.map((e, i) => (
              <li key={e.rotulo} className="flex items-center gap-3 text-sm">
                <span className="w-36 text-fg-secondary">{e.rotulo}</span>
                <span
                  className="h-2 rounded-full bg-primary/70"
                  style={{ width: `${Math.max(4, (e.n / Math.max(1, ...etapas.map((x) => x.n))) * 100)}%`, maxWidth: "60%" }}
                  aria-hidden
                />
                <span className="tabular-nums font-medium">{e.n}</span>
                {i === 1 && <span className="text-xs text-fg-tertiary">médio {dias(tempos?.ate_contrato ?? null)} até o contrato</span>}
                {i === 2 && <span className="text-xs text-fg-tertiary">médio {dias(tempos?.ate_assinar ?? null)} até assinar</span>}
                {i === 3 && <span className="text-xs text-fg-tertiary">médio {dias(tempos?.ate_indicar ?? null)} até a 1ª indicação</span>}
              </li>
            ))}
          </ol>
        </Section>

        <Section title="Pararam de indicar">
          {pararam.length === 0 ? (
            <p className="text-sm text-fg-secondary">
              Nenhum ativo que indicava no trimestre anterior parou neste.
            </p>
          ) : (
            <ul className="divide-y divide-line-subtle text-sm">
              {[...pararam].map((p) => (
                <li key={p.id} className="flex items-center gap-2 py-1.5">
                  <Link href={`/parceiros/${p.id}`} prefetch={false} className="min-w-0 flex-1 truncate font-medium hover:underline">
                    {p.nome}
                  </Link>
                  <span className="text-xs text-fg-secondary">{p.responsavel ?? "sem responsável"}</span>
                  <span className="text-xs tabular-nums text-fg-tertiary">{p.antes} no trimestre anterior</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="Por responsável" className="mt-6">
        <Table>
          <THead>
            <Tr>
              <Th>Responsável</Th>
              <Th numeric>Carteira</Th>
              <Th numeric>Prospects</Th>
              <Th numeric>Ativos</Th>
              <Th numeric title="Ativos que indicaram nos últimos 60 dias">Produtivos</Th>
              <Th numeric>Leads</Th>
              <Th numeric>Fechados</Th>
              <Th numeric title="Fechados ÷ indicados, 180 dias">Conversão</Th>
              <Th numeric>Alertas</Th>
            </Tr>
          </THead>
          <TBody>
            {responsaveis.map((r) => (
              <Tr key={r.nome}>
                <Td className="font-medium">{r.nome}</Td>
                <Td numeric>{r.carteira}</Td>
                <Td numeric>{r.prospects}</Td>
                <Td numeric>{r.ativos}</Td>
                <Td numeric>{r.ativos ? pct(r.produtivos / r.ativos) : "—"}</Td>
                <Td numeric>{r.leads}</Td>
                <Td numeric>{r.fechados}</Td>
                <Td numeric>{pct(conversao({ leads180: r.leads180, fechados180: r.fechados180 }))}</Td>
                <Td numeric className={r.alertas ? "text-warning-fg" : undefined}>{r.alertas}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </Section>

      <Section title={`Quem mais indicou — ${periodo.label.toLowerCase()}`} className="mt-6">
        {top.length === 0 ? (
          <EmptyState size="section" title="Nenhuma indicação no período." />
        ) : (
          <Table>
            <THead>
              <Tr>
                <Th>Parceiro</Th>
                <Th>Responsável</Th>
                <Th numeric>Leads</Th>
                <Th numeric>Fechados</Th>
                {verValores && <Th numeric>Liberado</Th>}
              </Tr>
            </THead>
            <TBody>
              {top.map((l) => (
                <Tr key={l.id}>
                  <Td>
                    <Link href={`/parceiros/${l.id}`} prefetch={false} className="font-medium hover:underline">
                      {l.nome}
                    </Link>
                  </Td>
                  <Td className="text-fg-secondary">{l.consultorNome ?? "—"}</Td>
                  <Td numeric>{l.leadsPeriodo}</Td>
                  <Td numeric>{l.fechadosPeriodo}</Td>
                  {verValores && (
                    <Td numeric>
                      <Money centavos={l.valorLiberadoPeriodo} />
                    </Td>
                  )}
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Section>
    </>
  );
}
