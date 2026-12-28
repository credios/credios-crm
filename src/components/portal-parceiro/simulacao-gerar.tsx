"use client";

import { FileDown, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { focarPrimeiroErro } from "./simulacao-pecas";
import { urlDoCadastro, urlDoPdf } from "./simulacao-urls";

// O que os dois simuladores do portal têm em comum: gerar o PDF no servidor,
// mostrar os erros por campo e o que fazer com a simulação pronta.

type Gerada = { id: string; codigo: string };

/** Baixa sem sair da página, mesmo se o PDF falhar. Os botões ficam para o navegador que segurar. */
function baixar(id: string) {
  const link = document.createElement("a");
  link.href = `${urlDoPdf(id)}?download=1`;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

/** `raiz`: onde procurar o primeiro campo com erro. */
export function useGerarSimulacao(raiz: React.RefObject<HTMLElement | null>) {
  const router = useRouter();
  const [gerada, setGerada] = useState<Gerada | null>(null);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  // Sobe a cada recusa: leva a pessoa ao primeiro campo com erro.
  const [recusas, setRecusas] = useState(0);

  useEffect(() => {
    if (recusas > 0) focarPrimeiroErro(raiz.current);
  }, [recusas, raiz]);

  function recusar(mensagem: string | null, porCampo: Record<string, string>) {
    setErro(mensagem);
    setCampos(porCampo);
    setRecusas((n) => n + 1);
  }

  /** Mudou um dado: o PDF gerado deixa de ser o que está na tela, e o erro do campo sai. */
  function mudou(campo: string) {
    setGerada(null);
    setErro(null);
    setCampos((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== campo)));
  }

  /** `faltas`: o que a tela já sabe que está errado, para não ir ao servidor à toa. */
  async function gerar(corpo: Record<string, unknown>, faltas: Record<string, string | undefined>) {
    const pendentes = Object.fromEntries(
      Object.entries(faltas).filter((f): f is [string, string] => Boolean(f[1])),
    );
    if (Object.keys(pendentes).length > 0) return recusar(null, pendentes);

    setErro(null);
    setCampos({});
    setGerando(true);
    try {
      const res = await fetch("/api/portal-parceiro/simulacoes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: Gerada;
        error?: string;
        campos?: Record<string, string>;
      };
      if (res.ok && json.data) {
        setGerada(json.data);
        baixar(json.data.id);
        // Traz a lista e as condições em vigor.
        router.refresh();
      } else {
        recusar(json.error ?? "Não foi possível gerar a simulação. Tente de novo.", json.campos ?? {});
      }
    } catch {
      recusar("Falha de conexão. Confira a internet e tente de novo. O que você digitou continua aqui.", {});
    }
    setGerando(false);
  }

  return { gerada, gerando, erro, campos, mudou, gerar };
}

export function CartaoPdf({
  gerador: { gerada, gerando, erro, campos },
  quem,
  onGerar,
  children,
}: {
  gerador: ReturnType<typeof useGerarSimulacao>;
  /** "cliente" ou "condomínio", para os textos. */
  quem: "cliente" | "condomínio";
  onGerar: () => void;
  children: React.ReactNode;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (gerada) titulo.current?.focus();
  }, [gerada]);

  return (
    <Card className="order-5">
      <CardHeader>
        <CardTitle className="text-base">
          <h2 ref={titulo} tabIndex={-1} className="outline-none">
            {gerada ? `Simulação ${gerada.codigo} pronta` : "Gerar o PDF"}
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {gerada && (
          <div className="mb-5 grid gap-2">
            <a
              href={`${urlDoPdf(gerada.id)}?download=1`}
              className={cn(buttonVariants(), "h-11 sm:h-9")}
            >
              <FileDown aria-hidden /> Baixar o PDF
            </a>
            <a
              href={urlDoPdf(gerada.id)}
              target="_blank"
              rel="noopener"
              className={cn(buttonVariants({ variant: "outline" }), "h-11 sm:h-9")}
            >
              Abrir em outra aba
            </a>
            <Link
              href={urlDoCadastro(gerada.codigo)}
              prefetch={false}
              className={cn(buttonVariants({ variant: "outline" }), "h-11 sm:h-9")}
            >
              Cadastrar este {quem}
            </Link>
            <p className="text-xs text-muted-foreground">
              Para fazer outra, mude os dados. Esta continua na lista abaixo.
            </p>
          </div>
        )}
        <form
          noValidate
          aria-busy={gerando}
          onSubmit={(e) => {
            e.preventDefault();
            onGerar();
          }}
          className="space-y-4"
        >
          {erro && (
            <Alert variant="danger" data-erro-geral={Object.keys(campos).length === 0 ? "true" : undefined}>
              <AlertDescription>{erro}</AlertDescription>
            </Alert>
          )}
          {children}
          {!gerada && (
            <Button type="submit" disabled={gerando} className="h-11 w-full sm:h-9">
              {gerando ? (
                <Loader2 aria-hidden className="motion-safe:animate-spin" />
              ) : (
                <FileDown aria-hidden />
              )}
              {gerando ? "Gerando o PDF…" : "Gerar o PDF"}
            </Button>
          )}
          <p className="text-xs text-muted-foreground">
            É uma simulação. Não prometa aprovação nem condição ao {quem}.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
