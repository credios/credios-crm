"use client";

import { Loader2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { tempoRelativo } from "@/lib/leads/tempo-relativo";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";

type Source = {
  source: string;
  channel: string;
  paid: boolean;
  displayName: string;
  color: string | null;
  icon: string | null;
  ordem: number;
  ativo: boolean;
  leadCount: number;
};

type Unknown = {
  id: string;
  leadId: string | null;
  leadNome: string | null;
  rawOrigem: string | null;
  rawReferrer: string | null;
  rawUtmSource: string | null;
  rawUtmMedium: string | null;
  rawUtmCampaign: string | null;
  rawClickIds: Record<string, string | null> | null;
  createdAt: string;
};

type Alias = { alias: string; source: string };

type Aba = "unknowns" | "sources" | "aliases";

/**
 * Origens dos leads: leads com origem não reconhecida (precisam de decisão),
 * o catálogo de fontes (canal e fonte) e os apelidos de campanha que levam um
 * valor de utm_source a uma fonte.
 */
export function TrackingPageClient({
  sources,
  unknowns,
  aliases,
}: {
  sources: Source[];
  unknowns: Unknown[];
  aliases: Alias[];
}) {
  const [aba, setAba] = useState<Aba>(unknowns.length > 0 ? "unknowns" : "sources");

  return (
    <>
      <PageHeader
        title="Origens"
        description="Canais e fontes dos leads, apelidos de campanha e leads com origem não reconhecida."
      />

      <Tabs value={aba} onValueChange={(v) => setAba(v as Aba)} className="gap-4">
        <TabsList variant="line">
          <TabsTrigger value="unknowns">
            Origem não reconhecida
            {unknowns.length > 0 && <Badge variant="danger">{unknowns.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="sources">Fontes ({sources.length})</TabsTrigger>
          <TabsTrigger value="aliases">Apelidos ({aliases.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="unknowns">
          <UnknownsTab unknowns={unknowns} sources={sources} />
        </TabsContent>
        <TabsContent value="sources">
          <SourcesTab sources={sources} />
        </TabsContent>
        <TabsContent value="aliases">
          <AliasesTab aliases={aliases} sources={sources} />
        </TabsContent>
      </Tabs>
    </>
  );
}

// ============================================================================
// Leads com origem não reconhecida
// ============================================================================
function UnknownsTab({
  unknowns,
  sources,
}: {
  unknowns: Unknown[];
  sources: Source[];
}) {
  if (unknowns.length === 0) {
    return (
      <EmptyState
        title="Nenhum lead com origem não reconhecida"
        description="Todos os leads chegaram com a origem identificada."
      />
    );
  }

  return (
    <div className="space-y-3">
      <Alert variant="warning">
        <AlertTitle>
          {unknowns.length} lead{unknowns.length === 1 ? "" : "s"} com origem não reconhecida
        </AlertTitle>
        <AlertDescription>
          Estes leads chegaram com uma origem que o sistema não conhece. Escolha a fonte certa
          para cada um: o sistema passa a reconhecer essa origem nos próximos leads.
        </AlertDescription>
      </Alert>

      <div className="space-y-2">
        {unknowns.map((u) => (
          <UnknownItem key={u.id} unknown={u} sources={sources} />
        ))}
      </div>
    </div>
  );
}

function UnknownItem({ unknown, sources }: { unknown: Unknown; sources: Source[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [resolution, setResolution] = useState<string>("");
  const [pending, setPending] = useState(false);

  async function resolve() {
    if (!resolution) {
      toast.error("Escolha a fonte para resolver.");
      return;
    }
    setPending(true);
    const res = await fetch(`/api/configuracoes/tracking/unknowns/${unknown.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ resolvedToSource: resolution }),
    });
    setPending(false);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(mensagemDeErro(json, "resolver a origem"));
      return;
    }
    toast.success(`Origem resolvida como "${resolution}".`);
    startTransition(() => router.refresh());
  }

  return (
    <div className="space-y-3 rounded-lg border border-line bg-card p-3">
      <div className="min-w-0 space-y-0.5">
        {unknown.leadId && (
          <Link
            href={`/leads/${unknown.leadId}`}
            className="text-sm font-medium text-text-link hover:underline"
          >
            {unknown.leadNome ?? "Lead sem nome"}
          </Link>
        )}
        <p className="text-xs text-fg-tertiary">Chegou {tempoRelativo(unknown.createdAt)}</p>
      </div>

      <dl className="grid grid-cols-1 gap-y-1 text-xs sm:grid-cols-[130px_minmax(0,1fr)] sm:gap-y-0.5">
        {unknown.rawUtmSource && <Dado rotulo="UTM source" valor={unknown.rawUtmSource} />}
        {unknown.rawUtmMedium && <Dado rotulo="UTM medium" valor={unknown.rawUtmMedium} />}
        {unknown.rawUtmCampaign && <Dado rotulo="UTM campaign" valor={unknown.rawUtmCampaign} />}
        {unknown.rawReferrer && <Dado rotulo="Página de origem" valor={unknown.rawReferrer} />}
        {unknown.rawOrigem && <Dado rotulo="Origem informada" valor={unknown.rawOrigem} />}
        {unknown.rawClickIds &&
          Object.entries(unknown.rawClickIds)
            .filter(([, v]) => Boolean(v))
            .slice(0, 3)
            .map(([k, v]) => <Dado key={k} rotulo={k} valor={String(v).slice(0, 30)} />)}
      </dl>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1">
          <p className="text-xs font-medium text-fg-secondary">Resolver como a fonte:</p>
          <Select value={resolution} onValueChange={(v) => setResolution(v ?? "")}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Escolha a fonte">
                {(v: unknown) =>
                  typeof v === "string" && v
                    ? (sources.find((s) => s.source === v)?.displayName ?? v)
                    : null
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sources
                .filter((s) => s.ativo)
                .map((s) => (
                  <SelectItem key={s.source} value={s.source}>
                    <span className="inline-flex items-center gap-2">
                      <span className="text-fg-tertiary">{s.channel}</span>
                      {s.displayName}
                    </span>
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={resolve} disabled={!resolution || pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          Resolver
        </Button>
      </div>
    </div>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <>
      <dt className="text-fg-secondary">{rotulo}</dt>
      <dd className="min-w-0 truncate text-fg-primary" title={valor}>
        {valor}
      </dd>
    </>
  );
}

// ============================================================================
// Fontes: catálogo por canal + liga/desliga
// ============================================================================
function SourcesTab({ sources }: { sources: Source[] }) {
  // Agrupa por canal para leitura.
  const porCanal = sources.reduce<Record<string, Source[]>>((acc, s) => {
    if (!acc[s.channel]) acc[s.channel] = [];
    acc[s.channel]!.push(s);
    return acc;
  }, {});

  if (sources.length === 0) {
    return <EmptyState title="Nenhuma fonte cadastrada" />;
  }

  return (
    <div className="space-y-5">
      {Object.entries(porCanal).map(([canal, itens]) => (
        <section key={canal}>
          <h2 className="mb-2 text-2xs font-medium uppercase tracking-wider text-fg-tertiary">
            {canal}
          </h2>
          <div className="overflow-hidden rounded-xl border border-line bg-card">
            {itens.map((s) => (
              <SourceRow key={s.source} source={s} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function SourceRow({ source }: { source: Source }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [pending, setPending] = useState(false);

  async function toggleAtivo() {
    setPending(true);
    const res = await fetch(
      `/api/configuracoes/tracking/sources/${encodeURIComponent(source.source)}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ativo: !source.ativo }),
      },
    );
    setPending(false);
    if (!res.ok) {
      toast.error(naoFoiPossivel("atualizar a fonte"));
      return;
    }
    toast.success(`${source.displayName} ${source.ativo ? "desativada" : "ativada"}.`);
    startTransition(() => router.refresh());
  }

  return (
    <div
      className={
        "flex items-center justify-between gap-3 border-b border-line-subtle px-3 py-2 last:border-b-0 " +
        (source.ativo ? "" : "opacity-60")
      }
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {source.color && (
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: `#${source.color}` }}
            />
          )}
          <p className="text-sm font-medium text-fg-primary">{source.displayName}</p>
          {source.paid && <Badge variant="outline">Pago</Badge>}
        </div>
        <p className="text-xs text-fg-tertiary">
          {source.leadCount} lead{source.leadCount === 1 ? "" : "s"}
        </p>
      </div>
      <Switch
        checked={source.ativo}
        onCheckedChange={() => void toggleAtivo()}
        disabled={pending}
        aria-label={source.ativo ? `Desativar ${source.displayName}` : `Ativar ${source.displayName}`}
      />
    </div>
  );
}

// ============================================================================
// Apelidos: valor de utm_source -> fonte
// ============================================================================
function AliasesTab({ aliases, sources }: { aliases: Alias[]; sources: Source[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [newAlias, setNewAlias] = useState("");
  const [newSource, setNewSource] = useState("");
  const [pending, setPending] = useState(false);

  async function addAlias() {
    if (!newAlias.trim() || !newSource) {
      toast.error("Informe o apelido e a fonte.");
      return;
    }
    setPending(true);
    const res = await fetch("/api/configuracoes/tracking/aliases", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        alias: newAlias.trim().toLowerCase(),
        source: newSource,
      }),
    });
    setPending(false);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(mensagemDeErro(json, "criar o apelido"));
      return;
    }
    toast.success("Apelido criado.");
    setNewAlias("");
    setNewSource("");
    startTransition(() => router.refresh());
  }

  // Agrupa apelidos por fonte para leitura.
  const porFonte = aliases.reduce<Record<string, string[]>>((acc, a) => {
    if (!acc[a.source]) acc[a.source] = [];
    acc[a.source]!.push(a.alias);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-fg-primary">Novo apelido</h2>
        <p className="mb-3 mt-1 text-sm text-fg-secondary">
          Liga um valor de <code>utm_source</code>, em minúsculas, a uma fonte. Por exemplo,{" "}
          <code>tiktokshop</code> vira TikTok.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={newAlias}
            onChange={(e) => setNewAlias(e.target.value.toLowerCase())}
            placeholder="Apelido, em minúsculas"
            aria-label="Apelido"
            className="flex-1"
          />
          <Select value={newSource} onValueChange={(v) => setNewSource(v ?? "")}>
            <SelectTrigger className="flex-1" aria-label="Fonte">
              <SelectValue placeholder="Escolha a fonte">
                {(v: unknown) =>
                  typeof v === "string" && v
                    ? (sources.find((s) => s.source === v)?.displayName ?? v)
                    : null
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sources
                .filter((s) => s.ativo)
                .map((s) => (
                  <SelectItem key={s.source} value={s.source}>
                    {s.displayName}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Button onClick={addAlias} disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            Adicionar
          </Button>
        </div>
      </div>

      {aliases.length === 0 ? (
        <EmptyState size="section" title="Nenhum apelido cadastrado." />
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          {Object.entries(porFonte)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([source, itens]) => (
              <div
                key={source}
                className="flex flex-col gap-2 border-b border-line-subtle px-3 py-2.5 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="text-sm font-medium text-fg-primary">{source}</p>
                <div className="flex flex-wrap gap-1">
                  {itens.map((alias) => (
                    <AliasChip key={alias} alias={alias} />
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function AliasChip({ alias }: { alias: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    const res = await fetch(
      `/api/configuracoes/tracking/aliases/${encodeURIComponent(alias)}`,
      { method: "DELETE" },
    );
    setPending(false);
    if (!res.ok) {
      toast.error(naoFoiPossivel("remover o apelido"));
      return;
    }
    toast.success(`Apelido "${alias}" removido.`);
    startTransition(() => router.refresh());
  }

  return (
    <button
      type="button"
      onClick={remove}
      disabled={pending}
      className="inline-flex h-6 items-center gap-1 rounded-md bg-muted px-2 text-xs text-fg-secondary hover:bg-danger-bg hover:text-danger-fg disabled:opacity-50"
      title="Remover este apelido"
      aria-label={`Remover o apelido ${alias}`}
    >
      {alias}
      {pending ? <Loader2 className="size-3 animate-spin" /> : <X className="size-3" />}
    </button>
  );
}
