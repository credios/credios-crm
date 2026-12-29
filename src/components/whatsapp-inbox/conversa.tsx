"use client";

import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  Mic,
  MoreHorizontal,
  Paperclip,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { StatusBadge } from "@/components/leads/status-badge";
import { Confirmar } from "@/components/shared/confirmar";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { URL_DO_AUDIO } from "@/lib/whatsapp/audios/roteiros";
import { LIMITE_LEGENDA, tamanhoLegivel, TIPOS_DO_SELETOR } from "@/lib/whatsapp/inbox/anexos";
import { LIMITE_TEXTO } from "@/lib/whatsapp/inbox/regras";
import type {
  AssistenteDaTela,
  ConversaResumo,
  LeadDaConversa,
  MensagemInbox,
  ParceiroDaConversa,
} from "@/lib/whatsapp/inbox/tipos";

import { DialogoAudio } from "./audios";
import { DialogoAssistente, FaixaAssistente, type MudarAssistente } from "./assistente";
import {
  andamentoDoParceiro,
  diaDe,
  faltaPara,
  hora,
  rotuloDia,
  telefoneLegivel,
  tipoDeParceiro,
  type RotulosParceiro,
} from "./formatos";

export type MensagemTela = MensagemInbox & {
  /** Enviando (ainda sem resposta do servidor). */
  pendente?: boolean;
  /** Não saiu: motivo para mostrar e opção de tentar de novo. */
  falhou?: string | null;
  /** O arquivo que está saindo daqui: aparece na hora e serve para tentar de novo. */
  arquivo?: File | null;
};

export type DetalheConversa = {
  conversa: ConversaResumo;
  leads: LeadDaConversa[];
  /** Número da Credios da conversa ("principal" = Heloísa). */
  numero: string;
  /** Número de outra pessoa: só leitura (ela responde pelo celular). */
  somenteLeitura: boolean;
  /** Só no número de quem está usando; null = sem assistente aqui. */
  assistente: AssistenteDaTela | null;
  mensagens: MensagemTela[];
  anteriores: string | null;
};

