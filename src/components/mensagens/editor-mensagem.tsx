"use client";

import { ArrowLeft, Copy, Loader2, MessageCircle } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { listarDados, pendenciasDoTexto, rotulosDasPendencias } from "@/lib/leads/mensagem-pronta";

/** O WhatsApp aceita 4096 caracteres; o servidor recusa acima de 4000. */
const TEXTO_MAX = 4000;

/**
 * "Ajustar antes": o texto inteiro, pronto para mexer, e a lista do que falta
 * completar. Tocar num item seleciona o trecho. Falta algo? O botão diz "assim
 * mesmo": avisa, mas não trava.
 */
export function EditorMensagem({
  nome,
  dica,
  texto,
  aoMudar,
  podeAbrir,
  rotuloAbrir,
  ocupado,
  aoVoltar,
  aoCopiar,
  aoAbrir,
}: {
  nome: string;
  dica: string | null;
  texto: string;
  aoMudar: (texto: string) => void;
  podeAbrir: boolean;
  /** O que o botão de abrir faz, quando não é só abrir. */
  rotuloAbrir?: string;
  ocupado: "copiar" | "abrir" | "ja_enviei" | null;
  aoVoltar: () => void;
  aoCopiar: () => void;
  aoAbrir: () => void;
}) {
  const campo = useRef<HTMLTextAreaElement>(null);
  const pendencias = pendenciasDoTexto(texto);
  const faltam = rotulosDasPendencias(pendencias);

  // Quem tocou em "Ajustar antes" quer escrever: abre com o primeiro trecho a
  // trocar já selecionado, ou com o cursor no fim do texto.
  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    const primeira = pendenciasDoTexto(el.value)[0];
    el.focus();
    el.setSelectionRange(primeira?.inicio ?? el.value.length, primeira?.fim ?? el.value.length);
  }, []);

  function irPara(rotulo: string) {
    const p = pendencias.find((x) => x.trecho === `[${rotulo}]`);
    const el = campo.current;
    if (!p || !el) return;
    el.focus();
    el.setSelectionRange(p.inicio, p.fim);
  }

  return (
    <div className="space-y-2.5 p-3">
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" aria-label="Voltar às mensagens" onClick={aoVoltar}>
          <ArrowLeft />
        </Button>
        <p className="min-w-0 flex-1 text-sm font-semibold text-fg-primary">{nome}</p>
      </div>
      {dica && <p className="text-xs text-fg-secondary">{dica}</p>}
      <Textarea
        ref={campo}
        value={texto}
        onChange={(e) => aoMudar(e.target.value)}
        aria-label="Texto da mensagem"
        maxLength={TEXTO_MAX}
        className="max-h-[40dvh] min-h-40 overflow-y-auto leading-5"
      />
      {faltam.length > 0 && (
        <div className="rounded-md bg-warning-bg px-2.5 py-2" role="status">
          <p className="text-xs font-medium text-warning-fg">
            Troque antes de enviar: {listarDados(faltam)}.
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {faltam.map((f) => (
              <Button key={f} variant="outline" size="sm" onClick={() => irPara(f)}>
                {f}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2 max-md:[&>button]:min-h-11 max-md:[&>button]:flex-1">
        <Button variant="outline" disabled={!!ocupado || !texto.trim()} onClick={aoCopiar}>
          {ocupado === "copiar" ? <Loader2 className="animate-spin" /> : <Copy />}
          {faltam.length > 0 ? "Copiar assim mesmo" : "Copiar"}
        </Button>
        {podeAbrir && (
          <Button variant="tonal" disabled={!!ocupado || !texto.trim()} onClick={aoAbrir}>
            {ocupado === "abrir" ? <Loader2 className="animate-spin" /> : <MessageCircle />}
            {rotuloAbrir ?? (faltam.length > 0 ? "Abrir assim mesmo" : "Abrir no WhatsApp")}
          </Button>
        )}
      </div>
    </div>
  );
}
