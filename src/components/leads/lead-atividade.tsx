"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { type Anotacao, AnotacoesFixas } from "./lead-anotacoes";
import { useFichaAbas } from "./lead-ficha-abas";
import { FluxoAtividade, type Interacao } from "./lead-timeline";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  type CanalContato,
  type FiltroAtividade,
  ehMensagemDaConversa,
  montarFluxo,
  tipoDoCanal,
} from "@/lib/leads/atividade";
import type { RotulosTimeline } from "@/lib/leads/timeline-texto";
import { useAnotacoesRealtime } from "@/lib/realtime/use-anotacoes-realtime";
import { useInteracoesRealtime } from "@/lib/realtime/use-interacoes-realtime";
import { cn } from "@/lib/utils";

const CANAIS: { valor: CanalContato; rotulo: string }[] = [
  { valor: "whatsapp", rotulo: "WhatsApp" },
  { valor: "ligacao", rotulo: "Ligação" },
  { valor: "reuniao", rotulo: "Reunião" },
  { valor: "outro", rotulo: "Outro" },
];

const FILTROS: { valor: FiltroAtividade; rotulo: string }[] = [
  { valor: "tudo", rotulo: "Tudo" },
  { valor: "contatos", rotulo: "Contatos" },
  { valor: "anotacoes", rotulo: "Anotações" },
];

const ANOTACOES_FIXAS = 3;
const MAX_CONTEUDO = 10_000;

type Props = {
  leadId: string;
  initialInteracoes: Interacao[];
  /** Pode registrar contato e salvar anotação. */
  canCreate: boolean;
  /** Quando a primeira página veio cheia, há mais antigas para carregar. */
  mayHaveMore: boolean;
  pageSize?: number;
  /** Nomes de status e de usuários, para o texto dos eventos do sistema. */
  rotulos: RotulosTimeline;
  initialAnotacoes: Anotacao[];
  canEditAnotacao: boolean;
  canDeleteAnotacao: boolean;
  /** Mensagens da Heloísa com o cliente (viram um item só). */
  conversa: { total: number; ultimaEm: string | null } | null;
  /** Nome de quem está logado, para mostrar o registro na hora. */
  usuarioNome: string;
  usuarioId: string;
};

/**
 * Aba Atividade (plano de design, 2.4.3): compositor, filtro e o fluxo em três
 * pesos — anotações fixas, contatos e eventos do sistema. A conversa da Heloísa
 * é um item só, que leva à aba Conversa.
 */
