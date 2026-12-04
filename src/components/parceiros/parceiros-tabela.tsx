"use client";

import { Download, Mail, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { downloadCsv, rowsToCsv } from "@/lib/csv";
import { whatsappUrl } from "@/lib/formatters/phone";
import { tempoRelativo } from "@/lib/leads/tempo-relativo";
import {
  PARCEIRO_SEGMENTO_LABEL,
  PARCEIRO_STATUS_LABEL,
  type ParceiroSegmento,
  type ParceiroStatus,
} from "@/lib/parceiros/constants";
import {
  conversao,
  SITUACAO_CONTRATO_ROTULO,
  SITUACAO_PORTAL_ROTULO,
  situacaoContrato,
  situacaoPortal,
  type LinhaParceiro,
} from "@/lib/parceiros/lista-regras";
import { SAUDE_ROTULO, SAUDE_TOM, type Saude } from "@/lib/parceiros/saude";

import { ParceiroStatusBadge } from "./parceiro-status-badge";
import { ParceiroTransferir, type ResponsavelOpcao } from "./parceiro-transferir";

const PROD: Record<string, string> = { CGI: "CGI", CONDOMINIO: "Cond." };
const pctFmt = (n: number | null) =>
  n == null ? "—" : `${Math.round(n * 100).toLocaleString("pt-BR")}%`;
const reais = (c: number | null) => ((c ?? 0) / 100).toFixed(2).replace(".", ",");

/**
 * Lista de parceiros (plano de 04/12/2026, 5.1): métricas do período, sinais
 * de atenção, seleção em massa (transferir, convidar, exportar). Valores só
 * aparecem para o admin (a página manda nulo para os demais).
 */
export function ParceirosTabela({
  linhas,
  gestor,
  verValores,
  responsaveis,
  periodoRotulo,
  mensagemVazia,
}: {
  linhas: LinhaParceiro[];
  /** Admin e gerente: triagem e transferência. */
  gestor: boolean;
  verValores: boolean;
  responsaveis: ResponsavelOpcao[];
  periodoRotulo: string;
  mensagemVazia?: string;
}) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const todos = linhas.length > 0 && linhas.every((l) => sel.has(l.id));
  const selecionadas = linhas.filter((l) => sel.has(l.id));

  if (linhas.length === 0) {
    return (
      <EmptyState
        title="Nenhum parceiro encontrado"
        description={mensagemVazia ?? "Candidatos do site aparecem aqui automaticamente."}
      />
    );
  }

  function alternar(id: string, v: boolean) {
    setSel((s) => {
      const n = new Set(s);
      if (v) n.add(id);
      else n.delete(id);
      return n;
    });
  }

  async function convidar() {
    // Quem já entrou no portal não precisa; suspenso e sem e-mail não dá.
    const alvo = selecionadas.filter(
      (l) => l.email && l.portalAcesso !== "suspenso" && !(l.temSenha && l.ultimoLoginEm),
    );
    if (alvo.length === 0) {
      toast.error("Nenhum selecionado precisa de convite (ou falta o e-mail).");
      return;
    }
    setBusy(true);
    let ok = 0;
    for (const l of alvo) {
      const res = await fetch(`/api/parceiros/${l.id}/acesso-portal`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ acao: "convidar" }),
      }).catch(() => null);
      if (res?.ok) ok++;
    }
    setBusy(false);
    toast.success(
      `${ok} convite(s) enviado(s)${ok < alvo.length ? `, ${alvo.length - ok} falharam` : ""}.`,
    );
    setSel(new Set());
    router.refresh();
  }

  function exportar(rows: LinhaParceiro[]) {
    const colunas: { header: string; get: (l: LinhaParceiro) => unknown }[] = [
      { header: "Nome", get: (l) => l.nome },
      { header: "Empresa", get: (l) => l.empresa },
      {
        header: "Segmento",
        get: (l) =>
          l.segmento ? (PARCEIRO_SEGMENTO_LABEL[l.segmento as ParceiroSegmento] ?? l.segmento) : "",
      },
      { header: "Cidade", get: (l) => l.cidade },
      { header: "UF", get: (l) => l.estado },
      { header: "E-mail", get: (l) => l.email },
      { header: "WhatsApp", get: (l) => l.whatsapp },
      { header: "Estágio", get: (l) => PARCEIRO_STATUS_LABEL[l.status as ParceiroStatus] ?? l.status },
      { header: "Situação", get: (l) => (l.saude ? SAUDE_ROTULO[l.saude as Saude] : "") },
      { header: "Responsável", get: (l) => l.consultorNome },
      { header: "Produtos", get: (l) => l.produtosHabilitados.join(" + ") },
      { header: "Contrato", get: (l) => SITUACAO_CONTRATO_ROTULO[situacaoContrato(l)] },
      { header: "Portal", get: (l) => SITUACAO_PORTAL_ROTULO[situacaoPortal(l)] },
      { header: `Leads (${periodoRotulo})`, get: (l) => l.leadsPeriodo },
      { header: `Fechados (${periodoRotulo})`, get: (l) => l.fechadosPeriodo },
      { header: "Em andamento", get: (l) => l.emAndamento },
      {
        header: "Conversão 180d (%)",
        get: (l) => (conversao(l) == null ? "" : Math.round(conversao(l)! * 100)),
      },
      { header: "Última indicação", get: (l) => l.ultimaIndicacao?.slice(0, 10) },
      { header: "Último contato", get: (l) => l.ultimoContato?.slice(0, 10) },
      ...(verValores
        ? [
            { header: `Valor liberado (${periodoRotulo})`, get: (l: LinhaParceiro) => reais(l.valorLiberadoPeriodo) },
            { header: "Comissão a pagar", get: (l: LinhaParceiro) => reais(l.comissaoAPagar) },
          ]
        : []),
    ];
    downloadCsv(`parceiros-${new Date().toISOString().slice(0, 10)}.csv`, rowsToCsv(rows, colunas));
  }

  return (
    <div className="space-y-2">
      <div className="flex min-h-9 flex-wrap items-center gap-2 text-sm">
        {sel.size > 0 ? (
          <>
            <span className="font-medium">{sel.size} selecionado(s)</span>
            {gestor && (
              <ParceiroTransferir
                parceiroIds={[...sel]}
                responsaveis={responsaveis}
                size="sm"
                onFeito={() => setSel(new Set())}
              />
            )}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void convidar()}>
              <Mail className="size-3.5" /> Convidar / reenviar convite
            </Button>
            <Button size="sm" variant="outline" onClick={() => exportar(selecionadas)}>
              <Download className="size-3.5" /> Exportar selecionados
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>
              Limpar seleção
            </Button>
          </>
        ) : (
          <>
            <span className="text-fg-secondary">
              {linhas.length} parceiro(s) · métricas de {periodoRotulo.toLowerCase()}
            </span>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => exportar(linhas)}>
              <Download className="size-3.5" /> Exportar CSV
            </Button>
          </>
        )}
      </div>

      <Table>
        <THead>
          <Tr>
            <Th className="w-8">
              <Checkbox
                checked={todos}
                onCheckedChange={(v) =>
                  setSel(v === true ? new Set(linhas.map((l) => l.id)) : new Set())
                }
                aria-label="Selecionar todos"
              />
            </Th>
            <Th>Parceiro</Th>
            <Th>Estágio</Th>
            <Th className="hidden lg:table-cell">Responsável</Th>
            <Th className="hidden md:table-cell">Produtos</Th>
            <Th className="hidden xl:table-cell">Contrato</Th>
            <Th numeric title="Indicações no período">
              Leads
            </Th>
            <Th numeric title="Fechados no período" className="hidden sm:table-cell">
              Fechados
            </Th>
            <Th
              numeric
              title="Fechados ÷ indicados (últimos 180 dias)"
              className="hidden lg:table-cell"
            >
              Conversão
            </Th>
            <Th className="hidden md:table-cell">Última indicação</Th>
            {verValores && (
              <Th numeric className="hidden xl:table-cell">
                Liberado
              </Th>
            )}
            <Th className="w-px">
              <span className="sr-only">Ações</span>
            </Th>
          </Tr>
        </THead>
        <TBody>
          {linhas.map((l) => {
            const wa = whatsappUrl(l.whatsapp);
            const contrato = situacaoContrato(l);
            const triagem = l.status === "novo" && !l.consultorId;
            return (
              <Tr key={l.id} data-state={sel.has(l.id) ? "selected" : undefined}>
                <Td>
                  <Checkbox
                    checked={sel.has(l.id)}
                    onCheckedChange={(v) => alternar(l.id, v === true)}
                    aria-label={`Selecionar ${l.nome}`}
                  />
                </Td>
                <Td className="min-w-48">
                  <Link
                    href={`/parceiros/${l.id}`}
                    prefetch={false}
                    className="font-medium text-fg-primary hover:underline"
                  >
                    {l.nome}
                  </Link>
                  <p className="text-xs text-fg-tertiary">
                    {[
                      l.empresa,
                      l.segmento
                        ? (PARCEIRO_SEGMENTO_LABEL[l.segmento as ParceiroSegmento] ?? l.segmento)
                        : null,
                      l.estado,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                  {l.alerta && <p className="text-xs text-warning-fg">{l.alerta}</p>}
                </Td>
                <Td className="min-w-32">
                  <div className="flex flex-col items-start gap-1">
                    <ParceiroStatusBadge status={l.status} />
                    {l.saude && (
                      <Badge variant={SAUDE_TOM[l.saude as Saude]}>
                        {SAUDE_ROTULO[l.saude as Saude]}
                      </Badge>
                    )}
                  </div>
                </Td>
                <Td className="hidden text-fg-secondary lg:table-cell">
                  {l.consultorNome ?? "Sem responsável"}
                </Td>
                <Td className="hidden md:table-cell">
                  <span className="flex flex-wrap gap-1">
                    {l.produtosHabilitados.map((p) => {
                      const ok = l.produtosContratados.includes(p);
                      return (
                        <Badge
                          key={p}
                          variant={ok ? "outline" : "warning"}
                          title={ok ? "Com contrato" : "Sem contrato assinado"}
                        >
                          {PROD[p] ?? p}
                        </Badge>
                      );
                    })}
                  </span>
                </Td>
                <Td className="hidden min-w-36 text-fg-secondary xl:table-cell">
                  {SITUACAO_CONTRATO_ROTULO[contrato]}
                  {contrato === "aguardando_parceiro" && l.diasPendente != null && (
                    <span className="text-fg-tertiary"> · {l.diasPendente} d</span>
                  )}
                </Td>
                <Td numeric className="tabular-nums">
                  {l.leadsPeriodo}
                  {l.emAndamento > 0 && (
                    <span className="block text-xs text-fg-tertiary">{l.emAndamento} em curso</span>
                  )}
                </Td>
                <Td numeric className="hidden tabular-nums sm:table-cell">
                  {l.fechadosPeriodo}
                </Td>
                <Td numeric className="hidden tabular-nums lg:table-cell">
                  {pctFmt(conversao(l))}
                </Td>
                <Td className="hidden min-w-28 text-fg-secondary md:table-cell">
                  {l.ultimaIndicacao ? tempoRelativo(l.ultimaIndicacao) : "Nunca indicou"}
                </Td>
                {verValores && (
                  <Td numeric className="hidden xl:table-cell">
                    <Money centavos={l.valorLiberadoPeriodo} />
                  </Td>
                )}
                <Td className="w-px max-w-none text-right">
                  {triagem && gestor ? (
                    <Button
                      variant="tonal"
                      size="sm"
                      nativeButton={false}
                      render={
                        <Link href={`/parceiros/${l.id}`} prefetch={false}>
                          Fazer triagem
                        </Link>
                      }
                    />
                  ) : wa ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      nativeButton={false}
                      aria-label={`WhatsApp de ${l.nome}`}
                      render={
                        <a href={wa} target="_blank" rel="noopener noreferrer">
                          <MessageCircle className="size-4" />
                        </a>
                      }
                    />
                  ) : null}
                </Td>
              </Tr>
            );
          })}
        </TBody>
      </Table>
    </div>
  );
}
