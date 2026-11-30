"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { AtribuirMenu, type Consultor } from "./atribuir-menu";
import { BarraLote } from "./barra-lote";
import { EncerrarDialog } from "./encerrar-dialog";
import { PerfilBadge } from "@/components/leads/perfil-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { FilterChip, OpcoesFiltro, Toolbar } from "@/components/shared/toolbar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatBrlInteiro } from "@/lib/formatters/currency";
import { formatLong } from "@/lib/formatters/date";
import { formatPhoneNacional } from "@/lib/formatters/phone";
import { creditoTotalBuscadoCentavos } from "@/lib/leads/credito-total";
import type { LeadNovoCard } from "@/lib/leads/list-leads-novos";
import {
  DIAS_LEAD_PARADO,
  chegouHa,
  contarRecortes,
  ehParado,
  ltvForaDaPolitica,
  ltvPercent,
  noRecorte,
  recorteInicial,
  rotuloHeloisa,
  type RecorteSemDono,
} from "@/lib/leads/triagem";
import { useGravarOrigem } from "@/lib/nav/origem";
import { PRODUTO_LABEL_CURTO, type Produto } from "@/lib/produtos";
import { cn } from "@/lib/utils";

// Sem dono (plano de design, 3.6): a triagem do que ficou sem consultor. Tabela
// densa, ações sempre visíveis em cada linha ("Atribuir ▾" com um clique no nome
// e ✕ para encerrar), seleção e lote. Recorte por idade no topo — o que chegou
// há mais de 30 dias fica à parte para limpar de uma vez.

type Props = {
  initial: LeadNovoCard[];
  consultores: Consultor[];
  /** "Agora" vem do servidor: a idade dos leads não muda entre renders. */
  agora: Date;
};

const SEM_ACENTO = /[̀-ͯ]/g;
const normalizar = (s: string) => s.normalize("NFD").replace(SEM_ACENTO, "").toLowerCase();

