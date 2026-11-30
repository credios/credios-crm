"use client";

import {
  ChevronRight,
  ClipboardCheck,
  FileSearch,
  FileText,
  Handshake,
  Landmark,
  type LucideIcon,
  Mail,
  MessageSquare,
  Phone,
  Users,
} from "lucide-react";
import { useState } from "react";

import { formatLong, formatRelative } from "@/lib/formatters/date";
import {
  type BlocoDia,
  type InteracaoFluxo,
  type ItemSistema,
  tituloDoContato,
} from "@/lib/leads/atividade";
import { textoDaInteracao, type RotulosTimeline } from "@/lib/leads/timeline-texto";
import { cn } from "@/lib/utils";

export type Interacao = InteracaoFluxo;

const TIPO_ICON: Record<string, LucideIcon> = {
  ligacao: Phone,
  whatsapp_enviado: MessageSquare,
  whatsapp_recebido: MessageSquare,
  email: Mail,
  reuniao: Users,
  contato: Handshake,
  contato_banco: Landmark,
  analise_credito_solicitada: FileSearch,
  vistoria_realizada: ClipboardCheck,
  documento_recebido: FileText,
};

// Fluxo da Atividade (plano de design, 5.12 e 2.4.3): sem cartão em volta;
// trilho vertical de 1 px; marcadores neutros. Dois pesos de evento:
//  - pessoa (contato, mensagem, ligação, reunião, operação): marcador de 24 px,
//    título, "Nome · há 3 dias" e o texto, sem balão;
//  - sistema: uma linha de 12 px; três ou mais seguidos recolhem.

function autorDe(i: InteracaoFluxo, rotulos: RotulosTimeline): string | null {
  // O tempo real não traz o JOIN com usuários: completa o nome pelo mapa.
  return i.autorNome ?? (i.autorId ? (rotulos.usuarios[i.autorId] ?? null) : null);
}

function Quando({ interacao }: { interacao: InteracaoFluxo }) {
  return (
    <span title={formatLong(interacao.criadoEm)}>{formatRelative(interacao.criadoEm)}</span>
  );
}

function LinhaSistema({ item, rotulos }: { item: ItemSistema; rotulos: RotulosTimeline }) {
  const autor = autorDe(item.interacao, rotulos);
  return (
    <li className="relative flex items-center gap-3 py-1">
      <span className="z-10 grid size-6 shrink-0 place-items-center">
        <span className="size-1.5 rounded-full bg-fg-faint-2 ring-4 ring-background" aria-hidden />
      </span>
      <p className="min-w-0 text-xs text-fg-secondary">
        {item.texto}
        <span className="text-fg-tertiary">
          {autor ? ` · ${autor}` : ""} · <Quando interacao={item.interacao} />
        </span>
      </p>
    </li>
  );
}

function GrupoSistema({ itens, rotulos }: { itens: ItemSistema[]; rotulos: RotulosTimeline }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <li className="relative flex items-center gap-3 py-1">
        <span className="z-10 grid size-6 shrink-0 place-items-center">
          <span className="size-1.5 rounded-full bg-fg-faint-2 ring-4 ring-background" aria-hidden />
        </span>
        <button
          type="button"
          aria-expanded={aberto}
          onClick={() => setAberto((v) => !v)}
          className="inline-flex items-center gap-1 text-xs text-fg-secondary hover:text-fg-primary"
        >
          <ChevronRight
            className={cn("size-3 transition-transform", aberto && "rotate-90")}
            aria-hidden
          />
          {itens.length} atualizações do sistema
        </button>
      </li>
      {aberto && itens.map((it) => <LinhaSistema key={it.interacao.id} item={it} rotulos={rotulos} />)}
    </>
  );
}

function ItemContato({
  interacao,
  rotulos,
  flash,
}: {
  interacao: InteracaoFluxo;
  rotulos: RotulosTimeline;
  flash: boolean;
}) {
  const Icon = TIPO_ICON[interacao.tipo] ?? Phone;
  const autor = autorDe(interacao, rotulos);
  const texto = textoDaInteracao(interacao, rotulos);
  return (
    <li className={cn("relative flex gap-3 rounded-md", flash && "animate-timeline-flash")}>
      <span className="z-10 grid size-6 shrink-0 place-items-center rounded-full bg-muted text-fg-secondary">
        <Icon className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 pb-4">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-medium text-fg-primary">{tituloDoContato(interacao)}</span>
          <span className="text-xs text-fg-tertiary">
            {autor ? `${autor} · ` : ""}
            <Quando interacao={interacao} />
          </span>
        </p>
        {texto && (
          <p className="mt-0.5 whitespace-pre-wrap text-sm leading-5 text-fg-primary">{texto}</p>
        )}
      </div>
    </li>
  );
}

export function FluxoAtividade({
  blocos,
  rotulos,
  flashIds,
  aoVerConversa,
}: {
  blocos: BlocoDia[];
  rotulos: RotulosTimeline;
  flashIds: Set<string>;
  aoVerConversa: () => void;
}) {
  return (
    <div className="space-y-1">
      {blocos.map((bloco) => (
        <section key={bloco.dia} aria-label={bloco.rotulo}>
          <h3 className="pt-3 pb-1.5 text-2xs font-medium uppercase tracking-wider text-fg-tertiary">
            {bloco.rotulo}
          </h3>
          <ul className="relative before:absolute before:top-3 before:bottom-3 before:left-3 before:w-px before:bg-line-subtle">
            {bloco.itens.map((it) => {
              switch (it.tipo) {
                case "contato":
                  return (
                    <ItemContato
                      key={it.id}
                      interacao={it.interacao}
                      rotulos={rotulos}
                      flash={flashIds.has(it.id)}
                    />
                  );
                case "sistema":
                  return <LinhaSistema key={it.id} item={it.item} rotulos={rotulos} />;
                case "sistema-grupo":
                  return <GrupoSistema key={it.id} itens={it.itens} rotulos={rotulos} />;
                case "conversa":
                  return (
                    <li key={it.id} className="relative flex gap-3">
                      <span className="z-10 grid size-6 shrink-0 place-items-center rounded-full bg-muted text-fg-secondary">
                        <MessageSquare className="size-3.5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1 pb-4">
                        <p className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-medium text-fg-primary">
                            Conversa com a Heloísa
                          </span>
                          <span className="text-xs text-fg-tertiary">
                            {it.total} {it.total === 1 ? "mensagem" : "mensagens"} ·{" "}
                            <span title={formatLong(it.em)}>{formatRelative(it.em)}</span>
                          </span>
                          <button
                            type="button"
                            onClick={aoVerConversa}
                            className="text-xs text-text-link hover:underline"
                          >
                            ver
                          </button>
                        </p>
                      </div>
                    </li>
                  );
              }
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
