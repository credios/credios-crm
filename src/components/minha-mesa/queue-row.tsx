"use client";

import { ChevronDown, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useAcoesFila, type AcaoUI, type EstiloAcao } from "./cadencia-actions";
import { PerfilBadge } from "@/components/leads/perfil-badge";
import { StatusBadge } from "@/components/leads/status-badge";
import { Money } from "@/components/shared/money";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatRelative } from "@/lib/formatters/date";
import { formatPhoneNacional } from "@/lib/formatters/phone";
import type { FilaItem, TomMotivo } from "@/lib/minha-mesa/grupos";
import { cn } from "@/lib/utils";

// Linha da fila (plano de design, 2.4.2): 60 px. Em cima a identidade; embaixo o
// motivo em texto de gente, a instrução e até duas ações. Aberta, mostra o último
// registro, a mensagem que vai ser enviada e as demais ações. Prioridade vem da
// ORDEM da fila, não da cor; nenhum botão verde, nenhuma barra lateral.

const TOM_PONTO: Record<TomMotivo, string> = {
  atrasado: "bg-danger",
  atencao: "bg-warning",
  normal: "bg-fg-faint-2",
};

const TOM_TEXTO: Record<TomMotivo, string> = {
  atrasado: "text-danger-fg",
  atencao: "text-warning-fg",
  normal: "text-fg-secondary",
};

type Props = {
  item: FilaItem;
  /** Supervisão (admin vendo a mesa de outro): sem botões nas linhas. */
  somenteLeitura?: boolean;
  /** A ação terminou: a linha sai e a página atualiza. */
  onResolvido: () => void;
  onOcultar: () => void;
  onReexibir: () => void;
};

