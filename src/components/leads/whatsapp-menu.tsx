"use client";

import { Check, ChevronDown, Copy, ExternalLink, Loader2, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { whatsappUrl } from "@/lib/formatters/phone";
import { ehMensagemDeQuemConversou } from "@/lib/leads/conversou";
import { abrirWhatsAposAcao, urlWhatsapp } from "@/lib/leads/abrir-whatsapp";
import {
  dadosQueFaltam,
  listarDados,
  motivoMensagemBloqueada,
  ordenarMensagens,
  variaveisSemValor,
} from "@/lib/leads/mensagem-pronta";
import { renderTemplate, type TemplateLeadVars } from "@/lib/templates";
import { cn } from "@/lib/utils";

export type TemplateMenu = {
  id: string;
  nome: string;
  ordem: number;
  conteudo: string;
};

type Props = {
  leadId: string;
  whatsapp: string | null;
  lead: TemplateLeadVars;
  templates: TemplateMenu[];
  /** Nome do status atual ("Aguardando resposta"), para o título da lista. */
  statusRotulo: string;
  /** Quem pode registrar contato (e gerar o link do portal). */
  podeRegistrar: boolean;
  isAdmin: boolean;
};

const nomeLimpo = (t: TemplateMenu) => t.nome.replace(/^\d+\.\s*/, "");

/**
 * Conteúdo do menu do WhatsApp (plano de design, 2.4.5): "Abrir conversa" (não
 * registra nada) e as mensagens prontas do status. Cada linha tem o ícone de
 * copiar (um clique, sem abrir a mensagem); abrir a linha mostra o texto inteiro
 * com "Abrir no WhatsApp e registrar contato".
 */
function ConteudoWhatsapp({
  leadId,
  whatsapp,
  lead,
  templates,
  statusRotulo,
  podeRegistrar,
  isAdmin,
  aoAbrir,
}: Props & { aoAbrir: () => void }) {
  const router = useRouter();
  const base = whatsappUrl(whatsapp);
  const [aberto, setAberto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);

  const jaConversou = !!lead.resumoConversa;
  const ordenados = ordenarMensagens(templates, jaConversou);

  /** Texto final da mensagem, com o link do portal gerado na hora quando houver. */
  async function montarTexto(t: TemplateMenu): Promise<string | null> {
    let links: { docs?: string } | undefined;
    if (t.conteudo.includes("{{link_docs}}")) {
      const res = await fetch(`/api/leads/${leadId}/portal`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json().catch(() => ({}))) as { url?: string };
      if (!res.ok || !json.url) {
        toast.error("Não foi possível gerar o link do portal. Tente de novo.");
        return null;
      }
      links = { docs: json.url };
    }
    const texto = renderTemplate(t.conteudo, lead, links);
    const sobrou = variaveisSemValor(texto);
    if (sobrou.length > 0) {
      toast.error("Não foi possível montar a mensagem.", {
        description: `Faltou preencher ${sobrou.join(", ")}. Avise o admin para ajustar a mensagem.`,
      });
      return null;
    }
    return texto;
  }

  async function abrirERegistrar(t: TemplateMenu) {
    if (!base) return;
    setOcupado(t.id);
    const ok = await abrirWhatsAposAcao(async () => {
      const texto = await montarTexto(t);
      if (!texto) return false;
      const res = await fetch(`/api/leads/${leadId}/interacoes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tipo: "whatsapp_enviado",
          conteudo: `Mensagem pronta enviada pelo WhatsApp — "${nomeLimpo(t)}".`,
          metadata: { ficha: true, mensagem: texto },
        }),
      });
      if (!res.ok) {
        toast.error("Não foi possível registrar o contato. Use “Registrar contato” no cabeçalho.");
        return false;
      }
      return urlWhatsapp(base, texto);
    });
    setOcupado(null);
    if (ok) {
      toast.success("Contato registrado.");
      aoAbrir();
      router.refresh();
    }
  }

  /**
   * Copia a mensagem com um clique. Com dado em branco ainda copia (o consultor
   * às vezes completa à mão), mas avisa o que falta: sai um "—" no texto.
   */
  async function copiar(t: TemplateMenu) {
    setOcupado(`copiar-${t.id}`);
    const texto = await montarTexto(t);
    setOcupado(null);
    if (!texto) return;
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      toast.error("Não foi possível copiar. Abra a mensagem, selecione o texto e copie à mão.");
      return;
    }
    setCopiado(t.id);
    setTimeout(() => setCopiado((atual) => (atual === t.id ? null : atual)), 2000);
    const faltam = dadosQueFaltam(t.conteudo, lead);
    if (faltam.length > 0) {
      toast.warning(`Mensagem copiada, mas falta ${listarDados(faltam)}.`, {
        description: "No texto aparece “—” no lugar. Complete antes de enviar.",
        duration: 8000,
      });
    } else {
      toast.success(`“${nomeLimpo(t)}” copiada.`);
    }
  }

  return (
    <div className="flex max-h-[min(70dvh,560px)] flex-col">
      <div className="overflow-y-auto">
        {base ? (
          <a
            href={base}
            target="_blank"
            rel="noopener noreferrer"
            onClick={aoAbrir}
            className="flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-fg-primary hover:bg-hover md:min-h-9"
          >
            <ExternalLink className="size-4 text-fg-secondary" aria-hidden />
            Abrir conversa
            <span className="ml-auto text-xs font-normal text-fg-tertiary">não registra contato</span>
          </a>
        ) : (
          <p className="px-3 py-2 text-sm text-fg-secondary">Este lead não tem WhatsApp cadastrado.</p>
        )}

        <div className="mt-1 border-t border-line-subtle px-3 pt-3 pb-1">
          <p className="text-xs font-medium text-fg-secondary">Mensagens prontas — {statusRotulo}</p>
        </div>

        {ordenados.length === 0 ? (
          <p className="px-3 py-2 text-sm text-fg-secondary">
            Nenhuma mensagem pronta para este status.
          </p>
        ) : (
          <ul className="px-1 pb-1">
            {ordenados.map((t) => {
              const bloqueio = motivoMensagemBloqueada(t.conteudo, {
                podeGerarLinkDocs: podeRegistrar,
                conversouComHeloisa: jaConversou,
              });
              const sugerida = !bloqueio && jaConversou && ehMensagemDeQuemConversou(t.conteudo);
              const faltam = dadosQueFaltam(t.conteudo, lead);
              const texto = renderTemplate(t.conteudo, lead);
              const expandido = aberto === t.id && !bloqueio;
              const copiando = ocupado === `copiar-${t.id}`;
              const jaCopiado = copiado === t.id;
              return (
                <li key={t.id}>
                  <div className="flex items-start gap-0.5">
                    <button
                      type="button"
                      disabled={!!bloqueio}
                      aria-expanded={expandido}
                      onClick={() => setAberto(expandido ? null : t.id)}
                      className={cn(
                        "flex min-w-0 flex-1 flex-col gap-0.5 rounded-md px-2 py-2 text-left hover:bg-hover disabled:cursor-not-allowed disabled:hover:bg-transparent",
                        expandido && "bg-hover",
                      )}
                    >
                      <span className={cn("text-sm font-medium", bloqueio ? "text-fg-tertiary" : "text-fg-primary")}>
                        {nomeLimpo(t)}
                        {sugerida && (
                          <Badge variant="outline" className="ml-2">
                            Sugerida
                          </Badge>
                        )}
                      </span>
                      {bloqueio ? (
                        <span className="text-xs text-fg-tertiary">Indisponível: {bloqueio}.</span>
                      ) : (
                        <>
                          {!expandido && (
                            <span className="line-clamp-2 text-xs text-fg-secondary">{texto}</span>
                          )}
                          {faltam.length > 0 && (
                            <span className="text-xs text-fg-tertiary">Falta {listarDados(faltam)}.</span>
                          )}
                        </>
                      )}
                    </button>
                    {!bloqueio && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="mt-1 size-11 md:size-7"
                        aria-label={`Copiar “${nomeLimpo(t)}”`}
                        title="Copiar mensagem"
                        disabled={ocupado !== null}
                        onClick={() => void copiar(t)}
                      >
                        {copiando ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : jaCopiado ? (
                          <Check className="size-4 text-success-fg" />
                        ) : (
                          <Copy className="size-4" />
                        )}
                      </Button>
                    )}
                  </div>
                  {expandido && (
                    <div className="space-y-2 px-2 pb-2">
                      <p className="whitespace-pre-wrap rounded-md bg-sunken p-2.5 text-sm leading-5 text-fg-primary">
                        {texto}
                      </p>
                      {podeRegistrar && base && faltam.length === 0 && (
                        <Button
                          size="sm"
                          variant="tonal"
                          disabled={ocupado !== null}
                          onClick={() => void abrirERegistrar(t)}
                        >
                          {ocupado === t.id ? <Loader2 className="animate-spin" /> : <MessageCircle />}
                          Abrir no WhatsApp e registrar contato
                        </Button>
                      )}
                      {faltam.length > 0 && (
                        <p className="text-xs text-fg-secondary">
                          Complete {listarDados(faltam)} no cadastro para abrir direto no WhatsApp. Copiar
                          funciona, mas o texto sai com “—”.
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {isAdmin && (
        <div className="border-t border-line-subtle px-3 py-2">
          <Link
            href="/configuracoes/mensagens"
            className="text-xs text-text-link hover:underline"
          >
            Editar mensagens
          </Link>
        </div>
      )}
    </div>
  );
}

/** Botão "WhatsApp ▾" do cabeçalho: popover de 420 px. */
export function WhatsappMenu(props: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger
        render={
          <Button variant="outline" data-atalho="whatsapp" title="WhatsApp (W)">
            <MessageCircle />
            WhatsApp
            <ChevronDown className="size-3.5 text-fg-tertiary" aria-hidden />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-[420px] max-w-[calc(100vw-2rem)] p-0">
        <ConteudoWhatsapp {...props} aoAbrir={() => setAberto(false)} />
      </PopoverContent>
    </Popover>
  );
}

/** Mesma lista numa folha de baixo, para a barra de ações do celular. */
export function WhatsappFolha({
  gatilho,
  ...props
}: Props & { gatilho: (abrir: () => void) => ReactNode }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      {gatilho(() => setAberto(true))}
      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent side="bottom" className="max-h-[85dvh] rounded-t-xl pb-[env(safe-area-inset-bottom)]">
          <SheetHeader className="pb-0">
            <SheetTitle>WhatsApp</SheetTitle>
          </SheetHeader>
          <ConteudoWhatsapp {...props} aoAbrir={() => setAberto(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}
