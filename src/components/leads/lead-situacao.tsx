"use client";

import { ChevronRight } from "lucide-react";

import { useFichaAbas } from "./lead-ficha-abas";
import { Section } from "@/components/shared/section";
import type { LinhaSituacao } from "@/lib/leads/situacao";
import { cn } from "@/lib/utils";

/**
 * "Situação": os sinais do lead no topo do painel de dados (plano de design,
 * 3.2) — quem atende, qualificação, score, documentos, pré-análise, bancos,
 * fechamento e encerramento. Só leitura; só as linhas que têm dado; cada uma
 * leva à aba onde o assunto vive. O que trava um passo vem em âmbar ("Score:
 * falta o CPF").
 */
export function LeadSituacao({
  linhas,
  primeira,
}: {
  linhas: LinhaSituacao[];
  /** Primeira seção do painel: sem o fio de cima. */
  primeira?: boolean;
}) {
  const { irPara } = useFichaAbas();
  if (linhas.length === 0) return null;

  return (
    <Section title="Situação" bare={primeira} className={primeira ? undefined : "mt-4 pt-4"}>
      <dl className="grid grid-cols-[132px_1fr] gap-x-3">
        {linhas.map((l) => {
          const cor =
            l.tom === "erro"
              ? "text-danger-fg"
              : l.tom === "atencao"
                ? "text-warning-fg"
                : "text-fg-primary";
          return (
            <div key={l.chave} className="contents">
              <dt className="min-h-7 py-1 text-xs text-fg-secondary">{l.rotulo}</dt>
              <dd className={cn("min-h-7 min-w-0 py-1 text-sm break-words", cor)}>
                {l.aba ? (
                  <button
                    type="button"
                    onClick={() => irPara(l.aba!)}
                    className="group/linha inline-flex max-w-full items-center gap-1 text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    <span className="min-w-0 break-words">{l.valor}</span>
                    <ChevronRight
                      className="size-3.5 shrink-0 text-fg-tertiary"
                      aria-hidden
                    />
                  </button>
                ) : (
                  l.valor
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </Section>
  );
}
