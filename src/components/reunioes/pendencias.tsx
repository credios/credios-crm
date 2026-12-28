"use client";

import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatPhoneBr, whatsappUrl } from "@/lib/formatters/phone";
import { SAIDA_MIN, type PendenciaReuniao } from "@/lib/reunioes/desfecho";
import { abrirRegistroDaReuniao, EVENTO_REGISTRAR_REUNIAO, type ReuniaoParaRegistrar } from "@/lib/reunioes/evento";
import {
  ADIAMENTOS_MAX,
  adiar,
  lerMemoria,
  sairPorUmTempo,
  telaDaPendencia,
} from "@/lib/reunioes/tela";
import { cn } from "@/lib/utils";

import { lerRascunho, RegistroReuniaoForm } from "./registro-form";

// Reunião que terminou sem registro (owner, 25/12/2026): na primeira meia hora
// nada cobra (só a ficha do cliente oferece o registro); depois a faixa no topo
// vai de âmbar a vermelho; com 1 hora de expediente a janela abre a cada
// tela; com 4 horas o CRM pausa até registrar. Só as próprias reuniões cobram;
// admin e gerente veem as da equipe em vermelho no kanban.
//
// Tudo falha para o lado de não travar: sem resposta do servidor, nada cobre a
// tela. A ficha do próprio cliente nunca é coberta.

const INTERVALO_MS = 60_000;

type Dados = { itens: PendenciaReuniao[]; outraReuniaoPerto: boolean; trava: boolean };
type Aberta = { reuniao: ReuniaoParaRegistrar; modo: "pedida" | "janela" | "pausa"; registrada: boolean };

const Contexto = createContext<Map<string, PendenciaReuniao>>(new Map());

/** A reunião sem registro deste lead, se houver. */
export function usePendenciaDoLead(leadId: string): PendenciaReuniao | null {
  return useContext(Contexto).get(leadId) ?? null;
}

const MostraRegistro = createContext<(mostra: boolean) => void>(() => {});

/**
 * A ficha avisa que já tem o botão de registrar à vista; sem isso (o próximo
 * passo é outro, ou o lead é de outra pessoa), a faixa aparece também nela.
 */
export function useRegistroNaTela(mostra: boolean): void {
  const avisar = useContext(MostraRegistro);
  useLayoutEffect(() => {
    if (!mostra) return;
    avisar(true);
    return () => avisar(false);
  }, [mostra, avisar]);
}

const digitando = () => {
  const el = document.activeElement;
  return (
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && el.value.length > 0) ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
};