export function LeadsNovosBoard({ initial, consultores, agora }: Props) {
  useGravarOrigem("Sem dono");
  const router = useRouter();
  const [, startTransition] = useTransition();

  // Quem saiu (atribuído ou encerrado) some na hora; o resto vem do servidor.
  const [removidos, setRemovidos] = useState<ReadonlySet<string>>(new Set());
  const leads = useMemo(() => initial.filter((l) => !removidos.has(l.id)), [initial, removidos]);
  const contagem = useMemo(
    () =>
      contarRecortes(
        leads.map((l) => l.createdAt),
        agora,
      ),
    [leads, agora],
  );

  const [recorte, setRecorte] = useState<RecorteSemDono>(() =>
    recorteInicial(
      contarRecortes(
        initial.map((l) => l.createdAt),
        agora,
      ),
    ),
  );
  const [busca, setBusca] = useState("");
  const [produtos, setProdutos] = useState<string[]>([]);
  const [origens, setOrigens] = useState<string[]>([]);
  const [selecionados, setSelecionados] = useState<ReadonlySet<string>>(new Set());

  const [atribuindo, setAtribuindo] = useState<string | null>(null);
  const [encerrar, setEncerrar] = useState<LeadNovoCard[] | null>(null);

  const opcoesProduto = useMemo(
    () =>
      Array.from(new Set(leads.map((l) => l.produto))).map((p) => ({
        valor: p,
        rotulo: PRODUTO_LABEL_CURTO[p as Produto] ?? p,
      })),
    [leads],
  );
  const opcoesOrigem = useMemo(
    () =>
      Array.from(new Set(leads.map((l) => l.origem).filter((o): o is string => !!o)))
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
        .map((o) => ({ valor: o, rotulo: o })),
    [leads],
  );

  const visiveis = useMemo(() => {
    const termo = normalizar(busca.trim());
    const digitos = busca.replace(/\D/g, "");
    return leads.filter((l) => {
      if (!noRecorte(recorte, l.createdAt, agora)) return false;
      if (produtos.length > 0 && !produtos.includes(l.produto)) return false;
      if (origens.length > 0 && !(l.origem && origens.includes(l.origem))) return false;
      if (!termo) return true;
      return (
        normalizar(l.nome).includes(termo) ||
        normalizar(`${l.cidade ?? ""} ${l.estado ?? ""}`).includes(termo) ||
        (digitos.length >= 3 && (l.whatsapp ?? "").replace(/\D/g, "").includes(digitos))
      );
    });
  }, [leads, recorte, busca, produtos, origens, agora]);

  // A seleção só vale para o que está à vista: trocar o recorte ou filtrar não
  // deixa uma ação em lote atingir linha escondida.
  const marcados = useMemo(
    () => visiveis.filter((l) => selecionados.has(l.id)),
    [visiveis, selecionados],
  );

  function limparSelecao() {
    setSelecionados(new Set());
  }
  function alternar(id: string) {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function alternarTodos() {
    setSelecionados(marcados.length === visiveis.length ? new Set() : new Set(visiveis.map((l) => l.id)));
  }
  function tirar(ids: string[]) {
    setRemovidos((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
    setSelecionados((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next;
    });
    // Traz o que chegou enquanto isso, sem travar a tela.
    startTransition(() => router.refresh());
  }

  /** Atribui um lead — o mesmo contrato da barra de lote da lista. */
  async function atribuir(id: string, consultor: Consultor): Promise<string | null> {
    const res = await fetch(`/api/leads/${id}/atribuicao`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ consultorId: consultor.id }),
    });
    if (res.ok) return null;
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    return typeof json.error === "string" ? json.error : "Tente de novo.";
  }

  async function atribuirUm(lead: LeadNovoCard, consultor: Consultor) {
    setAtribuindo(lead.id);
    const erro = await atribuir(lead.id, consultor);
    setAtribuindo(null);
    if (erro) {
      toast.error("Não foi possível atribuir o lead.", { description: erro });
      return;
    }
    toast.success(`${lead.nome} atribuído a ${consultor.nome}.`);
    tirar([lead.id]);
  }

  async function atribuirLote(consultor: Consultor) {
    const alvo = marcados;
    const feitos: string[] = [];
    for (const lead of alvo) {
      if ((await atribuir(lead.id, consultor)) === null) feitos.push(lead.id);
    }
    const falhas = alvo.length - feitos.length;
    if (falhas === 0) toast.success(`${feitos.length} leads atribuídos a ${consultor.nome}.`);
    else {
      toast.error(`Não foi possível atribuir ${falhas} ${falhas === 1 ? "lead" : "leads"}.`, {
        description: `${feitos.length} atribuídos a ${consultor.nome}. Tente de novo com os que sobraram.`,
      });
    }
    if (feitos.length > 0) tirar(feitos);
    return feitos.length;
  }

  function abrirEncerrar(alvo: LeadNovoCard[]) {
    setEncerrar(alvo);
  }

  if (initial.length === 0 || leads.length === 0) {
    return (
      <EmptyState
        title="Nenhum lead sem dono."
        description="Quando um lead chegar sem consultor, ele aparece aqui para você atribuir."
      />
    );
  }

  const filtrando = busca.trim() !== "" || produtos.length > 0 || origens.length > 0;

  return (
    <>
      <Toolbar>
        <Tabs
          value={recorte}
          onValueChange={(v) => {
            setRecorte(v as RecorteSemDono);
            limparSelecao();
          }}
        >
          <TabsList>
            <TabsTrigger value="recentes" className="px-2.5">
              Recentes <Contagem n={contagem.recentes} />
            </TabsTrigger>
            <TabsTrigger value="parados" className="px-2.5">
              Parados há mais de {DIAS_LEAD_PARADO} dias <Contagem n={contagem.parados} />
            </TabsTrigger>
            <TabsTrigger value="todos" className="px-2.5">
              Todos <Contagem n={contagem.todos} />
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-tertiary"
          />
          <Input
            value={busca}
            onChange={(e) => {
              setBusca(e.currentTarget.value);
              limparSelecao();
            }}
            placeholder="Buscar nome, cidade ou telefone"
            aria-label="Buscar nos leads sem dono"
            className="w-64 pl-8"
          />
        </div>
        {opcoesProduto.length > 1 && (
          <FilterChip
            label="Produto"
            resumo={produtos.length ? opcoesProduto.filter((o) => produtos.includes(o.valor)).map((o) => o.rotulo).join(", ") : null}
          >
            <OpcoesFiltro
              multi
              opcoes={opcoesProduto}
              valor={produtos}
              onChange={(v) => {
                setProdutos(v);
                limparSelecao();
              }}
            />
          </FilterChip>
        )}
        {opcoesOrigem.length > 1 && (
          <FilterChip
            label="Origem"
            resumo={origens.length ? (origens.length === 1 ? origens[0]! : `${origens.length} origens`) : null}
          >
            <OpcoesFiltro
              multi
              opcoes={opcoesOrigem}
              valor={origens}
              onChange={(v) => {
                setOrigens(v);
                limparSelecao();
              }}
            />
          </FilterChip>
        )}
        {filtrando && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setBusca("");
              setProdutos([]);
              setOrigens([]);
              limparSelecao();
            }}
          >
            Limpar filtros
          </Button>
        )}
      </Toolbar>

      <Table className="min-w-[1100px] table-fixed">
        <colgroup>
          <col className="w-9" />
          <col />
          <col className="w-[52px]" />
          <col className="w-[68px]" />
          <col className="w-24" />
          <col className="w-24" />
          <col className="w-14" />
          <col className="w-[88px]" />
          <col className="w-[104px]" />
          <col className="w-[124px]" />
          <col className="w-[116px]" />
          <col className="w-[124px]" />
        </colgroup>
        <THead>
          <Tr className="h-8">
            <Th className="pr-0 pl-3">
              <Checkbox
                aria-label="Selecionar todos os leads à vista"
                checked={visiveis.length > 0 && marcados.length === visiveis.length}
                indeterminate={marcados.length > 0 && marcados.length < visiveis.length}
                onCheckedChange={alternarTodos}
              />
            </Th>
            <Th>Nome</Th>
            <Th className="px-2">Perfil</Th>
            <Th className="px-2">Chegou</Th>
            <Th numeric>Buscado</Th>
            <Th numeric>Imóvel</Th>
            <Th numeric className="px-2">LTV</Th>
            <Th numeric>Renda</Th>
            <Th>Tipo</Th>
            <Th>Local</Th>
            <Th className="px-2">Heloísa</Th>
            <Th className="sr-only">Ações</Th>
          </Tr>
        </THead>
        <TBody>
          {visiveis.length === 0 ? (
            <Tr>
              <Td colSpan={12} className="max-w-none py-8 text-center text-sm text-fg-tertiary">
                Nenhum lead {filtrando ? "com esses filtros" : "neste recorte"}.
              </Td>
            </Tr>
          ) : (
            visiveis.map((lead) => (
              <LinhaLead
                key={lead.id}
                lead={lead}
                agora={agora}
                selecionado={selecionados.has(lead.id)}
                onAlternar={() => alternar(lead.id)}
                consultores={consultores}
                atribuindo={atribuindo === lead.id}
                onAtribuir={(c) => void atribuirUm(lead, c)}
                onEncerrar={() => abrirEncerrar([lead])}
              />
            ))
          )}
        </TBody>
      </Table>

      <BarraLote
        quantidade={marcados.length}
        consultores={consultores}
        onAtribuir={atribuirLote}
        onEncerrar={() => abrirEncerrar(marcados)}
        onLimpar={limparSelecao}
      />

      {encerrar && (
        <EncerrarDialog
          open
          onOpenChange={(o) => {
            if (!o) setEncerrar(null);
          }}
          leads={encerrar.map((l) => ({ id: l.id, nome: l.nome }))}
          finalPadrao={encerrar.every((l) => ehParado(l.createdAt, agora)) ? "perdido" : "desqualificado"}
          onDone={(ids) => {
            setEncerrar(null);
            if (ids.length > 0) tirar(ids);
          }}
        />
      )}
    </>
  );
}

