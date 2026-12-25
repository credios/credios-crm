"use client";

import { Download, FileText, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";

import { VoltarProLeadButton } from "./voltar-pro-lead-button";

// A proposta pronta: o PDF na tela, baixar e compartilhar. No celular o
// navegador não mostra PDF dentro da página, então ficam só os botões.

type Props = { leadId: string; cliente: string; numero: string; arquivo: string };

export function PropostaVisualizador({ leadId, cliente, numero, arquivo }: Props) {
  const url = `/api/leads/${leadId}/proposta?numero=${numero}`;
  const [paraCompartilhar, setParaCompartilhar] = useState<File | null>(null);

  // O navegador só deixa compartilhar logo depois do toque: o arquivo já fica pronto.
  useEffect(() => {
    if (typeof navigator.canShare !== "function") return;
    if (!navigator.canShare({ files: [new File([], arquivo, { type: "application/pdf" })] })) return;
    const parar = new AbortController();
    fetch(url, { signal: parar.signal })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => b && setParaCompartilhar(new File([b], arquivo, { type: "application/pdf" })))
      .catch(() => {
        /* sem o arquivo, o botão não aparece; baixar continua funcionando */
      });
    return () => parar.abort();
  }, [url, arquivo]);

  async function compartilhar() {
    if (!paraCompartilhar) return;
    try {
      await navigator.share({ files: [paraCompartilhar] });
    } catch (e) {
      // Fechar a folha de compartilhamento não é erro.
      if ((e as Error).name !== "AbortError") toast.error("Não foi possível compartilhar. Baixe o PDF.");
    }
  }

  return (
    <div data-app="crm" className="flex h-dvh flex-col bg-background">
      <header className="flex flex-wrap items-center gap-3 border-b border-line-subtle px-4 py-3">
        <VoltarProLeadButton leadId={leadId} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold text-fg-primary">Proposta de {cliente}</h1>
          <p className="text-xs text-fg-secondary">{numero}</p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <a href={url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", className: "flex-1 md:hidden" })}>
            <FileText />
            Abrir
          </a>
          {paraCompartilhar && (
            <Button variant="outline" onClick={compartilhar} className="flex-1">
              <Share2 />
              Compartilhar
            </Button>
          )}
          <a href={`${url}&baixar=1`} download={arquivo} className={buttonVariants({ className: "flex-1" })}>
            <Download />
            Baixar PDF
          </a>
        </div>
      </header>

      <iframe src={url} title={`Proposta ${numero}`} className="hidden w-full flex-1 border-0 bg-sunken md:block" />
      <p className="px-4 py-6 text-sm text-fg-secondary md:hidden">
        A proposta está pronta para enviar. Toque em Abrir para conferir antes.
      </p>
    </div>
  );
}