export function LeadAtividade({
  leadId,
  initialInteracoes,
  canCreate,
  mayHaveMore,
  pageSize = 30,
  rotulos,
  initialAnotacoes,
  canEditAnotacao,
  canDeleteAnotacao,
  conversa,
  usuarioNome,
  usuarioId,
}: Props) {
  const router = useRouter();
  const { irPara } = useFichaAbas();
  const [, startTransition] = useTransition();

  const [extras, setExtras] = useState<Interacao[]>([]);
  const [older, setOlder] = useState<Interacao[]>([]);
  const [hasMore, setHasMore] = useState(mayHaveMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());
  const [novasDaConversa, setNovasDaConversa] = useState(0);
  const [anotacoes, setAnotacoes] = useState<Anotacao[]>(initialAnotacoes);

  const [filtro, setFiltro] = useState<FiltroAtividade>("tudo");
  const [canal, setCanal] = useState<CanalContato>("whatsapp");
  const [conteudo, setConteudo] = useState("");
  const [atendida, setAtendida] = useState(false);
  const [pending, setPending] = useState<"contato" | "anotacao" | null>(null);

  // ── Tempo real ────────────────────────────────────────────────────────────
  const aoNovaInteracao = useCallback((row: Record<string, unknown>) => {
    const novo: Interacao = {
      id: String(row.id),
      tipo: String(row.tipo),
      conteudo: (row.conteudo as string | null) ?? null,
      metadata: row.metadata,
      criadoEm: String(row.criado_em ?? new Date().toISOString()),
      autorId: (row.autor_id as string | null) ?? null,
      autorNome: null, // o tempo real não traz o JOIN; o mapa de nomes completa
    };
    if (ehMensagemDaConversa(novo)) {
      setNovasDaConversa((n) => n + 1);
      return;
    }
    setExtras((prev) => (prev.some((p) => p.id === novo.id) ? prev : [novo, ...prev]));
    setFlashIds((prev) => new Set(prev).add(novo.id));
    setTimeout(() => {
      setFlashIds((prev) => {
        const next = new Set(prev);
        next.delete(novo.id);
        return next;
      });
    }, 1600);
  }, []);
  useInteracoesRealtime(leadId, aoNovaInteracao);

  const aoMudarAnotacao = useCallback(
    (event: "INSERT" | "UPDATE" | "DELETE", row: Record<string, unknown>) => {
      if (event === "DELETE") {
        const id = String(row.id);
        setAnotacoes((prev) => prev.filter((a) => a.id !== id));
        return;
      }
      const next: Anotacao = {
        id: String(row.id),
        titulo: (row.titulo as string | null) ?? null,
        conteudo: String(row.conteudo ?? ""),
        autorId: (row.autor_id as string | null) ?? null,
        autorNome: null, // o tempo real não traz o JOIN
        editadoEm: (row.editado_em as string | null) ?? null,
        editadoPor: (row.editado_por as string | null) ?? null,
        createdAt: String(row.created_at ?? new Date().toISOString()),
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
      };
      if (event === "INSERT") {
        setAnotacoes((prev) => (prev.some((a) => a.id === next.id) ? prev : [next, ...prev]));
      } else {
        // Preserva o nome do autor que veio do JOIN inicial.
        setAnotacoes((prev) =>
          prev.map((a) => (a.id === next.id ? { ...next, autorNome: a.autorNome } : a)),
        );
      }
    },
    [],
  );
  useAnotacoesRealtime(leadId, aoMudarAnotacao);

  // ── Dados derivados ───────────────────────────────────────────────────────
  const interacoes = useMemo(() => {
    const vistos = new Set<string>();
    const out: Interacao[] = [];
    // extras (mais novos) → primeira página → páginas mais antigas
    for (const i of [...extras, ...initialInteracoes, ...older]) {
      if (vistos.has(i.id)) continue;
      vistos.add(i.id);
      out.push(i);
    }
    return out;
  }, [initialInteracoes, extras, older]);

  const conversaTotal = (conversa?.total ?? 0) + novasDaConversa;
  const conversaFluxo = useMemo(
    () =>
      conversaTotal > 0
        ? { total: conversaTotal, ultimaEm: conversa?.ultimaEm ?? new Date().toISOString() }
        : null,
    [conversaTotal, conversa?.ultimaEm],
  );

  const blocos = useMemo(
    () =>
      filtro === "anotacoes"
        ? []
        : montarFluxo(interacoes, {
            rotulos,
            agora: new Date(),
            conversa: conversaFluxo,
            filtro,
          }),
    [interacoes, rotulos, conversaFluxo, filtro],
  );

  const anotacoesOrdenadas = useMemo(
    () =>
      [...anotacoes].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [anotacoes],
  );

  // ── Ações ─────────────────────────────────────────────────────────────────
  async function registrarContato() {
    const tipo = tipoDoCanal(canal);
    setPending("contato");
    const res = await fetch(`/api/leads/${leadId}/interacoes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // Texto é OPCIONAL: registrar o contato só para marcar a data é um fluxo
      // válido (consultor que fala pelo WhatsApp próprio, fora do bot).
      body: JSON.stringify({
        tipo,
        conteudo: conteudo.trim() || null,
        ...(tipo === "ligacao" ? { metadata: { atendida } } : {}),
      }),
    });
    setPending(null);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error("Não foi possível registrar o contato.", {
        description: typeof json.error === "string" ? json.error : "Tente de novo.",
      });
      return;
    }
    const json = (await res.json().catch(() => ({}))) as { data?: Record<string, unknown> };
    if (json.data?.id) {
      const criado: Interacao = {
        id: String(json.data.id),
        tipo,
        conteudo: conteudo.trim() || null,
        metadata: json.data.metadata ?? null,
        criadoEm: String(json.data.criadoEm ?? new Date().toISOString()),
        autorId: usuarioId,
        autorNome: usuarioNome,
      };
      setExtras((prev) => (prev.some((p) => p.id === criado.id) ? prev : [criado, ...prev]));
    }
    toast.success("Contato registrado.");
    setConteudo("");
    setAtendida(false);
    // O Próximo passo e o "último contato" do cabeçalho dependem disto.
    startTransition(() => router.refresh());
  }

  async function salvarAnotacao() {
    const texto = conteudo.trim();
    if (!texto) return;
    if (texto.length > MAX_CONTEUDO) {
      toast.error(`O limite é de ${MAX_CONTEUDO.toLocaleString("pt-BR")} caracteres.`);
      return;
    }
    setPending("anotacao");
    const res = await fetch(`/api/leads/${leadId}/anotacoes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ titulo: null, conteudo: texto }),
    });
    setPending(null);
    if (!res.ok) {
      toast.error("Não foi possível salvar a anotação. Tente de novo.");
      return;
    }
    const json = (await res.json().catch(() => ({}))) as { data?: Record<string, unknown> };
    if (json.data?.id) {
      const agora = new Date().toISOString();
      const criada: Anotacao = {
        id: String(json.data.id),
        titulo: null,
        conteudo: texto,
        autorId: usuarioId,
        autorNome: usuarioNome,
        editadoEm: null,
        editadoPor: null,
        createdAt: String(json.data.createdAt ?? agora),
        updatedAt: String(json.data.updatedAt ?? agora),
      };
      setAnotacoes((prev) => (prev.some((a) => a.id === criada.id) ? prev : [criada, ...prev]));
    }
    toast.success("Anotação salva.");
    setConteudo("");
  }

  async function carregarMais() {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    // Cursor: a interação mais antiga carregada até agora.
    const maisAntiga = [...interacoes].sort(
      (a, b) => new Date(a.criadoEm).getTime() - new Date(b.criadoEm).getTime(),
    )[0];
    const url = new URL(`/api/leads/${leadId}/interacoes`, window.location.origin);
    if (maisAntiga) url.searchParams.set("before", String(maisAntiga.criadoEm));
    url.searchParams.set("limit", String(pageSize));
    try {
      const res = await fetch(url.toString());
      if (!res.ok) {
        toast.error("Não foi possível carregar mais. Tente de novo.");
        return;
      }
      const json = (await res.json()) as { data: Interacao[]; hasMore: boolean };
      setOlder((prev) => [...prev, ...json.data]);
      setHasMore(json.hasMore);
    } catch {
      toast.error("Não foi possível carregar mais. Confira a conexão e tente de novo.");
    } finally {
      setLoadingMore(false);
    }
  }

  const vazio = blocos.length === 0 && (filtro === "contatos" || anotacoesOrdenadas.length === 0);
  const ocupado = pending !== null;

  return (
    <div className="space-y-4">
      {canCreate && (
        <div className="rounded-lg border border-line-strong bg-raised focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
          <Textarea
            data-atalho="contato"
            aria-label="O que aconteceu? (opcional)"
            placeholder="O que aconteceu? (opcional)"
            value={conteudo}
            onChange={(e) => setConteudo(e.currentTarget.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                if (!ocupado) void registrarContato();
              }
            }}
            disabled={ocupado}
            rows={2}
            className="min-h-[60px] resize-none border-0 bg-transparent px-3 pt-2.5 pb-1 shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
            <Select value={canal} onValueChange={(v) => setCanal((v ?? "whatsapp") as CanalContato)}>
              <SelectTrigger size="sm" className="w-[120px]" aria-label="Canal do contato">
                <SelectValue>
                  {(v: unknown) => CANAIS.find((c) => c.valor === v)?.rotulo ?? "WhatsApp"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {CANAIS.map((c) => (
                  <SelectItem key={c.valor} value={c.valor}>
                    {c.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {canal === "ligacao" && (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={atendida} onCheckedChange={(v) => setAtendida(v === true)} disabled={ocupado} />
                Cliente atendeu
              </label>
            )}
            <div className="ml-auto flex items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void salvarAnotacao()}
                disabled={ocupado || !conteudo.trim()}
              >
                {pending === "anotacao" && <Loader2 className="animate-spin" />}
                Salvar anotação
              </Button>
              <Button size="sm" variant="tonal" onClick={() => void registrarContato()} disabled={ocupado}>
                {pending === "contato" && <Loader2 className="animate-spin" />}
                Registrar contato
                <kbd className="ml-1 hidden rounded-sm bg-primary-soft-hover px-1 text-2xs font-medium md:inline">
                  ⌘↵
                </kbd>
              </Button>
            </div>
          </div>
        </div>
      )}

      <div role="group" aria-label="Filtrar a atividade" className="inline-flex h-7 rounded-lg bg-muted p-0.5">
        {FILTROS.map((f) => (
          <button
            key={f.valor}
            type="button"
            aria-pressed={filtro === f.valor}
            onClick={() => setFiltro(f.valor)}
            className={cn(
              "rounded-md px-3 text-xs font-medium text-fg-secondary transition-colors hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-ring/50",
              filtro === f.valor && "bg-raised text-fg-primary shadow-elev-sm",
            )}
          >
            {f.rotulo}
          </button>
        ))}
      </div>

      {filtro !== "contatos" && (
        <AnotacoesFixas
          leadId={leadId}
          anotacoes={anotacoesOrdenadas}
          canEdit={canEditAnotacao}
          canDelete={canDeleteAnotacao}
          limite={filtro === "tudo" ? ANOTACOES_FIXAS : undefined}
          onChange={setAnotacoes}
        />
      )}

      {filtro !== "anotacoes" && (
        <FluxoAtividade
          blocos={blocos}
          rotulos={rotulos}
          flashIds={flashIds}
          aoVerConversa={() => irPara("conversa")}
        />
      )}

      {vazio && (
        <p className="py-6 text-center text-sm text-fg-secondary">
          {filtro === "anotacoes"
            ? "Nenhuma anotação ainda."
            : "Nada registrado ainda. Use o campo acima para registrar um contato ou salvar uma anotação."}
        </p>
      )}

      {hasMore && filtro !== "anotacoes" && (
        <div className="flex justify-center pt-1">
          <Button variant="outline" size="sm" onClick={() => void carregarMais()} disabled={loadingMore}>
            {loadingMore && <Loader2 className="animate-spin" />}
            Carregar mais antigas
          </Button>
        </div>
      )}
    </div>
  );
}
