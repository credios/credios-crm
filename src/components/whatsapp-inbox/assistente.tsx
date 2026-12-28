"use client";

import { Bot, Loader2 } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { LIMITE_ORIENTACAO } from "@/lib/whatsapp/assistente/limites";
import type { AssistenteDaTela } from "@/lib/whatsapp/inbox/tipos";

/** Lança em caso de erro: o diálogo fica aberto com o texto. */
export type MudarAssistente = (p: { ligado: boolean; orientacao?: string }) => Promise<void>;

/** Liga o assistente (ou troca a orientação) nesta conversa. */
export function DialogoAssistente({
  atual,
  esperando,
  onMudar,
  children,
}: {
  atual: AssistenteDaTela;
  /** O cliente está sem resposta: ao ligar, ela já sai. */
  esperando: boolean;
  onMudar: MudarAssistente;
  children: (abrir: () => void) => ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [orientacao, setOrientacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const ligado = atual.acao === "ligado";

  async function salvar() {
    setSalvando(true);
    try {
      await onMudar({ ligado: true, orientacao: orientacao.trim() });
      setAberto(false);
    } catch {
      // Quem chama já mostrou o erro.
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      {children(() => {
        setOrientacao(atual.orientacao);
        setAberto(true);
      })}
      <Dialog open={aberto} onOpenChange={(o) => !salvando && setAberto(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ligado ? "Orientação do assistente" : "Ligar o assistente nesta conversa"}</DialogTitle>
            <DialogDescription>
              Ele responde este cliente em seu nome, pelo seu número, a qualquer hora. Só nesta conversa, e só quando o
              cliente escreve.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="orientacao-assistente">O que ele deve fazer (opcional)</Label>
            <Textarea
              id="orientacao-assistente"
              value={orientacao}
              onChange={(e) => setOrientacao(e.target.value)}
              maxLength={LIMITE_ORIENTACAO}
              rows={4}
              placeholder="Ex.: confirme de quem é o imóvel e mande o link dos documentos. Não fale de renda."
            />
          </div>
          <p className="text-xs text-fg-secondary">
            Ele para e avisa você por e-mail se o cliente pedir ligação ou condição especial, perguntar se fala com um
            robô ou trouxer algo que só você responde. Se você escrever na conversa, ele também sai.
          </p>
          {esperando && !ligado ? (
            <p className="text-xs text-fg-secondary">
              O cliente está esperando resposta: ao ligar, o assistente já responde.
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button onClick={() => void salvar()} disabled={salvando}>
              {salvando ? <Loader2 aria-hidden className="animate-spin" /> : null}
              {ligado ? "Salvar" : "Ligar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Faixa abaixo do cabeçalho: assistente ligado, ou por que ele parou. */
export function FaixaAssistente({
  atual,
  esperando,
  onMudar,
}: {
  atual: AssistenteDaTela;
  esperando: boolean;
  onMudar: MudarAssistente;
}) {
  const [desligando, setDesligando] = useState(false);
  if (atual.acao === "desligado") return null;
  const ligado = atual.acao === "ligado";

  async function desligar() {
    setDesligando(true);
    await onMudar({ ligado: false }).catch(() => {});
    setDesligando(false);
  }

  return (
    <div
      role="status"
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-2 border-b border-line-subtle px-3 py-1.5 text-xs",
        ligado ? "bg-primary-soft text-primary-soft-fg" : "bg-warning-bg text-warning-fg",
      )}
    >
      <Bot aria-hidden className="size-4 shrink-0" />
      <p className={cn("min-w-0 flex-1 basis-60", ligado && "line-clamp-2")}>
        <span className="font-medium">
          {ligado ? "Assistente ligado." : `O assistente parou: ${atual.motivo ?? "a conversa voltou para você"}.`}
        </span>{" "}
        {ligado ? atual.orientacao || "Responde em seu nome nesta conversa." : atual.nota}
      </p>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <DialogoAssistente atual={atual} esperando={esperando} onMudar={onMudar}>
          {(abrir) => (
            <Button variant="ghost" size="sm" onClick={abrir} disabled={desligando}>
              {ligado ? "Orientação" : "Religar"}
            </Button>
          )}
        </DialogoAssistente>
        <Button variant="ghost" size="sm" onClick={() => void desligar()} disabled={desligando}>
          {ligado ? "Desligar" : "Dispensar"}
        </Button>
      </div>
    </div>
  );
}