export function PendenciasReuniao({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [dados, setDados] = useState<Dados | null>(null);
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [registroNaTela, setRegistroNaTela] = useState(false);
  /** Ditando ou gravando: fechar agora perderia o que a pessoa falou. */
  const [ocupado, setOcupado] = useState(false);
  /** Já decidiu se a janela abre nesta tela (só na chegada, nunca no meio do uso). */
  const decididoEm = useRef<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const res = await fetch("/api/reunioes/pendentes", { cache: "no-store" });
      setDados(res.ok ? ((await res.json()) as Dados) : null);
    } catch {
      // Sem rede: ninguém fica preso a um dado velho.
      setDados(null);
    }
  }, []);

  useEffect(() => {
    const seVisivel = () => document.visibilityState === "visible" && void carregar();
    seVisivel();
    const t = setInterval(seVisivel, INTERVALO_MS);
    document.addEventListener("visibilitychange", seVisivel);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", seVisivel);
    };
  }, [carregar]);

  // Qualquer tela pode pedir o registro (ficha, Minha mesa, etapa recusada).
  useEffect(() => {
    const abrir = (e: Event) => {
      const reuniao = (e as CustomEvent<ReuniaoParaRegistrar>).detail;
      if (reuniao?.reuniaoId) setAberta({ reuniao, modo: "pedida", registrada: false });
    };
    window.addEventListener(EVENTO_REGISTRAR_REUNIAO, abrir);
    return () => window.removeEventListener(EVENTO_REGISTRAR_REUNIAO, abrir);
  }, []);

  // Uma por vez, a mais antiga primeiro.
  const minhas = dados?.itens.filter((i) => i.minha) ?? [];
  const cobradas = minhas.filter((i) => i.nivel !== "aviso");
  const alvo = cobradas[0] ?? null;
  // Na ficha do cliente a faixa é dele, a menos que o botão de registrar já esteja à vista.
  const daFicha = minhas.find((i) => pathname === `/leads/${i.leadId}`) ?? null;
  const naFaixa = daFicha && !registroNaTela ? daFicha : alvo !== daFicha ? alvo : null;
  const outras = cobradas.filter((i) => i !== naFaixa).length;

  useEffect(() => {
    if (!dados) return;
    const chegando = decididoEm.current !== pathname;
    decididoEm.current = pathname;
    if (!alvo) return;
    const tela = telaDaPendencia({
      nivel: alvo.nivel,
      trava: dados.trava,
      outraReuniaoPerto: dados.outraReuniaoPerto,
      naFichaDoCliente: pathname === `/leads/${alvo.leadId}`,
      chegando,
      digitando: !chegando && digitando(),
      memoria: lerMemoria(alvo.reuniaoId),
      agora: Date.now(),
    });
    if (tela === "nada") return;
    // Resposta a dados que chegaram do servidor, não derivação de estado.
    setAberta((atual) => {
      const nova = { reuniao: alvo, modo: tela, registrada: false } as const;
      if (!atual) return nova;
      if (atual.registrada) return atual;
      // A janela vira pausa; a pausa de uma reunião já resolvida dá lugar à próxima.
      const trocou = atual.modo === "pausa" && atual.reuniao.reuniaoId !== alvo.reuniaoId;
      return trocou || (atual.modo === "janela" && tela === "pausa") ? nova : atual;
    });
  }, [dados, alvo, pathname]);

  const porLead = useMemo(() => new Map((dados?.itens ?? []).map((i) => [i.leadId, i])), [dados]);

  function fechar() {
    // Fechar a janela que abriu sozinha é o mesmo que adiar.
    if (aberta && aberta.modo === "janela" && !aberta.registrada) adiar(aberta.reuniao.reuniaoId);
    const recarregar = aberta?.registrada;
    setAberta(null);
    if (recarregar) router.refresh();
  }

  async function sair() {
    if (!aberta) return;
    const { reuniaoId } = aberta.reuniao;
    sairPorUmTempo(reuniaoId);
    setAberta(null);
    void fetch(`/api/reunioes/${reuniaoId}/saida`, { method: "POST" }).catch(() => {});
    toast.info(`Liberado por ${SAIDA_MIN} minutos.`, { description: "Depois disso, o registro volta para a tela." });
  }

  // A pausa some na ficha do cliente e quando alguém registrou por outra aba (a
  // menos que haja texto ou ditado em andamento: aí a pessoa decide).
  const emPausa = aberta?.modo === "pausa" && !aberta.registrada;
  const registradaPorFora =
    emPausa && dados !== null && !dados.itens.some((i) => i.reuniaoId === aberta.reuniao.reuniaoId);
  const some =
    emPausa &&
    (pathname === `/leads/${aberta.reuniao.leadId}` ||
      (registradaPorFora && !ocupado && !lerRascunho(aberta.reuniao.reuniaoId)));
  const janela = some ? null : aberta;
  // Outra reunião chegando, trava desligada ou servidor sem resposta: a tela
  // cheia vira uma janela comum, que dá para fechar.
  const pausa =
    emPausa && !some && !registradaPorFora && dados !== null && dados.trava && !dados.outraReuniaoPerto;
  const link = janela ? whatsappUrl(janela.reuniao.leadWhatsapp) : null;
  const adiamentos = janela?.modo === "janela" ? lerMemoria(janela.reuniao.reuniaoId).adiamentos : 0;

  return (
    <MostraRegistro.Provider value={setRegistroNaTela}>
      <Contexto.Provider value={porLead}>
        {naFaixa && !janela && <Faixa pendencia={naFaixa} outras={outras} trava={dados?.trava ?? false} />}
        {children}
        <Dialog
          open={janela !== null}
          onOpenChange={(abre, { reason }) => {
            if (abre || pausa) return;
            if (ocupado) return void toast.info("Termine o ditado antes de fechar.");
            // Registrada, falta a mensagem ao cliente: um Esc ou um clique fora não a joga fora.
            if (janela?.registrada && (reason === "escape-key" || reason === "outside-press")) return;
            fechar();
          }}
        >
          {janela && (
            <DialogContent
              showCloseButton={!pausa}
              className={cn(
                pausa &&
                  "inset-0 h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 content-center-safe justify-items-center rounded-none border-0 bg-danger-bg sm:max-w-none",
              )}
            >
              <div className={cn("grid gap-4", pausa && "w-full max-w-[520px] rounded-2xl border border-danger-border bg-raised p-5 shadow-elev-popover")}>
                <DialogHeader>
                  <DialogTitle className="pr-8">
                    {janela.registrada
                      ? "Reunião registrada"
                      : pausa
                        ? "O CRM está em pausa até você registrar esta reunião"
                        : `Como foi a reunião com ${janela.reuniao.leadNome}?`}
                  </DialogTitle>
                  <DialogDescription>
                    {janela.registrada
                      ? "Falta só mandar o combinado ao cliente."
                      : pausa
                        ? `${janela.reuniao.leadNome}, ${janela.reuniao.quando}. Leva menos de um minuto: conte em poucas frases, ou dite.`
                        : janela.reuniao.antecipada
                          ? `Estava marcada para ${janela.reuniao.quando}. Ao registrar, o cliente não recebe mais o lembrete.`
                          : `Reunião de ${janela.reuniao.quando}. Conte em poucas frases, ou dite.`}
                  </DialogDescription>
                </DialogHeader>
                <RegistroReuniaoForm
                  key={janela.reuniao.reuniaoId}
                  reuniao={janela.reuniao}
                  onOcupado={setOcupado}
                  onRegistrada={() => {
                    setAberta((a) => (a ? { ...a, registrada: true } : a));
                    void carregar();
                  }}
                  onConcluir={() => {
                    setAberta(null);
                    void carregar();
                    router.refresh();
                  }}
                />
                {janela.modo === "janela" && !janela.registrada && !ocupado && adiamentos < ADIAMENTOS_MAX && (
                  <Button variant="ghost" onClick={fechar}>
                    Lembrar em 15 minutos
                  </Button>
                )}
                {pausa && (
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-line-subtle pt-3 text-sm">
                    {link && (
                      <a href={link} target="_blank" rel="noopener noreferrer" className="text-text-link hover:underline">
                        WhatsApp do cliente: {formatPhoneBr(janela.reuniao.leadWhatsapp!)}
                      </a>
                    )}
                    {janela.reuniao.abreFicha && (
                      <Link
                        href={`/leads/${janela.reuniao.leadId}`}
                        onClick={() => setAberta(null)}
                        className="text-text-link hover:underline"
                      >
                        Abrir a ficha
                      </Link>
                    )}
                    <button type="button" onClick={() => void sair()} className="text-fg-secondary hover:underline">
                      Preciso de {SAIDA_MIN} minutos
                    </button>
                  </div>
                )}
              </div>
            </DialogContent>
          )}
        </Dialog>
      </Contexto.Provider>
    </MostraRegistro.Provider>
  );
}

