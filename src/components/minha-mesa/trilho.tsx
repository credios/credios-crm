import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { LinhaSolicitacoesScore } from "./linha-solicitacoes-score";
import { MenuReuniao } from "./menu-reuniao";
import { Section } from "@/components/shared/section";
import { buttonVariants } from "@/components/ui/button";
import { horaCurta, rotuloDiaReuniao } from "@/lib/minha-mesa/grupos";
import type {
  ProximaReuniao,
  SolicitacaoScorePendente,
  ValoresARevisar,
} from "@/lib/minha-mesa/queries";
import { quandoFalado } from "@/lib/reunioes/desfecho";
import { cn } from "@/lib/utils";

// Trilho da Minha mesa (plano de design, 3.3): contexto ao lado da fila, em
// seções com fio e linhas de 32 px, sem cartão. Reuniões · Pendências do admin ·
// o link dos leads sem contato. Abaixo de 1280 px de janela (cerca de 1000 de conteúdo, sem o menu) ele desce para depois da fila.

const LINHA =
  "-mx-2 flex h-8 items-center justify-between gap-2 rounded-md px-2 text-sm hover:bg-hover";

export type PendenciasAdmin = {
  semDono: number;
  duplicidades: number;
  valores: ValoresARevisar;
  solicitacoesScore: SolicitacaoScorePendente[];
};

type Props = {
  reunioes: ProximaReuniao[];
  /** Só o admin. */
  pendencias: PendenciasAdmin | null;
  /** Leads ativos sem contato há mais de 5 dias, e o endereço da lista que os mostra. */
  semContato: { total: number; href: string };
  agora?: Date;
};

const REUNIOES_VISIVEIS = 5;

export function TrilhoMesa({ reunioes, pendencias, semContato, agora = new Date() }: Props) {
  const secoes: ReactNode[] = [];

  if (reunioes.length > 0) {
    secoes.push(
      <Section
        key="reunioes"
        bare={secoes.length === 0}
        title={
          <>
            Reuniões <span className="ml-1 font-normal tabular-nums text-fg-tertiary">{reunioes.length}</span>
          </>
        }
      >
        <ul>
          {reunioes.slice(0, REUNIOES_VISIVEIS).map((r) => (
            <LinhaReuniao key={r.reuniaoId} r={r} agora={agora} />
          ))}
        </ul>
        {reunioes.length > REUNIOES_VISIVEIS && (
          <details className="group">
            <summary className="flex h-8 cursor-pointer list-none items-center gap-1 text-xs text-text-link hover:underline">
              ver todas ({reunioes.length})
              <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
            </summary>
            <ul>
              {reunioes.slice(REUNIOES_VISIVEIS).map((r) => (
                <LinhaReuniao key={r.reuniaoId} r={r} agora={agora} />
              ))}
            </ul>
          </details>
        )}
      </Section>,
    );
  }

  if (pendencias && temPendencia(pendencias)) {
    secoes.push(
      <Section key="pendencias" bare={secoes.length === 0} title="Pendências">
        <div>
          {pendencias.semDono > 0 && (
            <Link href="/admin/leads-novos" prefetch={false} className={LINHA}>
              <span className="text-fg-primary">Sem dono</span>
              <Numero n={pendencias.semDono} />
            </Link>
          )}
          {pendencias.duplicidades > 0 && (
            <Link href="/duplicidades" prefetch={false} className={LINHA}>
              <span className="text-fg-primary">Duplicidades</span>
              <Numero n={pendencias.duplicidades} />
            </Link>
          )}
          {pendencias.valores.total === 1 && pendencias.valores.leads[0] && (
            <Link
              href={`/leads/${pendencias.valores.leads[0].leadId}`}
              prefetch={false}
              className={LINHA}
            >
              <span className="text-fg-primary">Valores a revisar</span>
              <Numero n={1} />
            </Link>
          )}
          {pendencias.valores.total > 1 && (
            <details className="group">
              <summary className={cn(LINHA, "cursor-pointer list-none")}>
                <span className="text-fg-primary">Valores a revisar</span>
                <span className="flex items-center gap-1 text-fg-secondary">
                  <span className="font-medium tabular-nums text-fg-primary">
                    {pendencias.valores.total}
                  </span>
                  <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
                </span>
              </summary>
              <ul className="mb-1 border-l border-line-subtle pl-3">
                {pendencias.valores.leads.map((l) => (
                  <li key={l.leadId}>
                    <Link
                      href={`/leads/${l.leadId}`}
                      prefetch={false}
                      className="block truncate py-1 text-sm text-text-link hover:underline"
                    >
                      {l.nome}
                    </Link>
                  </li>
                ))}
                {pendencias.valores.total > pendencias.valores.leads.length && (
                  <li className="py-1 text-xs text-fg-tertiary">
                    e mais {pendencias.valores.total - pendencias.valores.leads.length}
                  </li>
                )}
              </ul>
            </details>
          )}
          <LinhaSolicitacoesScore items={pendencias.solicitacoesScore} />
        </div>
      </Section>,
    );
  }

  if (semContato.total > 0) {
    secoes.push(
      <Section key="sem-contato" bare={secoes.length === 0}>
        <Link
          href={semContato.href}
          prefetch={false}
          className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-hover"
        >
          <span className="flex flex-col">
            <span className="text-xs text-fg-secondary">Sem contato há mais de 5 dias</span>
            <span className="text-sm font-medium tabular-nums text-fg-primary">
              {semContato.total} {semContato.total === 1 ? "lead" : "leads"}
            </span>
          </span>
          <span className="flex items-center gap-1 text-xs text-text-link">
            ver na lista <ArrowRight className="size-3.5" />
          </span>
        </Link>
      </Section>,
    );
  }

  if (secoes.length === 0) return null;
  return <aside className="min-w-0">{secoes}</aside>;
}

function temPendencia(p: PendenciasAdmin): boolean {
  return (
    p.semDono > 0 ||
    p.duplicidades > 0 ||
    p.valores.total > 0 ||
    p.solicitacoesScore.length > 0
  );
}

function Numero({ n }: { n: number }) {
  return (
    <span className="flex items-center gap-1 text-fg-secondary">
      <span className="font-medium tabular-nums text-fg-primary">{n}</span>
      <ArrowRight className="size-3.5" />
    </span>
  );
}

function LinhaReuniao({ r, agora }: { r: ProximaReuniao; agora: Date }) {
  const dia = rotuloDiaReuniao(r.inicio, agora);
  return (
    <li className="flex h-8 items-center gap-2 text-sm">
      <span
        className={cn(
          "w-[5.5rem] shrink-0 text-xs tabular-nums",
          r.hoje ? "font-medium text-fg-primary" : "text-fg-secondary",
        )}
      >
        {dia} {horaCurta(r.inicio)}
      </span>
      <Link
        href={`/leads/${r.leadId}`}
        prefetch={false}
        className="min-w-0 flex-1 truncate font-medium text-fg-primary hover:underline"
      >
        {r.leadNome}
      </Link>
      {r.hoje && r.meetLink && (
        <a
          href={r.meetLink}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: "tonal", size: "sm" }), "shrink-0")}
          aria-label={`Entrar no Meet com ${r.leadNome}`}
        >
          Entrar
        </a>
      )}
      <MenuReuniao
        reuniao={{
          reuniaoId: r.reuniaoId,
          leadId: r.leadId,
          leadNome: r.leadNome,
          leadWhatsapp: r.leadWhatsapp,
          quando: quandoFalado(r.inicio, agora),
          inicio: r.inicio.toISOString(),
        }}
      />
    </li>
  );
}
