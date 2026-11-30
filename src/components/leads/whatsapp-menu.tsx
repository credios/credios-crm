"use client";

import { ChevronDown, Copy, ExternalLink, Loader2, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { whatsappUrl } from "@/lib/formatters/phone";
import { abrirWhatsAposAcao, urlWhatsapp } from "@/lib/leads/abrir-whatsapp";
import { motivoMensagemIndisponivel, variaveisSemValor } from "@/lib/leads/mensagem-pronta";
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

/**
 * Conteúdo do menu do WhatsApp (plano de design, 2.4.5): "Abrir conversa" (não
 * registra nada) e as mensagens prontas do status. Escolher uma abre o texto
 * inteiro com "Abrir no WhatsApp e registrar contato" e "Só copiar".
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

  const ordenados = [...templates].sort((a, b) => a.ordem - b.ordem);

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
          conteudo: `Mensagem pronta enviada pelo WhatsApp — "${t.nome.replace(/^\d+\.\s*/, "")}".`,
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

  async function copiar(t: TemplateMenu) {
    setOcupado(`copiar-${t.id}`);
    const texto = await montarTexto(t);
    setOcupado(null);
    if (!texto) return;
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Mensagem copiada.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto e copie à mão.");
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
              const motivo = motivoMensagemIndisponivel(t.conteudo, lead, {
                podeGerarLinkDocs: podeRegistrar,
              });
              const texto = renderTemplate(t.conteudo, lead);
              const expandido = aberto === t.id && !motivo;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    disabled={!!motivo}
                    aria-expanded={expandido}
                    onClick={() => setAberto(expandido ? null : t.id)}
                    className={cn(
                      "flex w-full flex-col gap-0.5 rounded-md px-2 py-2 text-left hover:bg-hover disabled:cursor-not-allowed disabled:hover:bg-transparent",
                      expandido && "bg-hover",
                    )}
                  >
                    <span className={cn("text-sm font-medium", motivo ? "text-fg-tertiary" : "text-fg-primary")}>
                      {t.nome.replace(/^\d+\.\s*/, "")}
                    </span>
                    {motivo ? (
                      <span className="text-xs text-fg-tertiary">Indisponível: {motivo}.</span>
                    ) : (
                      !expandido && (
                        <span className="line-clamp-2 text-xs text-fg-secondary">{texto}</span>
                      )
                    )}
                  </button>
                  {expandido && (
                    <div className="space-y-2 px-2 pb-2">
                      <p className="whitespace-pre-wrap rounded-md bg-sunken p-2.5 text-sm leading-5 text-fg-primary">
                        {texto}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {podeRegistrar && base && (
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
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={ocupado !== null}
                          onClick={() => void copiar(t)}
                        >
                          {ocupado === `copiar-${t.id}` ? <Loader2 className="animate-spin" /> : <Copy />}
                          Só copiar
                        </Button>
                      </div>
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
