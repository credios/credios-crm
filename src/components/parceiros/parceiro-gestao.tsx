"use client";

import { Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ComissaoAcoes } from "@/components/parceiros/comissao-acoes";
import { DefinitionList } from "@/components/shared/definition-list";
import { EmptyState } from "@/components/shared/empty-state";
import { Section } from "@/components/shared/section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";
import { COMISSAO_CGI_PADRAO_BPS } from "@/lib/portal-parceiro/contrato/modelo";
import {
  COMISSAO_STATUS_LABEL,
  type ComissaoStatus,
} from "@/lib/parceiros/constants";
import {
  PRODUTO_LABEL,
  PRODUTO_LABEL_CURTO,
  PRODUTOS_ATIVOS,
  type Produto,
} from "@/lib/produtos";

// Gestão comercial do parceiro: produtos que ele pode indicar, dados de
// pagamento e comissões por operação. Escrita é só do admin (a API barra).

function pctDeBps(bps: number | null): string {
  return bps == null
    ? ""
    : (bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function bpsDePct(s: string): number | null {
  if (!s.trim()) return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) : null;
}

// ============================================================================
// Cadastro comercial
// ============================================================================

type GestaoDados = {
  id: string;
  produtosHabilitados: string[];
  pixChave: string | null;
  comissaoPadraoBps: number | null;
};

export function ParceiroGestaoComercial({
  parceiro,
  canEdit,
}: {
  parceiro: GestaoDados;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [produtos, setProdutos] = useState<string[]>(parceiro.produtosHabilitados);
  const [pix, setPix] = useState(parceiro.pixChave ?? "");
  const [comissao, setComissao] = useState(pctDeBps(parceiro.comissaoPadraoBps));

  function abrir() {
    setProdutos(parceiro.produtosHabilitados);
    setPix(parceiro.pixChave ?? "");
    setComissao(pctDeBps(parceiro.comissaoPadraoBps));
    setOpen(true);
  }

  async function salvar() {
    if (produtos.length === 0) {
      toast.error("Habilite pelo menos um produto.");
      return;
    }
    if (comissao.trim() && bpsDePct(comissao) == null) {
      toast.error("A comissão padrão deve ficar entre 0 e 100%.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/parceiros/${parceiro.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          produtosHabilitados: produtos,
          pixChave: pix.trim() || null,
          comissaoPadraoBps: bpsDePct(comissao),
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(mensagemDeErro(json, "salvar a gestão comercial"));
        setBusy(false);
        return;
      }
      toast.success("Gestão comercial atualizada.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error(naoFoiPossivel("salvar a gestão comercial", "Verifique a conexão e tente de novo."));
    }
    setBusy(false);
  }

  return (
    <Section
      title="Gestão comercial"
      action={
        canEdit ? (
          <Button variant="ghost" size="sm" onClick={abrir}>
            <Pencil className="size-4" /> Editar
          </Button>
        ) : undefined
      }
    >
      <DefinitionList
        mostrarVazios
        campos={[
          {
            label: "Produtos",
            valor: (
              <span className="flex flex-wrap gap-1">
                {parceiro.produtosHabilitados.map((p) => (
                  <Badge key={p} variant="outline">
                    {PRODUTO_LABEL[p as Produto] ?? p}
                  </Badge>
                ))}
              </span>
            ),
          },
          // Chave PIX e comissão padrão: só o admin (a página já manda nulo para os demais).
          ...(canEdit
            ? [
                { label: "Chave PIX", valor: parceiro.pixChave, copiar: parceiro.pixChave ?? undefined },
                {
                  label: "Comissão padrão",
                  valor:
                    parceiro.comissaoPadraoBps != null
                      ? `${pctDeBps(parceiro.comissaoPadraoBps)}%`
                      : `${pctDeBps(COMISSAO_CGI_PADRAO_BPS)}% (padrão do contrato)`,
                },
              ]
            : []),
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Gestão comercial</DialogTitle>
            <DialogDescription>
              O parceiro só pode indicar clientes dos produtos habilitados.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Produtos habilitados</Label>
              {PRODUTOS_ATIVOS.map((p) => (
                <label key={p} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={produtos.includes(p)}
                    onCheckedChange={(v) =>
                      setProdutos((prev) =>
                        v === true
                          ? Array.from(new Set([...prev, p]))
                          : prev.filter((x) => x !== p),
                      )
                    }
                    disabled={busy}
                  />
                  {PRODUTO_LABEL[p]}
                </label>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pg-pix">Chave PIX</Label>
              <Input id="pg-pix" value={pix} onChange={(e) => setPix(e.target.value)} disabled={busy} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pg-com">Comissão padrão (%)</Label>
              <Input
                id="pg-com"
                inputMode="decimal"
                placeholder="Em branco = caso a caso"
                value={comissao}
                onChange={(e) => setComissao(e.target.value)}
                disabled={busy}
              />
              <p className="text-xs text-fg-tertiary">
                Só preenche o percentual ao registrar uma comissão; o valor de cada operação
                é definido na hora.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => void salvar()} disabled={busy}>
              {busy ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

// ============================================================================
// Comissões (admin)
// ============================================================================

export type IndicacaoRow = {
  leadId: string;
  nome: string;
  produto: string;
  status: string;
  valorCreditoCentavos: number | null;
  valorLiberadoCentavos: number | null;
};

export type ComissaoRow = {
  id: string;
  leadId: string | null;
  leadNome: string | null;
  descricao: string | null;
  baseCentavos: number | null;
  percentualBps: number | null;
  valorCentavos: number;
  status: string;
  pagoEm: string | null;
  observacao: string | null;
  vencimento: string | null;
  temComprovante: boolean;
  temNota: boolean;
};

function dataBr(iso: string | null): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function ParceiroComissoes({
  parceiroId,
  comissaoPadraoBps,
  pixChave,
  indicacoes,
  comissoes,
}: {
  parceiroId: string;
  comissaoPadraoBps: number | null;
  pixChave: string | null;
  indicacoes: IndicacaoRow[];
  comissoes: ComissaoRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leadId, setLeadId] = useState("");
  // Valores em centavos (MoneyInput); o percentual segue como texto.
  const [base, setBase] = useState<number | null>(null);
  const [pct, setPct] = useState("");
  const [valor, setValor] = useState<number | null>(null);
  const [obs, setObs] = useState("");

  // Operações que ainda não têm comissão ativa.
  const comComissao = new Set(comissoes.map((c) => c.leadId).filter(Boolean));
  const disponiveis = indicacoes.filter((i) => !comComissao.has(i.leadId));

  function abrir() {
    setLeadId("");
    setBase(null);
    // Sem percentual próprio, vale o padrão do contrato (3%) — o mesmo que o
    // portal antigo pagava a todos. Antes o campo vinha vazio.
    setPct(pctDeBps(comissaoPadraoBps ?? COMISSAO_CGI_PADRAO_BPS));
    setValor(null);
    setObs("");
    setOpen(true);
  }

  function escolherLead(id: string) {
    setLeadId(id);
    const ind = indicacoes.find((i) => i.leadId === id);
    // A comissão é sobre o valor LÍQUIDO LIBERADO. Sem ele, a base fica em
    // branco: sugerir o crédito PEDIDO levava a calcular sobre o valor errado.
    setBase(ind?.valorLiberadoCentavos ?? null);
    setValor(null);
  }

  const pctBps = bpsDePct(pct);
  const calculado =
    base != null && pctBps != null ? Math.round((base * pctBps) / 10_000) : null;

  async function registrar() {
    if (!leadId) {
      toast.error("Escolha a operação.");
      return;
    }
    if (valor == null && calculado == null) {
      toast.error("Informe o valor, ou a base e o percentual.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/parceiros/${parceiroId}/comissoes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          leadId,
          // Valor digitado manda: base/percentual só vão junto quando o valor
          // é o calculado (senão a API recusa por não conferirem).
          ...(valor != null
            ? { valorCentavos: valor }
            : { baseCentavos: base, percentualBps: pctBps }),
          observacao: obs.trim() || null,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(mensagemDeErro(json, "registrar a comissão"));
        setBusy(false);
        return;
      }
      toast.success("Comissão registrada.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error(naoFoiPossivel("registrar a comissão", "Verifique a conexão e tente de novo."));
    }
    setBusy(false);
  }

  const aPagar = comissoes
    .filter((c) => c.status === "prevista" || c.status === "a_pagar")
    .reduce((s, c) => s + c.valorCentavos, 0);
  const pago = comissoes
    .filter((c) => c.status === "paga")
    .reduce((s, c) => s + c.valorCentavos, 0);

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-secondary">
          Em aberto:{" "}
          <span className="font-medium tabular-nums text-fg-primary">{formatBrlFromCents(aPagar)}</span>
          {" · "}Pago:{" "}
          <span className="font-medium tabular-nums text-fg-primary">{formatBrlFromCents(pago)}</span>
        </p>
        <Button variant="outline" size="sm" onClick={abrir} disabled={disponiveis.length === 0}>
          <Plus className="size-4" /> Registrar comissão
        </Button>
      </div>

      {comissoes.length === 0 ? (
        <EmptyState
          title="Nenhuma comissão registrada"
          description={
            disponiveis.length === 0
              ? "Este parceiro ainda não tem indicações sem comissão."
              : "Registre a comissão de uma indicação."
          }
        />
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Operação</Th>
              <Th numeric>Valor</Th>
              <Th>Situação</Th>
              <Th className="w-px">
                <span className="sr-only">Ações</span>
              </Th>
            </Tr>
          </THead>
          <TBody>
            {comissoes.map((c) => (
              <Tr key={c.id}>
                <Td className="min-w-48 py-2 whitespace-normal">
                  <p className="font-medium text-fg-primary">
                    {c.leadId ? (
                      <Link href={`/leads/${c.leadId}`} className="hover:underline">
                        {c.leadNome ?? "Operação"}
                      </Link>
                    ) : (
                      (c.descricao ?? "Comissão avulsa")
                    )}
                  </p>
                  <p className="text-xs text-fg-secondary">
                    {c.baseCentavos != null && c.percentualBps != null
                      ? `${pctDeBps(c.percentualBps)}% sobre ${formatBrlFromCents(c.baseCentavos)}`
                      : "Valor definido caso a caso"}
                    {c.pagoEm ? ` · paga em ${dataBr(c.pagoEm)}` : ""}
                    {!c.pagoEm && c.vencimento ? ` · vence em ${dataBr(c.vencimento)}` : ""}
                    {c.observacao ? ` · ${c.observacao}` : ""}
                  </p>
                </Td>
                <Td numeric className="min-w-28 font-medium">
                  {formatBrlFromCents(c.valorCentavos)}
                </Td>
                <Td className="min-w-24">
                  <Badge variant={c.status === "paga" ? "success" : "outline"}>
                    {COMISSAO_STATUS_LABEL[c.status as ComissaoStatus] ?? c.status}
                  </Badge>
                </Td>
                <Td className="w-px min-w-72 max-w-none py-2 whitespace-normal">
                  <ComissaoAcoes
                    c={{
                      id: c.id,
                      parceiroId,
                      status: c.status,
                      valorCentavos: c.valorCentavos,
                      rotulo: c.leadNome ?? c.descricao ?? "Comissão",
                      pixChave,
                      temComprovante: c.temComprovante,
                      temNota: c.temNota,
                    }}
                  />
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar comissão</DialogTitle>
            <DialogDescription>
              Informe o valor direto, ou a base e o percentual para calcular.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Operação</Label>
              <Select value={leadId} onValueChange={(v) => escolherLead(v ?? "")} disabled={busy}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Escolha a indicação">
                    {(v: unknown) =>
                      typeof v === "string" && v
                        ? (indicacoes.find((i) => i.leadId === v)?.nome ?? v)
                        : null
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {disponiveis.map((i) => (
                    <SelectItem key={i.leadId} value={i.leadId}>
                      {i.nome} · {PRODUTO_LABEL_CURTO[i.produto as Produto] ?? i.produto}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cm-base">Base</Label>
              <MoneyInput id="cm-base" value={base} onValueChange={setBase} disabled={busy} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cm-pct">Percentual (%)</Label>
              <Input id="cm-pct" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} disabled={busy} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cm-valor">Valor da comissão</Label>
              <MoneyInput
                id="cm-valor"
                value={valor}
                onValueChange={setValor}
                placeholder={calculado != null ? `Calculado: ${formatBrlFromCents(calculado)}` : "Informe o valor"}
                disabled={busy}
              />
              <p className="text-xs text-fg-tertiary">
                Em branco, vale o valor calculado. Se preencher, vale o digitado.
              </p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cm-obs">Observação</Label>
              <Textarea id="cm-obs" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} disabled={busy} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => void registrar()} disabled={busy}>
              {busy ? "Registrando…" : "Registrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
