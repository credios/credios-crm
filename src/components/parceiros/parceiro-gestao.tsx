"use client";

import { Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ComissaoAcoes } from "@/components/parceiros/comissao-acoes";
import { DefinitionList } from "@/components/shared/definition-list";
import { EmptyState } from "@/components/shared/empty-state";
import { Section } from "@/components/shared/section";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { bpsDaOperacao, type RegraComissao } from "@/lib/parceiros/comissao-regras";
import {
  COMISSAO_STATUS_LABEL,
  type ComissaoStatus,
} from "@/lib/parceiros/constants";
import type { ProdutoContrato } from "@/lib/portal-parceiro/contrato/modelo";
import {
  PRODUTO_LABEL,
  PRODUTO_LABEL_CURTO,
  type Produto,
} from "@/lib/produtos";
import { calcularComissao } from "@/lib/validators/comissao";

import {
  bpsDePct,
  ORIGEM_COMISSAO_ROTULO,
  pctDeBps,
  type ComissaoEmVigor,
} from "./comissao-tela";

// Gestão comercial do parceiro: produtos que ele pode indicar, dados de
// pagamento e comissões por operação. Escrita é só do admin (a API barra).

// ============================================================================
// Cadastro comercial
// ============================================================================

type GestaoDados = {
  id: string;
  produtosHabilitados: string[];
  /** Cobertos pelo contrato vigente (0062). */
  produtosContratados?: string[];
  pixChave: string | null;
  /** A regra em vigor de cada produto. Só o admin recebe; null para os demais. */
  comissoes: Record<ProdutoContrato, ComissaoEmVigor> | null;
};

