"use client";

import { Loader2, Mic, RotateCcw, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Passou disso, a gravação para sozinha e transcreve o que tem. */
const MAX_SEGUNDOS = 180;
const FORMATOS = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

const GUARDADO = "O que você falou está guardado: toque em Tentar de novo, ou escreva.";

const relogio = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

type Props = {
  /** Texto transcrito, para juntar ao que já está escrito. */
  onTexto: (texto: string) => void;
  /** Gravando ou transcrevendo: a tela segura o botão de registrar. */
  onOcupado?: (ocupado: boolean) => void;
  disabled?: boolean;
};

/**
 * Botão "Ditar": grava pelo microfone e devolve o texto. O áudio só fica na
 * tela, e só enquanto a transcrição não der certo (para tentar de novo).
 */
export function BotaoDitar({ onTexto, onOcupado, disabled }: Props) {
  const [estado, setEstado] = useState<"parado" | "gravando" | "transcrevendo">("parado");
  const [segundos, setSegundos] = useState(0);
  const gravador = useRef<MediaRecorder | null>(null);
  const descartar = useRef(false);
  /** Não deu para transcrever: guarda para tentar de novo sem falar tudo outra vez. */
  const [semTexto, setSemTexto] = useState<Blob | null>(null);

  useEffect(() => onOcupado?.(estado !== "parado"), [estado, onOcupado]);

  // Fechou a tela no meio: solta o microfone e não transcreve.
  useEffect(
    () => () => {
      descartar.current = true;
      if (gravador.current?.state === "recording") gravador.current.stop();
      gravador.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const parar = useCallback(() => {
    if (gravador.current?.state === "recording") gravador.current.stop();
  }, []);

  useEffect(() => {
    if (estado !== "gravando") return;
    const inicio = Date.now();
    const t = setInterval(() => {
      const s = Math.floor((Date.now() - inicio) / 1000);
      setSegundos(s);
      if (s >= MAX_SEGUNDOS) parar();
    }, 250);
    return () => clearInterval(t);
  }, [estado, parar]);

  async function transcrever(audio: Blob) {
    setEstado("transcrevendo");
    try {
      const res = await fetch("/api/reunioes/ditado", {
        method: "POST",
        headers: { "content-type": audio.type || "audio/webm" },
        body: audio,
      });
      const json = (await res.json().catch(() => ({}))) as { texto?: string; error?: string };
      if (descartar.current) return;
      setSemTexto(res.ok && json.texto ? null : audio);
      if (res.ok && json.texto) onTexto(json.texto);
      else toast.error(json.error ?? "Não consegui transcrever agora.", { description: GUARDADO });
    } catch {
      if (descartar.current) return;
      setSemTexto(audio);
      toast.error("Sem conexão para transcrever.", { description: GUARDADO });
    } finally {
      if (!descartar.current) setEstado("parado");
    }
  }

  async function gravar() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Este navegador não grava áudio.", {
        description: "No celular, use o microfone do próprio teclado.",
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = FORMATOS.find((f) => MediaRecorder.isTypeSupported(f));
      const g = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
      const partes: Blob[] = [];
      g.ondataavailable = (e) => e.data.size && partes.push(e.data);
      g.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (!descartar.current) void transcrever(new Blob(partes, { type: g.mimeType || mimeType }));
      };
      descartar.current = false;
      gravador.current = g;
      g.start();
      setSegundos(0);
      setSemTexto(null);
      setEstado("gravando");
    } catch (e) {
      const negado = e instanceof DOMException && e.name === "NotAllowedError";
      toast.error(negado ? "O microfone está bloqueado para o CRM." : "Não encontrei um microfone.", {
        description: negado ? "Libere no cadeado, ao lado do endereço do site." : undefined,
      });
    }
  }

  if (estado === "gravando") {
    return (
      <Button type="button" variant="destructive" onClick={parar} aria-label="Parar de ditar">
        <Square className="fill-current" />
        Parar
        <span className="tabular-nums">{relogio(segundos)}</span>
      </Button>
    );
  }
  if (estado === "transcrevendo") {
    return (
      <Button type="button" variant="outline" disabled>
        <Loader2 className="animate-spin" />
        Escrevendo…
      </Button>
    );
  }
  return (
    <span className="flex gap-2">
      {semTexto && (
        <Button type="button" variant="outline" onClick={() => void transcrever(semTexto)} disabled={disabled}>
          <RotateCcw />
          Tentar de novo
        </Button>
      )}
      <Button type="button" variant="outline" onClick={() => void gravar()} disabled={disabled}>
        <Mic />
        Ditar
      </Button>
    </span>
  );
}