function Contagem({ n }: { n: number }) {
  return <span className="tabular-nums text-fg-tertiary">{n}</span>;
}

function LinhaLead({
  lead,
  agora,
  selecionado,
  onAlternar,
  consultores,
  atribuindo,
  onAtribuir,
  onEncerrar,
}: {
  lead: LeadNovoCard;
  agora: Date;
  selecionado: boolean;
  onAlternar: () => void;
  consultores: Consultor[];
  atribuindo: boolean;
  onAtribuir: (c: Consultor) => void;
  onEncerrar: () => void;
}) {
  const credito = creditoTotalBuscadoCentavos(lead.valorCreditoCentavos, lead.saldoDevedorCentavos);
  const ltv = ltvPercent(credito, lead.valorImovelCentavos);
  const local = [lead.cidade, lead.estado].filter(Boolean).join(", ");
  const saldo = (lead.saldoDevedorCentavos ?? 0) > 0;

  return (
    <Tr selected={selecionado}>
      <Td className="pr-0 pl-3">
        <Checkbox
          aria-label={`Selecionar ${lead.nome}`}
          checked={selecionado}
          onCheckedChange={onAlternar}
        />
      </Td>
      <Td title={lead.motivoSemDono ?? undefined}>
        <Link
          href={`/leads/${lead.id}`}
          prefetch={false}
          className="font-medium text-fg-primary hover:underline"
        >
          {lead.nome}
        </Link>
        {lead.produto !== "CGI" && (
          <span className="ml-1.5 text-xs text-fg-tertiary">
            {PRODUTO_LABEL_CURTO[lead.produto as Produto] ?? lead.produto}
          </span>
        )}
      </Td>
      <Td className="px-2">
        <PerfilBadge perfil={lead.perfil} compacto />
      </Td>
      <Td
        className="px-2 text-xs text-fg-secondary"
        title={`${formatLong(lead.createdAt)}${lead.motivoSemDono ? `. ${lead.motivoSemDono}` : ""}`}
      >
        {chegouHa(lead.createdAt, agora)}
      </Td>
      <Td
        numeric
        className="font-medium text-fg-primary"
        title={saldo ? `Inclui ${formatBrlInteiro(lead.saldoDevedorCentavos)} de saldo devedor a quitar` : undefined}
      >
        <Money centavos={credito} />
      </Td>
      <Td numeric className="text-fg-secondary">
        <Money centavos={lead.valorImovelCentavos} />
      </Td>
      <Td
        numeric
        className={cn("px-2", ltvForaDaPolitica(ltv) ? "font-medium text-danger-fg" : "text-fg-secondary")}
        title={ltvForaDaPolitica(ltv) ? "Acima de 60%: fora da política de crédito" : undefined}
      >
        {ltv != null ? `${ltv}%` : ""}
      </Td>
      <Td numeric className="text-fg-secondary">
        {lead.rendaMensalCentavos ? <Money centavos={lead.rendaMensalCentavos} /> : null}
      </Td>
      <Td className="text-fg-secondary" title={lead.tipoImovel ?? undefined}>
        {lead.tipoImovel}
      </Td>
      <Td className="text-fg-secondary" title={local || undefined}>
        {local}
      </Td>
      <Td className="px-2 text-xs text-fg-secondary" title={lead.whatsapp ? formatPhoneNacional(lead.whatsapp) : undefined}>
        {rotuloHeloisa(lead.heloisa)}
      </Td>
      <Td className="max-w-none pr-3">
        <div className="flex items-center justify-end gap-1">
          <AtribuirMenu
            consultores={consultores}
            carregando={atribuindo}
            onEscolher={onAtribuir}
          />
          <Button
            variant="ghost"
            size="icon-sm"
            title="Encerrar"
            aria-label={`Encerrar ${lead.nome}`}
            onClick={onEncerrar}
          >
            <X />
          </Button>
        </div>
      </Td>
    </Tr>
  );
}