export function QueueRow({ item, somenteLeitura = false, onResolvido, onOcultar, onReexibir }: Props) {
  const [aberta, setAberta] = useState(false);
  const acoes = useAcoesFila({
    leadId: item.leadId,
    leadNome: item.leadNome,
    whatsapp: item.whatsapp,
    acao: item.acao,
    grupo: item.grupo,
    onResolvido,
    onOcultar,
    onReexibir,
  });
  const expandida = aberta || acoes.pedeAbrir;
  const local = [item.cidade, item.estado].filter(Boolean).join(", ");
  const ehLigacao =
    item.acao.tipo === "ligacao" ||
    (item.acao.tipo === "contato_direto" && item.acao.canal === "ligacao");

  return (
    <div role="listitem" data-lead-id={item.leadId}>
      <div
        className={cn(
          "cursor-pointer px-4 py-1.5 transition-colors hover:bg-hover",
          expandida && "bg-hover",
        )}
        onClick={(e) => {
          // Clicar fora dos botões e links abre e fecha a linha.
          if ((e.target as HTMLElement).closest("a, button, input, form")) return;
          setAberta((v) => !v);
        }}
      >
        {/* Linha 1 — identidade */}
        <div className="flex h-5 min-w-0 items-center gap-2">
          <Link
            href={`/leads/${item.leadId}`}
            prefetch={false}
            className="min-w-[5rem] truncate text-sm font-semibold text-fg-primary hover:underline sm:min-w-0"
          >
            {item.leadNome}
          </Link>
          <PerfilBadge perfil={item.perfil} compacto className="shrink-0" />
          <Money
            centavos={item.valorCreditoCentavos}
            className="shrink-0 text-sm font-medium text-fg-primary"
          />
          {local && (
            <span className="hidden min-w-0 truncate text-xs text-fg-tertiary sm:inline">
              · {local}
            </span>
          )}
          {ehLigacao && acoes.telefone && (
            <a
              href={`tel:${acoes.telefone}`}
              title="Ligar"
              className="hidden shrink-0 text-xs font-medium tabular-nums text-text-link hover:underline sm:inline"
            >
              {formatPhoneNacional(item.whatsapp)}
            </a>
          )}
          <StatusBadge status={item.status} className="ml-auto shrink-0 text-xs max-sm:hidden" />
        </div>

        {/* Linha 2 — motivo, instrução, ações */}
        <div className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
          <span
            aria-hidden
            className={cn("size-1.5 shrink-0 rounded-full", TOM_PONTO[item.tom])}
          />
          <span className={cn("shrink-0 text-xs font-medium", TOM_TEXTO[item.tom])}>
            {item.motivo}
          </span>
          {item.instrucao && (
            <span className="hidden min-w-0 flex-1 truncate text-xs text-fg-secondary sm:block">
              {item.instrucao}
            </span>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {!somenteLeitura && acoes.principal && (
              <BotaoAcao acao={acoes.principal} estiloPadrao="tonal" />
            )}
            {!somenteLeitura && acoes.secundaria && (
              <BotaoAcao acao={acoes.secundaria} estiloPadrao="ghost" />
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-expanded={expandida}
              aria-label={expandida ? "Recolher a linha" : "Ver mais sobre este lead"}
              onClick={() => setAberta((v) => !v)}
            >
              <ChevronDown className={cn("transition-transform", expandida && "rotate-180")} />
            </Button>
          </div>
        </div>
      </div>

      {expandida && (
        <div className="space-y-2.5 border-t border-line-subtle bg-sunken px-4 py-3">
          {/* No celular a linha de cima só cabe o essencial: o resto vem aqui. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-secondary sm:hidden">
            <StatusBadge status={item.status} className="text-xs" />
            {local && <span>{local}</span>}
            {ehLigacao && acoes.telefone && (
              <a
                href={`tel:${acoes.telefone}`}
                className="font-medium tabular-nums text-text-link hover:underline"
              >
                {formatPhoneNacional(item.whatsapp)}
              </a>
            )}
          </div>
          <p className="text-xs text-fg-secondary">
            <span className="font-medium text-fg-primary">Último registro</span>
            {item.ultimoRegistro ? (
              <>
                {" "}
                · {formatRelative(item.ultimoRegistro.quando)}: {item.ultimoRegistro.texto}
              </>
            ) : (
              <> · nenhum ainda</>
            )}
          </p>

          {item.previa && (
            <div className="space-y-1">
              <p className="text-2xs font-medium uppercase tracking-wider text-fg-tertiary">
                {item.acao.tipo === "ligacao"
                  ? "Mensagem de apoio, se não atender"
                  : "Mensagem que será enviada"}
              </p>
              <div className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-raised px-3 py-2 text-sm leading-5 text-fg-primary">
                {item.previa}
              </div>
            </div>
          )}

          {!somenteLeitura && acoes.extra}

          {!somenteLeitura ? (
            acoes.demais.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {acoes.demais.map((a) => (
                  <BotaoAcao key={a.chave} acao={a} estiloPadrao="ghost" />
                ))}
              </div>
            )
          ) : (
            <Link
              href={`/leads/${item.leadId}`}
              prefetch={false}
              className="inline-block text-xs text-text-link hover:underline"
            >
              Abrir ficha
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function BotaoAcao({ acao, estiloPadrao }: { acao: AcaoUI; estiloPadrao: EstiloAcao }) {
  const estilo = acao.estilo ?? estiloPadrao;
  const Icone = acao.carregando ? Loader2 : acao.icone;
  const conteudo = (
    <>
      {Icone && <Icone className={acao.carregando ? "animate-spin" : undefined} />}
      {acao.rotulo}
    </>
  );
  if (acao.href) {
    return (
      <Link
        href={acao.href}
        prefetch={false}
        title={acao.titulo}
        className={buttonVariants({ variant: estilo, size: "sm" })}
      >
        {conteudo}
      </Link>
    );
  }
  return (
    <Button
      size="sm"
      variant={estilo}
      title={acao.titulo}
      disabled={acao.desativada}
      onClick={acao.onClick}
    >
      {conteudo}
    </Button>
  );
}
