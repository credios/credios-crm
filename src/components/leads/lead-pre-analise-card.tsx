"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Section } from "@/components/shared/section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DadosExtraidos, Indicador, ResultadoPreAnalise, Semaforo } from "@/lib/pre-analise/politica";
import { cn } from "@/lib/utils";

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

const SEMAFORO: Record<Semaforo, { rotulo: string; variante: "danger" | "warning" | "success" }> = {
  vermelho: { rotulo: "Impeditivo", variante: "danger" },
  amarelo: { rotulo: "Com alertas", variante: "warning" },
  verde: { rotulo: "Sem pontos", variante: "success" },
};

const COR_NIVEL: Record<Indicador["nivel"], string> = {
  impeditivo: "bg-danger",
  alerta: "bg-warning",
  ok: "bg-success",
  sem_dado: "bg-fg-faint-2",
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
      <p className={cn("text-2xs font-medium uppercase tracking-wider", cor)}>{titulo}</p>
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
        toast.error(body.error ?? "Não foi possível gerar a pré-análise. Tente de novo.");
        return;
      }
      toast.success("Pré-análise atualizada.");
      router.refresh();
    });
  }

  const p = preAnalise;
  return (
    <Section
      className="mt-4 pt-4"
      title={
        <span className="flex items-center gap-2">
          Pré-análise de crédito
          {p && <Badge variant={SEMAFORO[p.semaforo].variante}>{SEMAFORO[p.semaforo].rotulo}</Badge>}
        </span>
      }
      action={
        <Button size="sm" variant="outline" onClick={gerar} disabled={pending || !temDocumentos}>
          {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          {p ? "Refazer" : "Gerar"}
        </Button>
      }
    >
      <div className="space-y-4">
        {docsFaltando.length > 0 && (
          <p className="text-xs text-fg-secondary">
            Documentação essencial incompleta. Falta: {docsFaltando.join("; ")}.
          </p>
        )}

        {!p ? (
          <p className="text-sm text-fg-secondary">
            {temDocumentos
              ? "Ainda não gerada. Ela sai sozinha quando a documentação essencial fica completa, ou gere agora com o que já chegou."
              : "Sem documentos no lead ainda."}
          </p>
        ) : (
          <>
            <Lista titulo="Impeditivos" itens={p.resultado.impeditivos} cor="text-danger-fg" />
            <Lista titulo="Alertas" itens={p.resultado.alertas} cor="text-warning-fg" />
            <Lista titulo="Conferir" itens={p.resultado.conferir} cor="text-fg-secondary" />
            {(p.resultado.observacoes?.length ?? 0) > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-xs font-medium text-fg-secondary">
                  Observações ({p.resultado.observacoes!.length})
                </summary>
                <ul className="mt-1 space-y-1 text-xs text-fg-secondary">
                  {p.resultado.observacoes!.map((o, i) => (
                    <li key={i}>{o}</li>
                  ))}
                </ul>
              </details>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              {p.resultado.indicadores.map((i) => (
                <div key={i.chave} className="rounded-lg border border-line-subtle px-3 py-2">
                  <div className="flex items-center gap-1.5 text-xs text-fg-secondary">
                    <span className={cn("size-1.5 rounded-full", COR_NIVEL[i.nivel])} aria-hidden />
                    {i.rotulo}
                  </div>
                  <div className="text-sm font-medium tabular-nums text-fg-primary">{i.valor}</div>
                  {i.nota && <div className="text-xs text-fg-secondary">{i.nota}</div>}
                </div>
              ))}
            </div>

            <details className="rounded-lg border border-line-subtle px-3 py-2 text-sm">
              <summary className="cursor-pointer text-xs font-medium text-fg-secondary hover:text-fg-primary">
                Dados lidos dos documentos
              </summary>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-fg-secondary">Matrícula</dt>
                <dd>
                  {p.dados.matricula.lida
                    ? `nº ${p.dados.matricula.numero || "—"} · ${p.dados.matricula.cartorio || "cartório —"} · certidão de ${dataBr(p.dados.matricula.data_certidao)}${p.dados.matricula.completa === false ? " · INCOMPLETA" : ""}`
                    : "não lida"}
                </dd>
                <dt className="text-fg-secondary">Ônus</dt>
                <dd>
                  {p.dados.matricula.onus.length
                    ? p.dados.matricula.onus
                        .map((o) => `${o.tipo.replace(/_/g, " ")}${o.ativo ? "" : " (cancelado)"}${o.descricao ? ` — ${o.descricao}` : ""}`)
                        .join("; ")
                    : "nenhum"}
                </dd>
                <dt className="text-fg-secondary">IPTU</dt>
                <dd>
                  {p.dados.iptu.lido
                    ? `${p.dados.iptu.endereco || "—"} · ${p.dados.iptu.area_construida_m2 || "—"} m² construídos · venal ${brl(p.dados.iptu.valor_venal)}`
                    : "não lido"}
                </dd>
                <dt className="text-fg-secondary">Titular</dt>
                <dd>
                  {p.dados.titular.nome || "—"} · CPF {p.dados.titular.cpf || "—"} · nasc. {dataBr(p.dados.titular.data_nascimento)}
                </dd>
                {p.dados.conjuge.nome && (
                  <>
                    <dt className="text-fg-secondary">Cônjuge</dt>
                    <dd>
                      {p.dados.conjuge.nome} · CPF {p.dados.conjuge.cpf || "—"}
                    </dd>
                  </>
                )}
                <dt className="text-fg-secondary">IR</dt>
                <dd>
                  {p.dados.ir_titular.lido
                    ? `tributável ${brl(p.dados.ir_titular.renda_tributavel_anual)}/ano · isentos ${brl(p.dados.ir_titular.rendimentos_isentos_anual)}/ano · imóvel ${p.dados.ir_titular.imovel_declarado ? "declarado" : "não aparece"} · dívidas ${brl(p.dados.ir_titular.dividas_declaradas)}`
                    : "não lido"}
                </dd>
                <dt className="text-fg-secondary">Extratos</dt>
                <dd>
                  {p.dados.extratos_titular.lidos
                    ? `${p.dados.extratos_titular.meses} mês(es) · entradas recorrentes ${brl(p.dados.extratos_titular.media_recorrente_mensal ?? p.dados.extratos_titular.media_entradas_mensal ?? 0)}/mês`
                    : "não lidos"}
                </dd>
              </dl>
            </details>

            <p className="text-xs leading-snug text-fg-tertiary">
              Lida pela IA a partir de {p.arquivos} arquivo(s) em{" "}
              {new Date(p.geradaEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} (
              {p.origem === "automatica" ? "automática" : "pedida no CRM"}). Confira nos documentos antes de usar. Uso
              interno: não compartilhar com o cliente.
            </p>
          </>
        )}
      </div>
    </Section>
  );
}
