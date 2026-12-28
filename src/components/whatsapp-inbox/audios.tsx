"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AUDIO_IDS, AUDIOS, urlDoAudio, type AudioId } from "@/lib/whatsapp/audios/roteiros";

/** Os áudios prontos, com a voz do Gabriel: ouvir e mandar um nesta conversa. */
export function DialogoAudios({
  assistenteLigado,
  onEnviar,
  children,
}: {
  assistenteLigado: boolean;
  onEnviar: (audio: AudioId) => void;
  children: (abrir: () => void) => ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      {children(() => setAberto(true))}
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Mandar um áudio com a sua voz</DialogTitle>
            <DialogDescription>
              Chega ao cliente como mensagem de voz, na hora em que você tocar em Enviar.
              {assistenteLigado ? " O assistente sai da conversa, como quando você escreve." : ""}
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-[60vh] divide-y divide-line-subtle overflow-y-auto">
            {AUDIO_IDS.map((id) => (
              <li key={id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-fg-primary">{AUDIOS[id].titulo}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setAberto(false);
                      onEnviar(id);
                    }}
                  >
                    Enviar
                  </Button>
                </div>
                <audio controls preload="none" src={urlDoAudio(id, "consultor")} className="h-9 w-full" />
                <details className="text-xs text-fg-secondary">
                  <summary className="cursor-pointer">Ler o que o áudio diz</summary>
                  <p className="mt-1">{AUDIOS[id].texto.consultor}</p>
                </details>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
