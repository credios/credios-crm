"use client";

import { Loader2, Lock, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Section } from "@/components/shared/section";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Score de crédito (Direct Data → QUOD) vinculado ao lead. Consulta manual é
// PAGA e restrita a admin — sempre com confirmação explícita (anti-misclick),
// mostrando a idade da última consulta. Demais perfis veem o score, mas o
// botão fica travado. Consulta automática acontece ao agendar reunião.
//
// Marketing vê o score (qualidade de lead por campanha) mas não pede consulta:
// recebe a seção em leitura pura, sem o botão de solicitar.

type Props = {
  leadId: string;
  temCpf: boolean;
  isAdmin: boolean;
  /** Pode pedir consulta ao admin (consultor/gerente sim, marketing não). */
  podeSolicitar: boolean;
  consulta: {
    score: number | null;
    faixa: string | null;
    criadoEm: string; // ISO
    autorNome: string | null; // null = automática
  } | null;
  /** Solicitação PENDENTE de consulta (consultor pediu, admin decide). */
  solicitacao: { id: string; solicitanteNome: string; criadoEm: string } | null;
};

// Faixas oficiais do QUOD Score (fonte: Direct Data + blog da QUOD). A escala
// do QUOD vai de 300 a 1000 (não começa em zero, diferente de outros bureaus).
const QUOD_MIN = 300;
const QUOD_MAX = 1000;
const FAIXAS_QUOD = [
  { min: 300, max: 600, rotulo: "Alto índice de inadimplência", cor: "bg-danger" },
  { min: 601, max: 700, rotulo: "Médio índice de inadimplência", cor: "bg-warning" },
  { min: 701, max: 1000, rotulo: "Baixo índice de inadimplência", cor: "bg-success" },
] as const;