const URL_RE = /(https?:\/\/[^\s<>"]+)/g;

/** Texto com links clicáveis (o React já escapa o resto). */
function comLinks(texto: string): ReactNode[] {
  return texto.split(URL_RE).map((parte, i) =>
    i % 2 === 1 ? (
      <a
        key={i}
        href={parte}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all text-text-link underline underline-offset-2"
      >
        {parte}
      </a>
    ) : (
      <Fragment key={i}>{parte}</Fragment>
    ),
  );
}

function urlMidia(id: string, baixar = false): string {
  return `/api/admin/whatsapp/midia/${encodeURIComponent(id)}${baixar ? "?baixar=1" : ""}`;
}

/** Foto que ainda está neste computador (escolhida ou saindo). */
function FotoLocal({ arquivo, className }: { arquivo: File; className?: string }) {
  const mostrar = useCallback(
    (el: HTMLImageElement | null) => {
      if (!el) return;
      const url = URL.createObjectURL(arquivo);
      el.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [arquivo],
  );
  // eslint-disable-next-line @next/next/no-img-element -- arquivo local, não passa pelo otimizador
  return <img ref={mostrar} alt="" className={className} />;
}

function Midia({ m }: { m: MensagemTela }) {
  if (m.arquivo) {
    return m.arquivo.type.startsWith("image/") ? (
      <FotoLocal arquivo={m.arquivo} className="mb-1 max-h-72 max-w-full rounded-lg object-contain" />
    ) : (
      <span className="mb-1 flex items-center gap-2 rounded-lg bg-background px-2.5 py-2 text-sm text-fg-primary">
        <FileText aria-hidden className="size-4 shrink-0 text-fg-tertiary" />
        <span className="min-w-0 truncate">{m.arquivo.name}</span>
      </span>
    );
  }
  if (!m.midia) return null;
  const { mime, nome } = m.midia;
  // HEIC (foto de iPhone mandada como arquivo) não abre no navegador: baixa.
  const imagem = mime.startsWith("image/") && !/hei[cf]/.test(mime);
  if (imagem) {
    return (
      <a href={urlMidia(m.midia.id)} target="_blank" rel="noopener noreferrer" className="mb-1 block">
        {/* eslint-disable-next-line @next/next/no-img-element -- link assinado e de curta duração, não passa pelo otimizador */}
        <img
          src={urlMidia(m.midia.id)}
          alt="Foto enviada no WhatsApp"
          loading="lazy"
          className="max-h-72 max-w-full rounded-lg object-contain"
        />
      </a>
    );
  }
  const rotulo = nome || (mime === "application/pdf" ? "Documento PDF" : "Foto (formato do iPhone)");
  return (
    <a
      href={urlMidia(m.midia.id, !mime.startsWith("application/pdf"))}
      target="_blank"
      rel="noopener noreferrer"
      className="mb-1 flex items-center gap-2 rounded-lg bg-background px-2.5 py-2 text-sm text-fg-primary hover:bg-hover"
    >
      <FileText aria-hidden className="size-4 shrink-0 text-fg-tertiary" />
      <span className="min-w-0 truncate">{rotulo}</span>
    </a>
  );
}

/** Áudio com a voz do Gabriel: dá para ouvir e para ler o que ele diz. */
function AudioNosso({ m }: { m: MensagemTela }) {
  if (!m.audio) return null;
  return (
    <div className="py-0.5">
      <audio
        controls
        preload="none"
        src={URL_DO_AUDIO}
        className="h-9 w-64 max-w-full"
      />
      <details className="mt-1 text-xs text-fg-secondary">
        <summary className="cursor-pointer">Ler o que o áudio diz</summary>
        <p className="mt-1 whitespace-pre-wrap break-words">{m.texto?.replace(/^🎤\s*/u, "")}</p>
      </details>
    </div>
  );
}

function Entrega({ m }: { m: MensagemTela }) {
  if (m.entrada) return null;
  // Do celular do consultor o Meta não manda entregue/lido: sem tique.
  if (m.autor === "consultor") return null;
  if (m.pendente || m.entrega === "enviando") return <Clock aria-label="Enviando" className="size-3" />;
  if (m.falhou || m.entrega === "failed") {
    return (
      <span title={m.falhou ?? m.entregaErro ?? "Não entregue"}>
        <AlertCircle aria-label="Não entregue" className="size-3 text-danger-fg" />
      </span>
    );
  }
  if (m.entrega === "played") return <Mic aria-label="Ouvido" className="size-3.5 text-brand" />;
  if (m.entrega === "read") return <CheckCheck aria-label="Lida" className="size-3.5 text-brand" />;
  if (m.entrega === "delivered") return <CheckCheck aria-label="Entregue" className="size-3.5" />;
  return <Check aria-label="Enviada" className="size-3.5" />;
}

function nomeDoAutor(m: MensagemTela, rotuloNumero: string): string {
  if (m.autor === "heloisa") return "Heloísa";
  if (m.autor === "assistente") return `${rotuloNumero} (assistente)`;
  if (m.autor === "consultor") return `${rotuloNumero} (celular)`;
  return m.autorNome ?? "Equipe";
}

function Bolha({
  m,
  mostrarAutor,
  rotuloNumero,
  onTentarDeNovo,
  onDescartar,
}: {
  m: MensagemTela;
  mostrarAutor: boolean;
  rotuloNumero: string;
  onTentarDeNovo: (m: MensagemTela) => void;
  onDescartar: (m: MensagemTela) => void;
}) {
  const saida = !m.entrada;
  return (
    <div className={cn("flex flex-col", saida ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[min(78%,36rem)] rounded-2xl px-3 py-1.5 text-sm leading-5 text-fg-primary",
          saida ? "rounded-br-sm bg-primary-soft" : "rounded-bl-sm bg-muted",
          m.pendente && "opacity-70",
        )}
      >
        {saida && mostrarAutor ? (
          <p className="mb-0.5 text-2xs font-medium text-fg-secondary">{nomeDoAutor(m, rotuloNumero)}</p>
        ) : null}
        <Midia m={m} />
        <AudioNosso m={m} />
        {m.texto && !m.audio ? <p className="whitespace-pre-wrap break-words">{comLinks(m.texto)}</p> : null}
        <p className="mt-0.5 flex items-center justify-end gap-1 text-2xs tabular-nums text-fg-tertiary">
          {hora(m.criadoEm)}
          <Entrega m={m} />
        </p>
      </div>
      {!m.falhou && m.entrega === "failed" && m.entregaErro && !m.entrada ? (
        <p className="mt-1 max-w-[min(78%,36rem)] text-right text-2xs text-danger-fg">{m.entregaErro}</p>
      ) : null}
      {m.falhou ? (
        <div className="mt-1 flex max-w-[min(78%,36rem)] flex-wrap items-center justify-end gap-x-2 text-2xs text-danger-fg">
          <span>{m.falhou}</span>
          <button type="button" className="font-medium underline" onClick={() => onTentarDeNovo(m)}>
            Tentar de novo
          </button>
          <button type="button" className="text-fg-secondary underline" onClick={() => onDescartar(m)}>
            Descartar
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** O que "Excluir" faz com esta conversa, em uma frase para o diálogo. */
function textoExclusao(d: DetalheConversa): string {
  const volta = "Se a pessoa escrever de novo, a conversa volta só com o que for novo.";
  if (d.numero === "principal" && d.leads.length > 0) {
    return `A conversa some da caixa de entrada. As mensagens continuam na ficha do lead (aba Conversa); as de antes do cadastro, se houver, são apagadas. ${volta}`;
  }
  return `As mensagens e os arquivos desta conversa são apagados do CRM. Não dá para desfazer. ${volta}`;
}

/** Mensagem do cliente sem resposta, e ainda dá para responder (24h). */
function esperandoNaJanela(c: DetalheConversa["conversa"]): boolean {
  return c.esperando && !!c.janelaFechaEm && Date.parse(c.janelaFechaEm) > Date.now();
}

function Cabecalho({
  d,
  rotuloNumero,
  onVoltar,
  onResolver,
  onArquivar,
  onExcluir,
  onAssistente,
  resolvendo,
}: {
  d: DetalheConversa;
  rotuloNumero: string;
  onVoltar: () => void;
  onResolver: () => void;
  onArquivar: (arquivar: boolean) => void;
  onExcluir: () => Promise<void>;
  onAssistente: MudarAssistente;
  resolvendo: boolean;
}) {
  const c = d.conversa;
  const lead = d.leads[0] ?? null;
  const telefone = telefoneLegivel(c.telefone);
  const novoLead = `/leads/novo?${new URLSearchParams({
    whatsapp: c.telefone ? `+${c.telefone}` : "",
    nome: c.nomePerfil ?? "",
  }).toString()}`;
  return (
    <div className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line-subtle px-3 py-2">
      <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={onVoltar} aria-label="Voltar para a lista">
        <ArrowLeft />
      </Button>
      <div className="min-w-0 flex-1">
        {/* No celular o status desce uma linha, para o nome caber. */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 sm:flex-nowrap">
          <p className="max-w-full truncate text-sm font-medium text-fg-primary">{c.nome}</p>
          {lead ? <StatusBadge status={lead.status} className="shrink-0" /> : null}
        </div>
        <p className="truncate text-xs text-fg-tertiary">
          {d.numero === "principal" ? "" : `${rotuloNumero} · `}
          {telefone}
          {lead?.consultorNome
            ? ` · com ${lead.consultorNome}`
            : lead
              ? " · sem dono"
              : c.parceiro?.parceiroId
                ? ""
                : " · sem cadastro"}
          {d.leads.length > 1 ? ` · ${d.leads.length} cadastros com este número` : ""}
          {c.arquivada ? " · arquivada" : ""}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {/* No celular os botões viram só ícone, para o nome caber. */}
        {lead && d.assistente?.acao === "desligado" ? (
          <DialogoAssistente
            atual={d.assistente}
            esperando={esperandoNaJanela(c)}
            podeAbrir={!c.ultimaEntradaEm || (!!c.janelaFechaEm && !c.esperando)}
            onMudar={onAssistente}
          >
            {(abrir) => (
              <Button
                variant="ghost"
                size="sm"
                onClick={abrir}
                aria-label="Ligar o assistente"
                title="O assistente responde este cliente em seu nome"
              >
                <Bot aria-hidden />
                <span className="hidden lg:inline">Assistente</span>
              </Button>
            )}
          </DialogoAssistente>
        ) : null}
        {c.esperando ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={onResolver}
            disabled={resolvendo}
            aria-label="Marcar como resolvida"
            title="Tira a conversa de Esperando sem precisar responder"
          >
            <CheckCircle2 aria-hidden />
            <span className="hidden lg:inline">Marcar como resolvida</span>
          </Button>
        ) : null}
        {lead ? (
          <Link
            href={`/leads/${lead.id}`}
            aria-label="Abrir ficha do lead"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ExternalLink aria-hidden />
            <span className="hidden sm:inline">Abrir ficha</span>
          </Link>
        ) : c.parceiro?.parceiroId ? null : (
          <Link
            href={novoLead}
            aria-label="Criar lead com este número"
            className={buttonVariants({ variant: "tonal", size: "sm" })}
          >
            <UserPlus aria-hidden />
            <span className="hidden sm:inline">Criar lead</span>
          </Link>
        )}
        <Confirmar
          titulo="Excluir conversa?"
          descricao={textoExclusao(d)}
          rotulo="Excluir"
          destrutivo
          onConfirmar={onExcluir}
        >
          {(abrirConfirmacao) => (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="icon-sm" aria-label="Mais ações da conversa">
                    <MoreHorizontal />
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="min-w-48">
                <DropdownMenuItem onClick={() => onArquivar(!c.arquivada)}>
                  {c.arquivada ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
                  {c.arquivada ? "Desarquivar" : "Arquivar conversa"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={abrirConfirmacao}>
                  <Trash2 aria-hidden />
                  Excluir conversa…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </Confirmar>
      </div>
    </div>
  );
}

/** Conversa de parceiro: quem é, em que etapa está e quem conduz. */
function FaixaParceiro({
  p,
  titulo,
  rotulos,
  onDevolver,
  devolvendo,
}: {
  p: ParceiroDaConversa;
  /** Nome que já está no cabeçalho: aqui só se repete quando é outro (o do lead). */
  titulo: string;
  rotulos: RotulosParceiro;
  onDevolver: () => void;
  devolvendo: boolean;
}) {
  return (
    <div className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-x-3 border-b border-line-subtle px-3 py-1">
      <p className="min-w-0 text-xs text-fg-secondary">
        {tipoDeParceiro(p)}
        {p.nome && p.nome !== titulo ? `: ${p.nome}` : ""} · {andamentoDoParceiro(p, rotulos)}
        {p.parceiroId ? (
          <>
            {" · "}
            <Link href={`/parceiros/${p.parceiroId}`} className="whitespace-nowrap text-text-link hover:underline">
              Abrir ficha
            </Link>
          </>
        ) : null}
      </p>
      {p.situacao === "humano" ? (
        <Button
          variant="ghost"
          size="sm"
          className="-mx-2.5"
          onClick={onDevolver}
          disabled={devolvendo}
          title="A Heloísa volta a responder na próxima mensagem da pessoa"
        >
          Devolver para a Heloísa
        </Button>
      ) : null}
    </div>
  );
}

/** Número acompanhado: no lugar do campo de resposta, o aviso de só leitura. */
function SoLeitura({ rotuloNumero }: { rotuloNumero: string }) {
  return (
    <div className="shrink-0 border-t border-line-subtle px-4 py-3 text-xs text-fg-secondary">
      Só leitura: {rotuloNumero} responde pelo celular. O que ele manda de lá aparece aqui.
    </div>
  );
}

/** O arquivo escolhido, antes de enviar: confere se é o certo e dá para tirar. */
function AnexoEscolhido({ arquivo, onRemover }: { arquivo: File; onRemover: () => void }) {
  return (
    <div className="mb-2 flex w-fit max-w-full items-center gap-2 rounded-lg border border-line bg-muted py-1 pl-2 pr-1">
      {arquivo.type.startsWith("image/") ? (
        <FotoLocal arquivo={arquivo} className="size-10 shrink-0 rounded object-cover" />
      ) : (
        <FileText aria-hidden className="size-4 shrink-0 text-fg-tertiary" />
      )}
      <p className="min-w-0 text-xs text-fg-primary">
        <span className="block truncate">{arquivo.name}</span>
        <span className="text-2xs tabular-nums text-fg-tertiary">{tamanhoLegivel(arquivo.size)}</span>
      </p>
      <Button variant="ghost" size="icon-sm" onClick={onRemover} aria-label={`Remover ${arquivo.name}`} title="Remover">
        <X />
      </Button>
    </div>
  );
}

function Compositor({
  c,
  rascunho,
  onRascunho,
  anexo,
  onAnexo,
  onEnviar,
  onEnviarAudio,
  agora,
  assistenteLigado,
}: {
  c: ConversaResumo;
  rascunho: string;
  onRascunho: (t: string) => void;
  anexo: File | null;
  onAnexo: (arquivo: File | null) => void;
  onEnviar: (t: string) => void;
  onEnviarAudio: (() => void) | null;
  agora: Date;
  assistenteLigado: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const aberta = !!c.janelaFechaEm && Date.parse(c.janelaFechaEm) > agora.getTime();
  const texto = rascunho;
  const limite = anexo ? LIMITE_LEGENDA : LIMITE_TEXTO;
  const valido = (anexo !== null || texto.trim().length > 0) && texto.trim().length <= limite;
  const comHeloisa = c.leadId || c.parceiro?.situacao === "ativa" || c.parceiro?.situacao === "concluida";

  // No computador o cursor já vai para a resposta; no celular não (abriria o
  // teclado em cima da conversa).
  useEffect(() => {
    if (aberta && window.matchMedia("(min-width: 768px)").matches) {
      ref.current?.focus({ preventScroll: true });
    }
  }, [c.chave, aberta]);

  function enviar() {
    if (!valido) return;
    onEnviar(texto.trim());
    onRascunho("");
    ref.current?.focus();
  }

  function onEscolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    // Limpa: escolher o mesmo arquivo depois de remover precisa valer de novo.
    e.target.value = "";
    if (!arquivo) return;
    onAnexo(arquivo);
    ref.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter envia; Shift+Enter quebra a linha (como no WhatsApp Web).
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      enviar();
    }
  }

  if (!aberta) {
    return (
      <div className="shrink-0 border-t border-line-subtle px-4 py-3 text-xs text-fg-secondary">
        {c.ultimaEntradaEm
          ? "Já passaram 24h da última mensagem do cliente. O WhatsApp só deixa responder depois que ele escrever de novo."
          : "O cliente ainda não escreveu para o número da Credios, então o WhatsApp não deixa mandar mensagem livre."}
      </div>
    );
  }

  return (
    <div className="shrink-0 border-t border-line-subtle px-3 pb-3 pt-2">
      <p className="mb-1.5 text-2xs text-fg-tertiary">
        Dá para responder por mais {faltaPara(c.janelaFechaEm!, agora)} (24h desde a última mensagem do cliente).
        {assistenteLigado
          ? " Se você mandar algo, o assistente sai da conversa."
          : comHeloisa
            ? " Responder daqui tira a Heloísa da conversa."
            : ""}
      </p>
      {anexo ? <AnexoEscolhido arquivo={anexo} onRemover={() => onAnexo(null)} /> : null}
      <div className="flex items-end gap-2">
        <input ref={seletor} type="file" accept={TIPOS_DO_SELETOR} onChange={onEscolher} className="hidden" tabIndex={-1} />
        <Button
          variant="ghost"
          size="icon"
          onClick={() => seletor.current?.click()}
          aria-label="Anexar foto ou PDF"
          title="Anexar foto ou PDF"
        >
          <Paperclip />
        </Button>
        {onEnviarAudio ? (
          <DialogoAudio assistenteLigado={assistenteLigado} onEnviar={onEnviarAudio}>
            {(abrir) => (
              <Button
                variant="ghost"
                size="icon"
                onClick={abrir}
                aria-label="Mandar o áudio que explica a Credios"
                title="Mandar o áudio que explica a Credios"
              >
                <Mic />
              </Button>
            )}
          </DialogoAudio>
        ) : null}
        <Textarea
          ref={ref}
          value={texto}
          onChange={(e) => onRascunho(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={anexo ? "Legenda (opcional)" : "Mensagem"}
          aria-label={anexo ? "Legenda do arquivo" : "Mensagem"}
          rows={1}
          maxLength={LIMITE_TEXTO}
          className="max-h-40 min-h-(--control-h) resize-none overflow-y-auto py-1.5"
        />
        <Button onClick={enviar} disabled={!valido}>
          Enviar
        </Button>
      </div>
      {texto.length > limite - Math.min(400, limite / 4) ? (
        <p className={cn("mt-1 text-right text-2xs tabular-nums", valido ? "text-fg-tertiary" : "text-danger-fg")}>
          {anexo && !valido ? "Com arquivo, o texto precisa ser mais curto. " : ""}
          {texto.length.toLocaleString("pt-BR")} / {limite.toLocaleString("pt-BR")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Separador de dia antes da primeira mensagem de cada dia e nome de quem
 * mandou só quando muda (como no WhatsApp).
 */
function agrupar(mensagens: MensagemTela[]): { m: MensagemTela; novoDia: boolean; mostrarAutor: boolean }[] {
  let diaAnterior = "";
  let autorAnterior = "";
  return mensagens.map((m) => {
    const dia = diaDe(m.criadoEm);
    const novoDia = dia !== diaAnterior;
    const autor = m.entrada ? "cliente" : `${m.autor}:${m.autorNome ?? ""}`;
    const mostrarAutor = novoDia || autor !== autorAnterior;
    diaAnterior = dia;
    autorAnterior = autor;
    return { m, novoDia, mostrarAutor };
  });
}

const SEM_MENSAGENS: MensagemTela[] = [];

/** Painel da conversa aberta: cabeçalho, mensagens (rolagem) e campo de resposta. */
export function PainelConversa({
  detalhe,
  rotuloNumero,
  rotulosParceiro,
  carregando,
  erro,
  carregandoAnteriores,
  agora,
  rascunho,
  onRascunho,
  anexo,
  onAnexo,
  onEnviar,
  onEnviarAudio,
  onTentarDeNovo,
  onDescartar,
  onCarregarAnteriores,
  onVoltar,
  onResolver,
  onArquivar,
  onExcluir,
  onAssistente,
  resolvendo,
  onDevolver,
  devolvendo,
}: {
  detalhe: DetalheConversa | null;
  /** Nome do número escolhido ("Credios", "Rodrigo"). */
  rotuloNumero: string;
  rotulosParceiro: RotulosParceiro;
  carregando: boolean;
  erro: string | null;
  carregandoAnteriores: boolean;
  agora: Date;
  rascunho: string;
  onRascunho: (t: string) => void;
  /** Foto ou PDF escolhido nesta conversa, ainda não enviado. */
  anexo: File | null;
  onAnexo: (arquivo: File | null) => void;
  onEnviar: (texto: string) => void;
  /** Mandar o áudio que explica a Credios. Null onde a voz não é a de quem responde. */
  onEnviarAudio: (() => void) | null;
  onTentarDeNovo: (m: MensagemTela) => void;
  onDescartar: (m: MensagemTela) => void;
  /** true se chegaram mensagens (a rolagem então mantém o lugar). */
  onCarregarAnteriores: () => Promise<boolean>;
  onVoltar: () => void;
  onResolver: () => void;
  onArquivar: (arquivar: boolean) => void;
  onExcluir: () => Promise<void>;
  onAssistente: MudarAssistente;
  resolvendo: boolean;
  /** Conversa de parceiro com a equipe: a Heloísa volta a responder. */
  onDevolver: () => void;
  devolvendo: boolean;
}) {
  const rolagem = useRef<HTMLDivElement>(null);
  const pertoDoFim = useRef(true);
  // Carregando as anteriores: altura e primeira mensagem de antes. O ajuste só
  // vale quando a primeira mudou (chegaram as antigas), não para mensagem nova
  // que chegue embaixo no meio-tempo.
  const alturaAntesDeCarregar = useRef<{ altura: number; primeiraId: string | null } | null>(null);
  const ultimaVista = useRef<{ chave: string | null; ultimaId: string | null }>({ chave: null, ultimaId: null });
  const [novasAbaixo, setNovasAbaixo] = useState(false);

  const chave = detalhe?.conversa.chave ?? null;
  const mensagens = detalhe?.mensagens ?? SEM_MENSAGENS;
  const ultima = mensagens[mensagens.length - 1] ?? null;

  const irParaOFim = useCallback((suave = false) => {
    const el = rolagem.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: suave ? "smooth" : "auto" });
    setNovasAbaixo(false);
  }, []);

  // Rolagem: conversa nova → fim; mensagens antigas carregadas → mantém o
  // lugar; mensagem nova → desce se a pessoa já estava no fim (ou se foi ela
  // quem mandou), senão mostra o botão "novas mensagens".
  useLayoutEffect(() => {
    const el = rolagem.current;
    if (!el) return;
    const antes = ultimaVista.current;
    const prepend = alturaAntesDeCarregar.current;
    if (prepend && antes.chave === chave && (mensagens[0]?.id ?? null) !== prepend.primeiraId) {
      el.scrollTop += el.scrollHeight - prepend.altura;
      alturaAntesDeCarregar.current = null;
    } else if (antes.chave !== chave) {
      alturaAntesDeCarregar.current = null;
      el.scrollTop = el.scrollHeight;
      pertoDoFim.current = true;
      setNovasAbaixo(false);
    } else if (ultima && ultima.id !== antes.ultimaId) {
      // Desce sozinho se a pessoa já estava no fim ou se foi ela quem mandou.
      if (pertoDoFim.current || ultima.autor === "equipe") irParaOFim(true);
      else setNovasAbaixo(true);
    }
    ultimaVista.current = { chave, ultimaId: ultima?.id ?? null };
  }, [chave, ultima, mensagens, irParaOFim]);

  async function carregarAnteriores() {
    const el = rolagem.current;
    if (!el || carregandoAnteriores || !detalhe?.anteriores) return;
    alturaAntesDeCarregar.current = { altura: el.scrollHeight, primeiraId: mensagens[0]?.id ?? null };
    const chegou = await onCarregarAnteriores();
    // Nada chegou (erro): o ajuste não pode sobrar para a próxima mensagem.
    if (!chegou) alturaAntesDeCarregar.current = null;
  }

  // Rolar até o topo busca as anteriores sozinho, mas no máximo a cada 3 s
  // (se a busca falhar, não fica tentando a cada movimento da rolagem).
  const ultimaBuscaPorRolagem = useRef(0);
  function onScroll() {
    const el = rolagem.current;
    if (!el) return;
    pertoDoFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (pertoDoFim.current) setNovasAbaixo(false);
    if (
      el.scrollTop < 60 &&
      detalhe?.anteriores &&
      !carregandoAnteriores &&
      Date.now() - ultimaBuscaPorRolagem.current > 3000
    ) {
      ultimaBuscaPorRolagem.current = Date.now();
      void carregarAnteriores();
    }
  }

  if (!detalhe) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-fg-tertiary">
        {carregando ? (
          <Loader2 aria-label="Carregando" className="size-5 animate-spin" />
        ) : erro ? (
          <span className="text-danger-fg">{erro}</span>
        ) : (
          "Escolha uma conversa à esquerda."
        )}
      </div>
    );
  }

  const itens = agrupar(mensagens);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Cabecalho
        d={detalhe}
        rotuloNumero={rotuloNumero}
        onVoltar={onVoltar}
        onResolver={onResolver}
        onArquivar={onArquivar}
        onExcluir={onExcluir}
        onAssistente={onAssistente}
        resolvendo={resolvendo}
      />
      {detalhe.assistente ? (
        <FaixaAssistente
          atual={detalhe.assistente}
          esperando={esperandoNaJanela(detalhe.conversa)}
          onMudar={onAssistente}
        />
      ) : null}
      {detalhe.conversa.parceiro ? (
        <FaixaParceiro
          p={detalhe.conversa.parceiro}
          titulo={detalhe.conversa.nome}
          rotulos={rotulosParceiro}
          onDevolver={onDevolver}
          devolvendo={devolvendo}
        />
      ) : null}
      <div className="relative min-h-0 flex-1">
        <div
          ref={rolagem}
          onScroll={onScroll}
          className="h-full overflow-y-auto px-3 py-3 md:px-6"
          aria-live="polite"
          aria-relevant="additions"
        >
          {detalhe.anteriores ? (
            <div className="mb-3 flex justify-center">
              <Button variant="ghost" size="sm" onClick={() => void carregarAnteriores()} disabled={carregandoAnteriores}>
                {carregandoAnteriores ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Mensagens anteriores
              </Button>
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            {itens.map(({ m, novoDia, mostrarAutor }) => {
              return (
                <Fragment key={m.id}>
                  {novoDia ? (
                    <div className="my-2 flex justify-center">
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-2xs font-medium text-fg-secondary">
                        {rotuloDia(m.criadoEm, agora)}
                      </span>
                    </div>
                  ) : null}
                  <Bolha
                    m={m}
                    mostrarAutor={mostrarAutor}
                    rotuloNumero={rotuloNumero}
                    onTentarDeNovo={onTentarDeNovo}
                    onDescartar={onDescartar}
                  />
                </Fragment>
              );
            })}
          </div>
        </div>
        {novasAbaixo ? (
          <Button
            variant="outline"
            size="sm"
            className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-background"
            onClick={() => irParaOFim(true)}
          >
            <ArrowDown aria-hidden />
            Novas mensagens
          </Button>
        ) : null}
      </div>
      {detalhe.somenteLeitura ? (
        <SoLeitura rotuloNumero={rotuloNumero} />
      ) : (
        <Compositor
          c={detalhe.conversa}
          rascunho={rascunho}
          onRascunho={onRascunho}
          anexo={anexo}
          onAnexo={onAnexo}
          onEnviar={onEnviar}
          onEnviarAudio={onEnviarAudio}
          agora={agora}
          assistenteLigado={detalhe.assistente?.acao === "ligado"}
        />
      )}
    </div>
  );
}
