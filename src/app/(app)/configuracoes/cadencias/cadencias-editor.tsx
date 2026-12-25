"use client";

import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { STATUS_LEAD_LABEL } from "@/lib/constants";
import { nomeDaMensagem, situacaoDaMensagem, SITUACOES } from "@/lib/mensagens/catalogo";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";
import { PRODUTO_LABEL, PRODUTO_LABEL_CURTO, PRODUTOS_ATIVOS, type Produto } from "@/lib/produtos";
import { statusRotulo } from "@/lib/status/visual";

// Editor das cadências (Admin). Um bloco por etapa; linhas de passo editáveis
// (título, dias após o anterior, tipo, mensagem pronta, frase de energia).
// Regras duras validadas no servidor: último passo = decisão; mensagem exige
// uma mensagem pronta. Na ligação e na decisão ela é opcional: a que vai quando
// o cliente não atende, e a de despedida.

type Passo = {
  titulo: string;
  deltaDias: number;
  tipo: "mensagem" | "ligacao" | "decisao";
  templateId: string | null;
  energia: string | null;
};

type Cadencia = {
  id: string;
  statusKey: string;
  passos: Passo[];
  ativa: boolean;
};

type TemplateOpt = { id: string; nome: string; statusAplicavel: string[] | null };

/** O papel da mensagem em cada tipo de passo. */
const ESCOLHA_DA_MENSAGEM: Record<Passo["tipo"], string> = {
  mensagem: "Mensagem pronta…",
  ligacao: "Se não atender… (opcional)",
  decisao: "Despedida… (opcional)",
};

const CAMPO_NATIVO =
  "h-8 rounded-lg border border-line-strong bg-raised px-2 text-sm text-fg-primary outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-40";

