"use client";

import { ClipboardCheck, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DadosExtraidos, Indicador, ResultadoPreAnalise, Semaforo } from "@/lib/pre-analise/politica";

// Pré-análise de crédito (só CRM — nunca vai pro cliente). A IA lê a
// documentação essencial; o semáforo vem da política em código
// (src/lib/pre-analise/politica.ts). Todo dado aqui é leitura da IA: o
// consultor confere nos documentos antes de usar.

export type PreAnaliseView = {
  semaforo: Semaforo;
  resultado: ResultadoPreAnalise;
  dados: DadosExtraidos;
  arquivos: number;
  origem: "automatica" | "manual";
  geradaEm: string;
};

type Props = {
  leadId: string;
  preAnalise: PreAnaliseView | null;
  docsFaltando: string[];
  temDocumentos: boolean;
};

const SEMAFORO: Record<Semaforo, { rotulo: string; classe: string }> = {
  vermelho: { rotulo: "Impeditivo", classe: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30" },
  amarelo: { rotulo: "Com alertas", classe: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30" },
  verde: { rotulo: "Sem pontos", classe: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" },
};

const COR_NIVEL: Record<Indicador["nivel"], string> = {
  impeditivo: "bg-rose-500",
  alerta: "bg-amber-500",
  ok: "bg-emerald-500",
  sem_dado: "bg-muted-foreground/40",
};

const brl = (v: number) =>
  v > 0
    ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v)
    : "—";

const dataBr = (iso: string) => {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
};

function Lista({ titulo, itens, cor }: { titulo: string; itens: string[]; cor: string }) {
  if (!itens.length) return null;
  return (
    <div className="space-y-1">
      <p className={`text-[11px] font-semibold uppercase tracking-wide ${cor}`}>{titulo}</p>
      <ul className="space-y-1 text-sm">
        {itens.map((t, i) => (
          <li key={i} className="leading-snug">
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LeadPreAnaliseCard({ leadId, preAnalise, docsFaltando, temDocumentos }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function gerar() {
    startTransition(async () => {
      const resp = await fetch(`/api/leads/${leadId}/pre-analise`, { method: "POST" });
      const body = (await resp.json().catch(() => ({}))) as { error?: string };
      if (!resp.ok) {
        toast.error(body.error ?? "Não foi possível gerar a pré-análise.");
        return;
      }
      toast.success("Pré-análise atualizada.");
      router.refresh();
    });
  }

  const p = preAnalise;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardCheck className="size-4" aria-hidden />
          Pré-análise de crédito
          {p && (
            <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${SEMAFORO[p.semaforo].classe}`}>
              {SEMAFORO[p.semaforo].rotulo}
            </span>
          )}
        </CardTitle>
        <Button size="sm" variant="outline" onClick={gerar} disabled={pending || !temDocumentos}>
          {pending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          {p ? "Refazer" : "Gerar"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {docsFaltando.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Documentação essencial incompleta — falta: {docsFaltando.join("; ")}.
          </p>
        )}

        {!p ? (
          <p className="text-sm text-muted-foreground">
            {temDocumentos
              ? "Ainda não gerada. Ela sai sozinha quando a documentação essencial fica completa — ou gere agora com o que já chegou."
              : "Sem documentos no lead ainda."}
          </p>
        ) : (
          <>
            <Lista titulo="Impeditivos" itens={p.resultado.impeditivos} cor="text-rose-600 dark:text-rose-400" />
            <Lista titulo="Alertas" itens={p.resultado.alertas} cor="text-amber-700 dark:text-amber-400" />
            <Lista titulo="Conferir" itens={p.resultado.conferir} cor="text-muted-foreground" />

            <div className="grid gap-2 sm:grid-cols-2">
              {p.resultado.indicadores.map((i) => (
                <div key={i.chave} className="rounded-lg border px-3 py-2">
                  <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <span className={`size-1.5 rounded-full ${COR_NIVEL[i.nivel]}`} aria-hidden />
                    {i.rotulo}
                  </div>
                  <div className="text-sm font-medium tabular-nums">{i.valor}</div>
                  {i.nota && <div className="text-xs text-muted-foreground">{i.nota}</div>}
                </div>
              ))}
            </div>

            <details className="rounded-lg border px-3 py-2 text-sm">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                Dados lidos dos documentos
              </summary>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Matrícula</dt>
                <dd>
                  {p.dados.matricula.lida
                    ? `nº ${p.dados.matricula.numero || "—"} · ${p.dados.matricula.cartorio || "cartório —"} · certidão de ${dataBr(p.dados.matricula.data_certidao)}`
                    : "não lida"}
                </dd>
                <dt className="text-muted-foreground">Ônus</dt>
                <dd>
                  {p.dados.matricula.onus.length
                    ? p.dados.matricula.onus
                        .map((o) => `${o.tipo.replace(/_/g, " ")}${o.ativo ? "" : " (cancelado)"}${o.descricao ? ` — ${o.descricao}` : ""}`)
                        .join("; ")
                    : "nenhum"}
                </dd>
                <dt className="text-muted-foreground">IPTU</dt>
                <dd>
                  {p.dados.iptu.lido
                    ? `${p.dados.iptu.endereco || "—"} · ${p.dados.iptu.area_construida_m2 || "—"} m² construídos · venal ${brl(p.dados.iptu.valor_venal)}`
                    : "não lido"}
                </dd>
                <dt className="text-muted-foreground">Titular</dt>
                <dd>
                  {p.dados.titular.nome || "—"} · CPF {p.dados.titular.cpf || "—"} · nasc. {dataBr(p.dados.titular.data_nascimento)}
                </dd>
                {p.dados.conjuge.nome && (
                  <>
                    <dt className="text-muted-foreground">Cônjuge</dt>
                    <dd>
                      {p.dados.conjuge.nome} · CPF {p.dados.conjuge.cpf || "—"}
                    </dd>
                  </>
                )}
                <dt className="text-muted-foreground">IR</dt>
                <dd>
                  {p.dados.ir_titular.lido
                    ? `tributável ${brl(p.dados.ir_titular.renda_tributavel_anual)}/ano · isentos ${brl(p.dados.ir_titular.rendimentos_isentos_anual)}/ano · imóvel ${p.dados.ir_titular.imovel_declarado ? "declarado" : "não aparece"} · dívidas ${brl(p.dados.ir_titular.dividas_declaradas)}`
                    : "não lido"}
                </dd>
                <dt className="text-muted-foreground">Extratos</dt>
                <dd>
                  {p.dados.extratos_titular.lidos
                    ? `${p.dados.extratos_titular.meses} mês(es) · entradas médias ${brl(p.dados.extratos_titular.media_entradas_mensal)}/mês`
                    : "não lidos"}
                </dd>
              </dl>
            </details>

            <p className="text-[11px] leading-snug text-muted-foreground">
              Lida pela IA a partir de {p.arquivos} arquivo(s) em{" "}
              {new Date(p.geradaEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} (
              {p.origem === "automatica" ? "automática" : "pedida no CRM"}). Confira nos documentos antes de usar. Uso
              interno — não compartilhar com o cliente.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