/** "3%" + de onde veio e, se for o caso, o que muda no próximo contrato. */
function ComissaoDoProduto({ c }: { c: ComissaoEmVigor }) {
  return (
    <span className="grid gap-0.5">
      {c.descricao ?? (
        <span className="text-warning-fg">Não deu para ler no contrato. Confira o documento.</span>
      )}
      <span className="text-xs text-fg-secondary">{ORIGEM_COMISSAO_ROTULO[c.origem]}</span>
      {c.proximo && (
        <span className="text-xs text-fg-secondary">No próximo contrato: {c.proximo}</span>
      )}
    </span>
  );
}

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
  const [pix, setPix] = useState(parceiro.pixChave ?? "");

  function abrir() {
    setPix(parceiro.pixChave ?? "");
    setOpen(true);
  }

  async function salvar() {
    setBusy(true);
    try {
      const res = await fetch(`/api/parceiros/${parceiro.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        // Produtos e percentuais mudam pelo "Emitir contrato" (o contrato
        // acompanha); aqui fica só o dado de pagamento.
        body: JSON.stringify({ pixChave: pix.trim() || null }),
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
                {parceiro.produtosHabilitados.map((p) => {
                  const coberto = parceiro.produtosContratados?.includes(p) ?? true;
                  return (
                    <Badge
                      key={p}
                      variant={coberto ? "outline" : "warning"}
                      className="h-auto max-w-full shrink py-0.5 whitespace-normal"
                      title={coberto ? "Coberto pelo contrato assinado" : "Falta o parceiro assinar o contrato deste produto"}
                    >
                      {PRODUTO_LABEL[p as Produto] ?? p}
                      {coberto ? "" : " · sem contrato"}
                    </Badge>
                  );
                })}
              </span>
            ),
          },
          // Chave PIX e comissão: só o admin (a página já manda nulo para os demais).
          ...(canEdit
            ? [
                { label: "Chave PIX", valor: parceiro.pixChave, copiar: parceiro.pixChave ?? undefined },
              ]
            : []),
          ...(canEdit && parceiro.comissoes
            ? [
                { label: "Comissão CGI", valor: <ComissaoDoProduto c={parceiro.comissoes.CGI} /> },
                {
                  label: "Comissão condomínio",
                  valor: <ComissaoDoProduto c={parceiro.comissoes.CONDOMINIO} />,
                },
              ]
            : []),
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dados de pagamento</DialogTitle>
            <DialogDescription>
              Produtos e comissão mudam pelo botão “Emitir contrato”, para o contrato acompanhar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pg-pix">Chave PIX</Label>
              <Input id="pg-pix" value={pix} onChange={(e) => setPix(e.target.value)} disabled={busy} />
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

type Sugestao =
  | { estado: "buscando" }
  | { estado: "pronta"; regra: RegraComissao; bps: number | null; descricao: string }
  /** O percentual do contrato não se lê: o admin confere o documento. */
  | { estado: "conferir" }
  /** O produto não paga comissão pelo contrato. */
  | { estado: "sem" }
  | { estado: "erro" };

async function buscarSugestao(parceiroId: string, leadId: string): Promise<Sugestao> {
  try {
    const res = await fetch(`/api/parceiros/${parceiroId}/comissoes/sugestao?leadId=${leadId}`, {
      cache: "no-store",
    });
    if (!res.ok) return { estado: "erro" };
    const json = (await res.json()) as {
      data: { regra: RegraComissao; bps: number | null; descricao: string } | null;
      conferir: boolean;
    };
    if (json.conferir) return { estado: "conferir" };
    return json.data ? { estado: "pronta", ...json.data } : { estado: "sem" };
  } catch {
    return { estado: "erro" };
  }
}

function AvisoDaSugestao({ s, semBase }: { s: Sugestao; semBase: boolean }) {
  if (s.estado === "conferir") {
    return (
      <Alert variant="warning">
        <AlertDescription>
          Não deu para ler o percentual no contrato deste parceiro. Confira o contrato antes de
          registrar a comissão.
        </AlertDescription>
      </Alert>
    );
  }
  const texto = {
    buscando: "Buscando o percentual do contrato…",
    pronta:
      s.estado === "pronta"
        ? `${s.descricao}.${semBase ? " Informe o valor liberado para calcular." : ""}`
        : "",
    sem: "Este produto não tem comissão prevista em contrato. Informe o valor.",
    erro: "Não foi possível buscar o percentual do contrato. Você pode preencher os campos.",
  }[s.estado];
  return (
    <p className="text-xs text-fg-secondary" aria-live="polite">
      {texto}
    </p>
  );
}

export function ParceiroComissoes({
  parceiroId,
  pixChave,
  indicacoes,
  comissoes,
}: {
  parceiroId: string;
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
  const [sugestao, setSugestao] = useState<Sugestao | null>(null);
  // Percentual digitado à mão deixa de acompanhar a faixa quando a base muda.
  const [pctManual, setPctManual] = useState(false);
  const leadAtual = useRef("");

  // Operações que ainda não têm comissão ativa.
  const comComissao = new Set(comissoes.map((c) => c.leadId).filter(Boolean));
  const disponiveis = indicacoes.filter((i) => !comComissao.has(i.leadId));

  function limpar(lead: string, baseInicial: number | null) {
    leadAtual.current = lead;
    setLeadId(lead);
    setBase(baseInicial);
    setPct("");
    setPctManual(false);
    setValor(null);
    setSugestao(null);
  }

  function abrir() {
    limpar("", null);
    setObs("");
    setOpen(true);
  }

  // Percentual e valor vêm do contrato em vigor na data da indicação. Só
  // sugere: tudo continua editável e nada é gravado sem "Registrar".
  async function escolherLead(id: string) {
    const ind = indicacoes.find((i) => i.leadId === id);
    // A comissão é sobre o valor LÍQUIDO LIBERADO. Sem ele, a base fica em
    // branco: sugerir o crédito PEDIDO levava a calcular sobre o valor errado.
    const baseInicial = ind?.valorLiberadoCentavos ?? null;
    limpar(id, baseInicial);
    if (!id) return;
    setSugestao({ estado: "buscando" });
    const nova = await buscarSugestao(parceiroId, id);
    if (leadAtual.current !== id) return; // escolheu outra enquanto buscava
    setSugestao(nova);
    if (nova.estado === "pronta" && nova.bps != null) setPct(pctDeBps(nova.bps));
  }

  function mudarBase(centavos: number | null) {
    setBase(centavos);
    if (sugestao?.estado === "pronta" && !pctManual) {
      // Regra por faixa: o percentual acompanha a base.
      const { regra } = sugestao;
      if (centavos != null) setPct(pctDeBps(bpsDaOperacao(regra, centavos)));
      else setPct(regra.tipo === "fixa" ? pctDeBps(regra.bps) : "");
    }
  }

  const pctBps = bpsDePct(pct);
  const calculado = base != null && pctBps != null ? calcularComissao(base, pctBps) : null;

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
          ...(valor != null && valor !== calculado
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
              Escolha a operação e confira o percentual e o valor sugeridos. Nada é salvo até você
              registrar.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Operação</Label>
              <Select value={leadId} onValueChange={(v) => void escolherLead(v ?? "")} disabled={busy}>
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
              {sugestao && <AvisoDaSugestao s={sugestao} semBase={base == null} />}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cm-base">Valor líquido liberado</Label>
              <MoneyInput id="cm-base" value={base} onValueChange={mudarBase} disabled={busy} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cm-pct">Percentual (%)</Label>
              <Input
                id="cm-pct"
                inputMode="decimal"
                value={pct}
                onChange={(e) => {
                  setPct(e.target.value);
                  setPctManual(true);
                }}
                disabled={busy}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cm-valor">Valor da comissão</Label>
              <MoneyInput
                id="cm-valor"
                value={valor ?? calculado}
                onValueChange={setValor}
                disabled={busy}
              />
              <p className="text-xs text-fg-tertiary">
                {valor != null && valor !== calculado
                  ? "Vale o valor digitado. Apague para voltar ao calculado."
                  : "Calculado pelo valor liberado e pelo percentual. Se digitar outro, vale o digitado."}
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