export function CadenciasEditor() {
  const [cadencias, setCadencias] = useState<Cadencia[] | null>(null);
  const [templates, setTemplates] = useState<TemplateOpt[]>([]);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [produto, setProduto] = useState<Produto>("CGI");
  const [recarga, setRecarga] = useState(0);
  const [copiando, setCopiando] = useState(false);
  const statuses = useStatusConfig();
  const nomeEtapa = (key: string) => statusRotulo(key, statuses, STATUS_LEAD_LABEL);

  useEffect(() => {
    let vivo = true;
    void fetch(`/api/configuracoes/cadencias?produto=${produto}`)
      .then((r) => r.json())
      .then((json: { cadencias?: Cadencia[]; templates?: TemplateOpt[] }) => {
        if (!vivo) return;
        setCadencias(json.cadencias ?? []);
        setTemplates(json.templates ?? []);
      })
      .catch(() => toast.error(naoFoiPossivel("carregar as cadências", "Atualize a página.")));
    return () => {
      vivo = false;
    };
  }, [produto, recarga]);

  const seletor = (
    <Tabs
      value={produto}
      onValueChange={(v) => {
        const novo = v as Produto;
        if (novo === produto) return;
        setCadencias(null);
        setProduto(novo);
      }}
    >
      <TabsList aria-label="Produto">
        {PRODUTOS_ATIVOS.map((p) => (
          <TabsTrigger key={p} value={p}>
            <span className="sm:hidden">{PRODUTO_LABEL_CURTO[p]}</span>
            <span className="max-sm:hidden">{PRODUTO_LABEL[p]}</span>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );

  if (!cadencias) {
    return (
      <div className="space-y-4">
        {seletor}
        <div className="rounded-xl border border-line bg-card p-8 text-center">
          <Loader2 className="mx-auto size-5 animate-spin text-fg-tertiary" />
        </div>
      </div>
    );
  }

  async function copiarDoCgi() {
    setCopiando(true);
    const res = await fetch("/api/configuracoes/cadencias", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ produto }),
    });
    setCopiando(false);
    if (!res.ok) return void toast.error(naoFoiPossivel("copiar as etapas"));
    toast.success("Etapas copiadas. Escolha as mensagens prontas e ligue cada cadência.");
    setCadencias(null);
    setRecarga((n) => n + 1);
  }

  function mudar(statusKey: string, fn: (c: Cadencia) => Cadencia) {
    setCadencias((prev) => prev!.map((c) => (c.statusKey === statusKey ? fn(c) : c)));
  }

  async function salvar(c: Cadencia) {
    setSalvando(c.statusKey);
    const res = await fetch("/api/configuracoes/cadencias", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ statusKey: c.statusKey, produto, passos: c.passos, ativa: c.ativa }),
    });
    setSalvando(null);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(mensagemDeErro(json, "salvar a cadência"));
      return;
    }
    toast.success(`Cadência de "${nomeEtapa(c.statusKey)}" salva. Já está valendo.`);
  }

  return (
    <div className="space-y-4">
      {seletor}
      {cadencias.length === 0 && (
        <div className="space-y-3 rounded-xl border border-line bg-card p-6">
          <p className="text-sm text-fg-secondary">
            {PRODUTO_LABEL[produto]} ainda não tem cadências. Enquanto não tiver, os leads
            desse produto não entram na fila de acompanhamento da Minha mesa. Você pode começar
            copiando as etapas do CGI (dias e tipos de passo); as mensagens prontas
            ficam em branco para você escolher as do produto.
          </p>
          <Button size="sm" onClick={() => void copiarDoCgi()} disabled={copiando}>
            {copiando && <Loader2 className="size-4 animate-spin" />}
            Copiar etapas do CGI
          </Button>
        </div>
      )}
      {cadencias.map((c) => {
        // Dia acumulado (D+N) pra leitura fácil.
        let acumulado = 0;
        return (
          <Card key={c.statusKey}>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">{nomeEtapa(c.statusKey)}</CardTitle>
                <Badge variant={c.ativa ? "success" : "neutral"}>
                  {c.ativa ? "Ativa" : "Desligada"}
                </Badge>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-fg-secondary">
                  <Switch
                    checked={c.ativa}
                    onCheckedChange={(v) => mudar(c.statusKey, (x) => ({ ...x, ativa: v === true }))}
                  />
                  Ativa
                </label>
                <Button size="sm" variant="outline" onClick={() => void salvar(c)} disabled={salvando === c.statusKey}>
                  {salvando === c.statusKey ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  Salvar
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {c.passos.map((p, i) => {
                acumulado += p.deltaDias;
                const dia = acumulado;
                return (
                  <div
                    key={i}
                    className="grid grid-cols-2 items-center gap-2 rounded-lg border border-line-subtle p-2 md:grid-cols-[4.25rem_minmax(0,1.2fr)_5.5rem_6.75rem_minmax(0,1fr)_minmax(0,1fr)_2rem]"
                  >
                    <span className="text-xs tabular-nums text-fg-secondary">
                      {i + 1}
                      <span className="ml-1 text-2xs text-fg-tertiary">(dia {dia})</span>
                    </span>
                    <Input
                      value={p.titulo}
                      onChange={(e) =>
                        mudar(c.statusKey, (x) => atualizaPasso(x, i, { titulo: e.target.value }))
                      }
                      className="h-8 text-sm"
                      placeholder="Título do passo"
                    />
                    <label className="flex items-center gap-1 text-xs text-fg-secondary">
                      +
                      <Input
                        type="number"
                        min={0}
                        max={60}
                        value={p.deltaDias}
                        onChange={(e) =>
                          mudar(c.statusKey, (x) =>
                            atualizaPasso(x, i, { deltaDias: Math.max(0, Number(e.target.value) || 0) }),
                          )
                        }
                        className="h-8 w-14 text-sm"
                      />
                      d
                    </label>
                    <select
                      value={p.tipo}
                      onChange={(e) =>
                        mudar(c.statusKey, (x) =>
                          atualizaPasso(x, i, { tipo: e.target.value as Passo["tipo"] }),
                        )
                      }
                      aria-label="Tipo do passo"
                      className={CAMPO_NATIVO}
                    >
                      <option value="mensagem">Mensagem</option>
                      <option value="ligacao">Ligação</option>
                      <option value="decisao">Decisão</option>
                    </select>
                    <select
                      value={p.templateId ?? ""}
                      onChange={(e) =>
                        mudar(c.statusKey, (x) =>
                          atualizaPasso(x, i, { templateId: e.target.value || null }),
                        )
                      }
                      aria-label={ESCOLHA_DA_MENSAGEM[p.tipo].replace("…", "")}
                      className={CAMPO_NATIVO}
                    >
                      <option value="">{ESCOLHA_DA_MENSAGEM[p.tipo]}</option>
                      {p.templateId && !templates.some((t) => t.id === p.templateId) && (
                        <option value={p.templateId}>Mensagem desativada</option>
                      )}
                      {SITUACOES.map((s) => {
                        const doGrupo = templates.filter((t) => situacaoDaMensagem(t) === s.id);
                        return doGrupo.length === 0 ? null : (
                          <optgroup key={s.id} label={s.nome}>
                            {doGrupo.map((t) => (
                              <option key={t.id} value={t.id}>
                                {nomeDaMensagem(t.nome)}
                              </option>
                            ))}
                          </optgroup>
                        );
                      })}
                    </select>
                    <Input
                      value={p.energia ?? ""}
                      onChange={(e) =>
                        mudar(c.statusKey, (x) =>
                          atualizaPasso(x, i, { energia: e.target.value || null }),
                        )
                      }
                      className="h-8 text-sm"
                      placeholder="Frase de energia (opcional)"
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      onClick={() =>
                        mudar(c.statusKey, (x) => ({
                          ...x,
                          passos: x.passos.filter((_, j) => j !== i),
                        }))
                      }
                      disabled={c.passos.length <= 1}
                      title="Remover passo"
                      aria-label={`Remover o passo ${i + 1}`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                );
              })}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  mudar(c.statusKey, (x) => ({
                    ...x,
                    passos: [
                      ...x.passos.slice(0, -1),
                      {
                        titulo: "Novo passo",
                        deltaDias: 2,
                        tipo: "mensagem" as const,
                        templateId: null,
                        energia: null,
                      },
                      x.passos[x.passos.length - 1]!,
                    ],
                  }))
                }
              >
                <Plus className="size-4" />
                Adicionar passo antes da decisão
              </Button>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function atualizaPasso(c: Cadencia, i: number, patch: Partial<Passo>): Cadencia {
  return { ...c, passos: c.passos.map((p, j) => (j === i ? { ...p, ...patch } : p)) };
}