function GuiaQuod({ score }: { score: number }) {
  return (
    <div className="space-y-1.5">
      {/* Barra 300–1000 (escala real do QUOD) com marcador no score */}
      <div className="relative pt-2">
        <div
          className="absolute top-0 size-2 -translate-x-1/2 rotate-45 rounded-[2px] bg-fg-primary"
          style={{
            left: `${Math.min(100, Math.max(0, ((score - QUOD_MIN) / (QUOD_MAX - QUOD_MIN)) * 100))}%`,
          }}
          aria-hidden
        />
        <div className="flex h-1.5 w-full overflow-hidden rounded-full">
          {FAIXAS_QUOD.map((f) => (
            <div
              key={f.min}
              className={f.cor}
              style={{ width: `${((f.max - Math.max(f.min, QUOD_MIN)) / (QUOD_MAX - QUOD_MIN)) * 100}%` }}
            />
          ))}
        </div>
      </div>
      <ul className="space-y-0.5">
        {FAIXAS_QUOD.map((f) => {
          const atual = score >= f.min && score <= f.max;
          return (
            <li
              key={f.min}
              className={cn(
                "flex items-center gap-1.5 text-xs",
                atual ? "font-medium text-fg-primary" : "text-fg-secondary",
              )}
            >
              <span className={cn("size-1.5 rounded-full", f.cor)} aria-hidden />
              <span className="tabular-nums">
                {f.min}–{f.max}
              </span>
              {f.rotulo}
              {atual && <span className="text-fg-tertiary">← este lead</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function idadeConsulta(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const horas = Math.floor(ms / 3_600_000);
  if (horas < 1) return "agora há pouco";
  if (horas < 24) return `há ${horas}h`;
  const dias = Math.floor(horas / 24);
  return `há ${dias}d`;
}

export function LeadScoreCard({
  leadId,
  temCpf,
  isAdmin,
  podeSolicitar,
  consulta,
  solicitacao,
}: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [confirmando, setConfirmando] = useState(false);
  const [pending, setPending] = useState(false);
  const [pendingSol, setPendingSol] = useState<string | null>(null);

  async function solicitar() {
    setPendingSol("solicitar");
    const res = await fetch(`/api/leads/${leadId}/score/solicitar`, { method: "POST" });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    setPendingSol(null);
    if (!res.ok) {
      toast.error("Não foi possível solicitar a consulta.", { description: json.error ?? "Tente de novo." });
      return;
    }
    toast.success("Solicitação enviada. O admin foi avisado por e-mail.");
    startTransition(() => router.refresh());
  }

  async function resolver(acao: "aprovar" | "recusar") {
    if (!solicitacao) return;
    setPendingSol(acao);
    const res = await fetch(`/api/score/solicitacoes/${solicitacao.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ acao }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    setPendingSol(null);
    if (!res.ok) {
      toast.error("Não foi possível concluir.", { description: json.error ?? "Tente de novo." });
      return;
    }
    toast.success(acao === "aprovar" ? "Aprovado. Score consultado." : "Solicitação recusada.");
    startTransition(() => router.refresh());
  }

  async function consultar() {
    setPending(true);
    const res = await fetch(`/api/leads/${leadId}/score`, { method: "POST" });
    const json = (await res.json().catch(() => ({}))) as {
      error?: string;
      data?: { score: number | null; faixa: string | null };
    };
    setPending(false);
    setConfirmando(false);
    if (!res.ok) {
      toast.error("A consulta falhou.", {
        description: json.error ?? "Tente de novo em instantes.",
      });
      return;
    }
    toast.success(
      json.data?.score != null ? `Score consultado: ${json.data.score}.` : "Score consultado.",
    );
    startTransition(() => router.refresh());
  }

  return (
    <Section bare title="Score de crédito" action={<Badge variant="neutral">QUOD</Badge>}>
      <div className="space-y-3">
        {consulta ? (
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-2xl font-semibold leading-8 tabular-nums text-fg-primary">
              {consulta.score ?? "—"}
            </span>
            <div className="min-w-0">
              {consulta.faixa && <p className="text-sm font-medium text-fg-primary">{consulta.faixa}</p>}
              <p className="text-xs text-fg-secondary">
                Consultado {idadeConsulta(consulta.criadoEm)} ·{" "}
                {consulta.autorNome ?? "automático (reunião agendada)"}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-fg-secondary">Nenhuma consulta de score ainda.</p>
        )}

        {consulta?.score != null && <GuiaQuod score={consulta.score} />}

        {solicitacao && isAdmin && (
          <Alert variant="warning" className="space-y-2">
            <AlertDescription className="text-fg-primary">
              <span className="font-medium">{solicitacao.solicitanteNome}</span> pediu a consulta de
              score {idadeConsulta(solicitacao.criadoEm)}. A consulta é paga na Direct Data. Aprovar?
            </AlertDescription>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="tonal" onClick={() => void resolver("aprovar")} disabled={!!pendingSol}>
                {pendingSol === "aprovar" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                Aprovar e consultar
              </Button>
              <Button size="sm" variant="outline" onClick={() => void resolver("recusar")} disabled={!!pendingSol}>
                Recusar
              </Button>
            </div>
          </Alert>
        )}

        {!temCpf ? (
          <p className="text-xs text-fg-secondary">Lead sem CPF. Preencha o CPF para poder consultar.</p>
        ) : !isAdmin ? (
          !podeSolicitar ? (
            <p className="text-xs text-fg-secondary">
              <Lock className="mr-1 inline size-3" aria-hidden />A consulta é paga e só o admin executa.
            </p>
          ) : solicitacao ? (
            <p className="text-xs text-fg-secondary">
              <Lock className="mr-1 inline size-3" aria-hidden />
              Solicitação enviada {idadeConsulta(solicitacao.criadoEm)}. Aguardando aprovação do admin.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" disabled={!!pendingSol} onClick={() => void solicitar()}>
                {pendingSol === "solicitar" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                Solicitar consulta ao admin
              </Button>
              <span className="text-xs text-fg-secondary">
                A consulta é paga: o admin aprova e o score aparece aqui.
              </span>
            </div>
          )
        ) : confirmando ? (
          <Alert variant="warning" className="space-y-2">
            <AlertDescription className="text-fg-primary">
              Nova consulta <span className="font-medium">paga</span> na Direct Data
              {consulta && (
                <>
                  {" "}
                  — a última foi <span className="font-medium">{idadeConsulta(consulta.criadoEm)}</span>
                </>
              )}
              . Confirmar?
            </AlertDescription>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="tonal" onClick={() => void consultar()} disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                Confirmar consulta
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmando(false)} disabled={pending}>
                Cancelar
              </Button>
            </div>
          </Alert>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setConfirmando(true)}>
            <RefreshCw />
            Consultar score
          </Button>
        )}
      </div>
    </Section>
  );
}