/* ── A faixa ── */

const TOM = {
  aviso: { fundo: "bg-sunken border-line-subtle", texto: "text-fg-primary", barra: "bg-fg-tertiary" },
  atencao: { fundo: "bg-warning-bg border-warning-border", texto: "text-warning-fg", barra: "bg-warning" },
  urgente: { fundo: "bg-danger-bg border-danger-border", texto: "text-danger-fg", barra: "bg-danger" },
  travado: { fundo: "bg-danger-solid border-danger-solid", texto: "text-white", barra: "bg-white" },
} as const;

function Faixa({ pendencia: p, outras, trava }: { pendencia: PendenciaReuniao; outras: number; trava: boolean }) {
  const tom = TOM[p.nivel];
  const nota =
    p.nivel === "aviso"
      ? null
      : p.nivel === "travado"
        ? "O prazo para registrar já passou."
        : p.nivel === "urgente" && trava
          ? `O CRM entra em pausa ${p.travaQuando}.`
          : "Este cliente fica parado até o registro.";
  return (
    <div role="status" data-faixa-reuniao className={cn("mb-4 overflow-hidden rounded-lg border", tom.fundo)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <CalendarClock aria-hidden className={cn("size-4 shrink-0", tom.texto)} />
        <p className={cn("min-w-0 flex-1 text-sm", tom.texto)}>
          <span className="font-medium">
            Como foi a reunião com {p.leadNome}, {p.quando}?
          </span>{" "}
          {nota}
          {outras > 0 && ` Mais ${outras} ${outras === 1 ? "reunião espera" : "reuniões esperam"} registro.`}
        </p>
        <Button variant="outline" size="sm" onClick={() => abrirRegistroDaReuniao(p)}>
          Registrar
        </Button>
      </div>
      <div aria-hidden className="h-0.5">
        <div className={cn("h-full transition-[width] duration-500", tom.barra)} style={{ width: `${p.progresso * 100}%` }} />
      </div>
    </div>
  );
}
