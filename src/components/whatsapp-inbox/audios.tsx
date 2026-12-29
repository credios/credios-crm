"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AUDIO, URL_DO_AUDIO } from "@/lib/whatsapp/audios/roteiros";

/** O áudio pronto, com a voz do Gabriel, que explica a Credios: ouvir e mandar nesta conversa. */
export function DialogoAudio({
  assistenteLigado,
  onEnviar,
  children,
}: {
  assistenteLigado: boolean;
  onEnviar: () => void;
  children: (abrir: () => void) => ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      {children(() => setAberto(true))}
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{AUDIO.titulo}</DialogTitle>
            <DialogDescription>
              Áudio com a sua voz. Chega ao cliente como mensagem de voz.
              {assistenteLigado ? " O assistente sai da conversa, como quando você escreve." : ""}
            </DialogDescription>
          </DialogHeader>
          <audio controls preload="none" src={URL_DO_AUDIO} className="h-9 w-full" />
          <p className="max-h-[40vh] overflow-y-auto text-sm text-fg-secondary">{AUDIO.texto}</p>
          <DialogFooter>
            <Button
              onClick={() => {
                setAberto(false);
                onEnviar();
              }}
            >
              Enviar áudio
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
