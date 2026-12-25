"use client";

import { ChevronDown, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";

import { PainelDeMensagens } from "@/components/mensagens/painel-mensagens";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { PainelMensagens } from "@/lib/mensagens/tipos";

type Props = {
  leadId: string;
  whatsapp: string | null;
  /** Null: não deu para montar com a página; o painel busca ao abrir. */
  painel: PainelMensagens | null;
};

/** Botão "WhatsApp ▾" do cabeçalho: o painel de mensagens num popover. */
export function WhatsappMenu({ leadId, whatsapp, painel }: Props) {
  const router = useRouter();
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
      <PopoverContent align="end" className="w-[440px] max-w-[calc(100vw-2rem)] p-0">
        <PainelDeMensagens
          leadId={leadId}
          whatsapp={whatsapp}
          inicial={painel}
          aoRegistrar={() => {
            setAberto(false);
            router.refresh();
          }}
          aoFechar={() => setAberto(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

/** O mesmo painel numa folha de baixo, para a barra de ações do celular. */
export function WhatsappFolha({
  leadId,
  whatsapp,
  painel,
  gatilho,
}: Props & { gatilho: (abrir: () => void) => ReactNode }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  return (
    <>
      {gatilho(() => setAberto(true))}
      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent
          side="bottom"
          // O foco no campo de busca abriria o teclado por cima das mensagens.
          initialFocus={titulo}
          className="max-h-[88dvh] gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)]"
        >
          <SheetHeader className="pb-1">
            <SheetTitle ref={titulo} tabIndex={-1} className="outline-none">
              Mensagens
            </SheetTitle>
          </SheetHeader>
          <PainelDeMensagens
            leadId={leadId}
            whatsapp={whatsapp}
            inicial={painel}
            aoRegistrar={() => {
              setAberto(false);
              router.refresh();
            }}
            aoFechar={() => setAberto(false)}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
