"use client";

import { Download } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useTransition } from "react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/leads/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { FilterChip, Toolbar } from "@/components/shared/toolbar";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { downloadCsv, rowsToCsv } from "@/lib/csv";
import { formatDateTimeBr, formatRelative } from "@/lib/formatters/date";
import type { LeadRow } from "@/lib/leads/list-leads";

import { OpcoesUnica } from "./filtros-ui";

// Grupos de etapa do funil, para ver a campanha por fase. "Todos" é o padrão.
const GRUPOS: { key: string; label: string; statuses: string[] | null }[] = [
  { key: "todos", label: "Todas as etapas", statuses: null },
  { key: "novos", label: "Novos", statuses: ["novo"] },
  { key: "em_funil", label: "Em contato", statuses: ["conversa_inicial", "aguardando_resposta", "reuniao_agendada"] },
  { key: "qualificados", label: "Qualificados", statuses: ["aguardando_documentacao", "documentacao_enviada", "aguardando_cadastro"] },
  { key: "em_negociacao", label: "Em negociação", statuses: ["em_negociacao"] },
  { key: "aguardando_doc", label: "Aguardando documentação", statuses: ["aguardando_documentacao"] },
  { key: "documentacao_enviada", label: "Documentação enviada", statuses: ["documentacao_enviada"] },
  { key: "fechados", label: "Fechados", statuses: ["fechado"] },
  { key: "perdidos", label: "Perdidos", statuses: ["perdido"] },
  { key: "desqualificados", label: "Desqualificados", statuses: ["desqualificado"] },
];

type LeadGoogle = LeadRow & {
  utmCampaign?: string | null;
  palavraChave?: string | null;
  gclid?: string | null;
  rede?: string | null;
};

type Props = {
  leads: LeadRow[];
};

/**
 * Auditoria de Google Ads: os leads de origem Google dos últimos 90 dias, por
 * campanha, palavra-chave e GCLID. O filtro de etapa e o botão de exportar
 * ficam numa linha só; os números do CSV não mudam (alimentam o Looker Studio).
 */
export function GoogleAdsClient({ leads }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();

  const activeTab = params.get("tab") ?? "todos";
  const grupo = GRUPOS.find((t) => t.key === activeTab) ?? GRUPOS[0]!;

  const contagem = useMemo(() => {
    const porGrupo: Record<string, number> = {};
    for (const g of GRUPOS) {
      const set = g.statuses ? new Set(g.statuses) : null;
      porGrupo[g.key] = set ? leads.filter((l) => set.has(l.status)).length : leads.length;
    }
    return porGrupo;
  }, [leads]);

  const filtered = useMemo(() => {
    if (!grupo.statuses) return leads;
    const set = new Set(grupo.statuses);
    return leads.filter((l) => set.has(l.status));
  }, [leads, grupo]);

  function setTab(key: string) {
    const next = new URLSearchParams(params.toString());
    if (key === "todos") next.delete("tab");
    else next.set("tab", key);
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname));
  }

  function handleExport() {
    if (filtered.length === 0) {
      toast.error("Não há leads para exportar nesta etapa.");
      return;
    }
    const csv = rowsToCsv(filtered as LeadGoogle[], [
      { header: "id", get: (l) => l.id },
      { header: "nome", get: (l) => l.nome },
      { header: "status", get: (l) => l.status },
      {
        header: "valor_buscado",
        get: (l) =>
          l.valorCreditoCentavos != null ? (l.valorCreditoCentavos / 100).toFixed(2) : "",
      },
      { header: "campanha", get: (l) => l.utmCampaign ?? "" },
      { header: "palavra_chave", get: (l) => l.palavraChave ?? "" },
      { header: "gclid", get: (l) => l.gclid ?? "" },
      { header: "midia_rede", get: (l) => l.rede ?? "" },
      { header: "consultor", get: (l) => l.consultorNome ?? "" },
      { header: "criado_em", get: (l) => new Date(l.createdAt).toISOString() },
      {
        header: "ultimo_contato",
        get: (l) => (l.ultimoContato ? new Date(l.ultimoContato).toISOString() : ""),
      },
    ]);
    downloadCsv(`google-ads-${grupo.key}-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    toast.success(`${filtered.length} leads exportados.`);
  }

  return (
    <div>
      <Toolbar
        right={
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="size-3.5" /> Exportar CSV
          </Button>
        }
      >
        <FilterChip label="Etapa" resumo={activeTab === "todos" ? null : grupo.label}>
          <OpcoesUnica
            opcoes={GRUPOS.map((g) => ({
              valor: g.key,
              rotulo: `${g.label} (${contagem[g.key] ?? 0})`,
            }))}
            valor={grupo.key}
            onEscolher={setTab}
          />
        </FilterChip>
        <span className="text-xs text-fg-tertiary">
          {filtered.length} {filtered.length === 1 ? "lead" : "leads"}
        </span>
      </Toolbar>

      <Table>
        <THead>
          <Tr className="hover:bg-transparent">
            <Th className="w-[18%]">Nome</Th>
            <Th>Etapa</Th>
            <Th numeric>Valor buscado</Th>
            <Th className="w-[16%]">Campanha</Th>
            <Th className="w-[20%]">Palavra-chave</Th>
            <Th className="w-[14%]">GCLID</Th>
            <Th>Mídia</Th>
            <Th>Criado</Th>
            <Th>Último contato</Th>
          </Tr>
        </THead>
        <TBody>
          {filtered.length === 0 ? (
            <Tr className="hover:bg-transparent">
              <Td colSpan={9} className="max-w-none">
                <EmptyState size="inline" title="Nenhum lead nesta etapa." />
              </Td>
            </Tr>
          ) : (
            filtered.map((l) => {
              const lx = l as LeadGoogle;
              return (
                <Tr key={l.id}>
                  <Td className="font-medium text-fg-primary" title={l.nome}>
                    <Link href={`/leads/${l.id}`} prefetch={false} className="hover:underline">
                      {l.nome}
                    </Link>
                  </Td>
                  <Td className="max-w-none">
                    <StatusBadge status={l.status} />
                  </Td>
                  <Td numeric className="max-w-none">
                    {l.valorCreditoCentavos != null ? <Money centavos={l.valorCreditoCentavos} /> : null}
                  </Td>
                  <Td className="text-fg-secondary" title={lx.utmCampaign ?? undefined}>
                    {lx.utmCampaign}
                  </Td>
                  <Td className="text-fg-secondary" title={lx.palavraChave ?? undefined}>
                    {lx.palavraChave}
                  </Td>
                  <Td className="text-fg-secondary" title={lx.gclid ?? undefined}>
                    {lx.gclid}
                  </Td>
                  <Td className="max-w-none text-fg-secondary">{lx.rede}</Td>
                  <Td className="max-w-none text-fg-secondary" title={formatDateTimeBr(l.createdAt)}>
                    {formatRelative(l.createdAt)}
                  </Td>
                  <Td
                    className="max-w-none text-fg-secondary"
                    title={l.ultimoContato ? formatDateTimeBr(l.ultimoContato) : undefined}
                  >
                    {l.ultimoContato ? formatRelative(l.ultimoContato) : null}
                  </Td>
                </Tr>
              );
            })
          )}
        </TBody>
      </Table>
    </div>
  );
}
