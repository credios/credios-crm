"use client";

import { Check, Copy, ExternalLink, Loader2, MessageCircle, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { EditorMensagem } from "./editor-mensagem";
import {
  abrirNoWhatsapp,
  copiar,
  encerrarComDespedida,
  prepararTexto,
  registrarJaEnviada,
} from "./enviar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { whatsappUrl } from "@/lib/formatters/phone";
import { listarDados, pendenciasDoTexto, rotulosDasPendencias } from "@/lib/leads/mensagem-pronta";
import { SITUACAO_NOME, SITUACOES, type SituacaoId } from "@/lib/mensagens/catalogo";
import type { MensagemDoPainel, PainelMensagens } from "@/lib/mensagens/tipos";
import { cn } from "@/lib/utils";

// O painel de mensagens prontas: a sugerida agora, as desta etapa e as outras
// situações, com busca. É o mesmo no menu do WhatsApp da ficha, na folha do
// celular, no Próximo passo e na Minha mesa.

/** Painel aberto há mais que isso pode dizer "Bom dia" à tarde: busca de novo. */
const VALIDADE_MS = 10 * 60_000;

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

type Props = {
  leadId: string;
  whatsapp: string | null;
  /** Já veio com a página; sem ele, busca ao abrir. */
  inicial: PainelMensagens | null;
  /** Abre direto no ajuste desta mensagem. */
  ajustar?: string | null;
  /** Veio do botão de uma tarefa: esta mensagem a conclui, seja qual for o texto. */
  mensagemDaTarefa?: string | null;
  /** Aberto na tarefa "decidir": mandar esta mensagem encerra o lead. */
  despedida?: string | null;
  /** O contato foi registrado. */
  aoRegistrar: () => void;
  /** Fecha o painel sem registrar nada. */
  aoFechar: () => void;
};

type Ocupado = { id: string; acao: "copiar" | "abrir" | "ja_enviei" };

export function PainelDeMensagens({
  leadId,
  whatsapp,
  inicial,
  ajustar,
  mensagemDaTarefa = null,
  despedida = null,
  aoRegistrar,
  aoFechar,
}: Props) {
  const [buscado, setBuscado] = useState<PainelMensagens | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<SituacaoId | null | undefined>(undefined);
  const [aberta, setAberta] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<Ocupado | null>(null);
  const [copiada, setCopiada] = useState<{ id: string; texto?: string } | null>(null);
  const [edicao, setEdicao] = useState<{ id: string; texto: string | null } | null>(null);
  const [ajusteFeito, setAjusteFeito] = useState(false);

  useEffect(() => {
    if (inicial && Date.now() - new Date(inicial.geradoEm).getTime() < VALIDADE_MS) return;
    const controle = new AbortController();
    fetch(`/api/leads/${leadId}/mensagens`, { signal: controle.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        setBuscado(((await r.json()) as { data: PainelMensagens }).data);
      })
      .catch(() => {
        if (!controle.signal.aborted) setFalhou(true);
      });
    return () => controle.abort();
  }, [leadId, inicial]);

  const painel = buscado ?? inicial;

  const abrirAjuste = async (m: MensagemDoPainel) => {
    setCopiada(null);
    if (!m.levaLink) return setEdicao({ id: m.id, texto: m.texto });
    setEdicao({ id: m.id, texto: null });
    const texto = await prepararTexto(leadId, m.id);
    setEdicao((atual) => (atual?.id !== m.id ? atual : texto ? { id: m.id, texto } : null));
  };

  // Veio de um botão que precisava completar o texto: já abre no ajuste.
  const alvo = painel && ajustar && !ajusteFeito ? painel.mensagens.find((m) => m.id === ajustar) : null;
  useEffect(() => {
    if (!alvo) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- abre uma vez, quando o painel chega
    setAjusteFeito(true);
    void abrirAjuste(alvo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alvo]);

  const termo = normalizar(busca.trim());
  const achadas = useMemo(
    () =>
      termo && painel
        ? painel.mensagens.filter((m) =>
            normalizar(
              `${m.nome} ${m.quandoUsar ?? ""} ${SITUACAO_NOME[m.situacao]} ${m.texto}`,
            ).includes(termo),
          )
        : [],
    [termo, painel],
  );

  if (!painel) {
    return falhou ? (
      <div className="space-y-2 p-4 text-sm text-fg-secondary">
        <p>Não foi possível carregar as mensagens. Feche e abra de novo.</p>
        <SoAbrir base={whatsappUrl(whatsapp)} aoFechar={aoFechar} />
      </div>
    ) : (
      <div className="space-y-2 p-3" aria-busy="true" aria-label="Carregando mensagens">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  const base = whatsappUrl(painel.whatsapp);
  const podeAbrir = !!base && painel.podeRegistrar;
  const tarefaDe = (id: string) =>
    painel.tarefa && (painel.tarefa.mensagemId === id || mensagemDaTarefa === id)
      ? { tarefa: painel.tarefa.chave }
      : {};

  async function copiarMensagem(m: MensagemDoPainel, texto?: string) {
    // Falta completar: o primeiro toque mostra o quê; o segundo copia assim mesmo.
    if (texto == null && pendenciasDoTexto(m.texto).length > 0) return void abrirAjuste(m);
    setOcupado({ id: m.id, acao: "copiar" });
    const ok = await copiar(texto ?? (m.levaLink ? () => prepararTexto(leadId, m.id) : m.texto));
    setOcupado(null);
    if (ok) setCopiada({ id: m.id, texto });
  }

  async function abrirMensagem(m: MensagemDoPainel, texto?: string) {
    // A despedida encerra o lead: o ajuste mostra o texto e o que o botão faz.
    if (texto == null && (m.id === despedida || pendenciasDoTexto(m.texto).length > 0)) {
      return void abrirAjuste(m);
    }
    setOcupado({ id: m.id, acao: "abrir" });
    if (m.id === despedida) {
      const fim = await encerrarComDespedida(leadId, {
        mensagem: m,
        texto,
        tarefa: painel?.tarefa?.chave ?? null,
      });
      setOcupado(null);
      if (fim !== "erro") aoRegistrar();
      return;
    }
    const r = await abrirNoWhatsapp(leadId, {
      templateId: m.id,
      ...(texto != null ? { texto, confirmar: true } : {}),
      ...tarefaDe(m.id),
    });
    setOcupado(null);
    if (r === "completar") return void abrirAjuste(m);
    if (r === "ok" || r === "mudou") aoRegistrar();
  }

  async function jaEnviei(m: MensagemDoPainel) {
    setOcupado({ id: m.id, acao: "ja_enviei" });
    if (m.id === despedida) {
      const fim = await encerrarComDespedida(leadId, {
        mensagem: m,
        texto: copiada?.texto,
        jaEnviei: true,
        tarefa: painel?.tarefa?.chave ?? null,
      });
      setOcupado(null);
      if (fim !== "erro") aoRegistrar();
      return;
    }
    const ok = await registrarJaEnviada(leadId, {
      templateId: m.id,
      ...(copiada?.texto != null ? { texto: copiada.texto } : {}),
      ...tarefaDe(m.id),
    });
    setOcupado(null);
    if (ok) aoRegistrar();
  }

  /** Copiar não registra contato: por isso a pergunta, logo depois. */
  const avisoCopiada = (m: MensagemDoPainel) =>
    copiada?.id === m.id ? (
      <div role="status" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fg-secondary">
        <Check className="size-3.5 text-success-fg" aria-hidden />
        Copiada. Já enviou?
        {painel.podeRegistrar && (
          <Button variant="outline" size="sm" disabled={!!ocupado} onClick={() => void jaEnviei(m)}>
            {ocupado?.acao === "ja_enviei" && <Loader2 className="animate-spin" />}
            {m.id === despedida ? "Já enviei, encerrar" : "Já enviei"}
          </Button>
        )}
      </div>
    ) : null;

  /* ── Ajustar antes ── */
  const emEdicao = edicao && painel.mensagens.find((m) => m.id === edicao.id);
  if (edicao && emEdicao) {
    if (edicao.texto == null) {
      return (
        <p className="flex items-center gap-2 p-4 text-sm text-fg-secondary" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Preparando o link do cliente…
        </p>
      );
    }
    const texto = edicao.texto;
    return (
      <div className="max-h-[min(75dvh,620px)] overflow-y-auto">
        <EditorMensagem
          nome={emEdicao.nome}
          dica={emEdicao.dica}
          texto={texto}
          aoMudar={(t) => setEdicao({ id: emEdicao.id, texto: t })}
          podeAbrir={podeAbrir}
          rotuloAbrir={emEdicao.id === despedida ? "Encerrar e abrir no WhatsApp" : undefined}
          ocupado={ocupado?.acao ?? null}
          aoVoltar={() => {
            setEdicao(null);
            setCopiada(null);
          }}
          aoCopiar={() => void copiarMensagem(emEdicao, texto)}
          aoAbrir={() => void abrirMensagem(emEdicao, texto)}
        />
        {copiada && <div className="px-3 pb-3">{avisoCopiada(emEdicao)}</div>}
      </div>
    );
  }

  const linha = (m: MensagemDoPainel, comSituacao = false) => (
    <LinhaMensagem
      key={m.id}
      m={m}
      situacao={comSituacao ? SITUACAO_NOME[m.situacao] : null}
      expandida={aberta === m.id}
      aoExpandir={() => setAberta(aberta === m.id ? null : m.id)}
      podeAbrir={podeAbrir}
      ocupado={ocupado}
      aoCopiar={() => void copiarMensagem(m)}
      aoAbrir={() => void abrirMensagem(m)}
      aoAjustar={() => void abrirAjuste(m)}
      rodape={avisoCopiada(m)}
    />
  );

  const { sugestao } = painel;
  const sugerida = sugestao?.mensagemId
    ? (painel.mensagens.find((m) => m.id === sugestao.mensagemId) ?? null)
    : null;
  const daEtapa = painel.mensagens.filter((m) => m.daEtapa && !m.bloqueio && m.id !== sugerida?.id);
  const situacoes = SITUACOES.filter((s) => painel.mensagens.some((m) => m.situacao === s.id));
  const situacaoAtual = situacao === undefined ? (sugestao?.abrirEm ?? null) : situacao;

  return (
    <div className="flex max-h-[min(75dvh,620px)] min-h-0 flex-col">
      <div className="p-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-tertiary"
            aria-hidden
          />
          <Input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar em todas as mensagens"
            aria-label="Buscar em todas as mensagens"
            className="pl-8"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {!base && (
          <p className="px-1 pb-2 text-xs text-fg-secondary">
            Este lead não tem WhatsApp cadastrado: dá para copiar, mas não para abrir.
          </p>
        )}

        {termo ? (
          achadas.length === 0 ? (
            <p className="px-1 py-3 text-sm text-fg-secondary">Nenhuma mensagem com “{busca.trim()}”.</p>
          ) : (
            <ul>{achadas.map((m) => linha(m, true))}</ul>
          )
        ) : (
          <>
            {sugestao && (
              <section aria-label="Sugerida agora" className="rounded-lg bg-primary-soft p-3">
                <p className="text-xs font-medium text-fg-secondary">Sugerida agora</p>
                {sugerida && (
                  <p className="mt-0.5 text-sm font-semibold text-fg-primary">{sugerida.nome}</p>
                )}
                <p className={cn("text-fg-secondary", sugerida ? "text-xs" : "mt-0.5 text-sm")}>
                  {sugestao.motivo}
                </p>
                {sugerida && (
                  <>
                    <TextoDaMensagem texto={sugerida.texto} className="mt-2 max-h-44 bg-raised" />
                    <FaltaCompletar texto={sugerida.texto} />
                    <div className="mt-2 flex flex-wrap gap-1.5 max-md:[&>button]:min-h-11">
                      <Button
                        variant="outline"
                        disabled={!!ocupado}
                        onClick={() => void copiarMensagem(sugerida)}
                      >
                        {gira(ocupado, sugerida.id, "copiar") ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <Copy />
                        )}
                        Copiar
                      </Button>
                      {podeAbrir && (
                        <Button
                          variant="outline"
                          disabled={!!ocupado}
                          onClick={() => void abrirMensagem(sugerida)}
                        >
                          {gira(ocupado, sugerida.id, "abrir") ? (
                            <Loader2 className="animate-spin" />
                          ) : (
                            <MessageCircle />
                          )}
                          Abrir no WhatsApp
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        disabled={!!ocupado}
                        onClick={() => void abrirAjuste(sugerida)}
                      >
                        Ajustar antes
                      </Button>
                    </div>
                    {avisoCopiada(sugerida)}
                  </>
                )}
              </section>
            )}

            {daEtapa.length > 0 && (
              <section aria-label="Desta etapa" className="mt-3">
                <h3 className="px-1 pb-1 text-xs font-medium text-fg-secondary">
                  Desta etapa: {painel.statusRotulo.toLowerCase()}
                </h3>
                <ul>{daEtapa.map((m) => linha(m))}</ul>
              </section>
            )}

            <section aria-label="Outras situações" className="mt-3">
              <h3 className="px-1 pb-1.5 text-xs font-medium text-fg-secondary">Outras situações</h3>
              <div className="flex flex-wrap gap-1.5 px-1">
                {situacoes.map((s) => {
                  const ativa = situacaoAtual === s.id;
                  return (
                    <Button
                      key={s.id}
                      variant="outline"
                      size="sm"
                      aria-pressed={ativa}
                      onClick={() => setSituacao(ativa ? null : s.id)}
                      className={cn("max-md:min-h-9", ativa && "border-brand bg-selected")}
                    >
                      {s.nome}
                    </Button>
                  );
                })}
              </div>
              {situacaoAtual && (
                <ul className="mt-1.5">
                  {painel.mensagens.filter((m) => m.situacao === situacaoAtual).map((m) => linha(m))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>

      <div className="flex items-center gap-3 border-t border-line-subtle px-3 py-2 text-xs">
        <SoAbrir base={base} aoFechar={aoFechar} />
        {painel.isAdmin && (
          <Link href="/configuracoes/mensagens" className="ml-auto text-text-link hover:underline">
            Editar mensagens
          </Link>
        )}
      </div>
    </div>
  );
}

/** A conversa sem mensagem e sem registro. Continua aqui mesmo se o painel falhar. */
function SoAbrir({ base, aoFechar }: { base: string | null; aoFechar: () => void }) {
  if (!base) return null;
  return (
    <span className="flex items-center gap-3 text-xs">
      <a
        href={base}
        target="_blank"
        rel="noopener noreferrer"
        onClick={aoFechar}
        className="inline-flex items-center gap-1 text-text-link hover:underline"
      >
        <ExternalLink className="size-3.5" aria-hidden />
        Só abrir a conversa
      </a>
      <span className="text-fg-tertiary">não registra contato</span>
    </span>
  );
}

const gira = (o: Ocupado | null, id: string, acao: Ocupado["acao"]) =>
  o?.id === id && o.acao === acao;

/** O texto, com o que falta completar destacado. */
export function TextoDaMensagem({ texto, className }: { texto: string; className?: string }) {
  const partes: ReactNode[] = [];
  let fim = 0;
  for (const p of pendenciasDoTexto(texto)) {
    partes.push(texto.slice(fim, p.inicio));
    partes.push(
      <mark key={p.inicio} className="rounded-sm bg-warning-bg px-0.5 text-warning-fg">
        {p.trecho}
      </mark>,
    );
    fim = p.fim;
  }
  partes.push(texto.slice(fim));
  return (
    <p
      className={cn(
        "overflow-y-auto rounded-md px-2.5 py-2 text-sm leading-5 whitespace-pre-wrap text-fg-primary",
        className,
      )}
    >
      {partes}
    </p>
  );
}

function FaltaCompletar({ texto }: { texto: string }) {
  const faltam = rotulosDasPendencias(pendenciasDoTexto(texto));
  return faltam.length > 0 ? (
    <p className="mt-1.5 text-xs text-warning-fg">Troque antes de enviar: {listarDados(faltam)}.</p>
  ) : null;
}

/** Nome, primeira linha e os dois botões; tocar no nome mostra o texto inteiro. */
function LinhaMensagem({
  m,
  situacao,
  expandida,
  aoExpandir,
  podeAbrir,
  ocupado,
  aoCopiar,
  aoAbrir,
  aoAjustar,
  rodape,
}: {
  m: MensagemDoPainel;
  situacao: string | null;
  expandida: boolean;
  aoExpandir: () => void;
  podeAbrir: boolean;
  ocupado: Ocupado | null;
  aoCopiar: () => void;
  aoAbrir: () => void;
  aoAjustar: () => void;
  rodape: ReactNode;
}) {
  if (m.bloqueio) {
    return (
      <li className="px-1 py-1.5">
        <p className="text-sm text-fg-tertiary">{m.nome}</p>
        <p className="text-xs text-fg-tertiary">Não serve aqui: {m.bloqueio}.</p>
      </li>
    );
  }
  return (
    <li className={cn("rounded-md px-1 py-1", expandida && "bg-sunken")}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={expandida}
          onClick={aoExpandir}
          className="min-w-0 flex-1 rounded-md px-1 py-1 text-left hover:bg-hover"
        >
          <span className="block text-sm font-medium text-fg-primary">{m.nome}</span>
          <span className="block truncate text-xs text-fg-secondary">
            {situacao ? `${situacao} · ` : ""}
            {m.texto.replace(/\s+/g, " ")}
          </span>
        </button>
        <Button
          variant="ghost"
          size="sm"
          className="max-md:min-h-11"
          disabled={!!ocupado}
          onClick={aoCopiar}
          aria-label={`Copiar “${m.nome}”`}
        >
          {gira(ocupado, m.id, "copiar") ? <Loader2 className="animate-spin" /> : "Copiar"}
        </Button>
        {podeAbrir && (
          <Button
            variant="ghost"
            size="sm"
            className="max-md:min-h-11"
            disabled={!!ocupado}
            onClick={aoAbrir}
            aria-label={`Abrir “${m.nome}” no WhatsApp`}
          >
            {gira(ocupado, m.id, "abrir") ? <Loader2 className="animate-spin" /> : "Abrir"}
          </Button>
        )}
      </div>
      {expandida && (
        <div className="space-y-1.5 px-1 pt-1 pb-1.5">
          {m.quandoUsar && <p className="text-xs text-fg-secondary">{m.quandoUsar}</p>}
          <TextoDaMensagem texto={m.texto} className="max-h-52 bg-raised" />
          <FaltaCompletar texto={m.texto} />
          {m.dica && <p className="text-xs text-fg-tertiary">{m.dica}</p>}
          <Button variant="outline" size="sm" disabled={!!ocupado} onClick={aoAjustar}>
            Ajustar antes
          </Button>
        </div>
      )}
      {rodape && <div className="px-1 pb-1">{rodape}</div>}
    </li>
  );
}
