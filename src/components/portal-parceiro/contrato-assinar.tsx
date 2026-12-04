"use client";

import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { maskCpf } from "@/lib/formatters/cpf-cnpj";
import { cn } from "@/lib/utils";

// Assinatura do contrato pelo parceiro, em 3 passos visíveis: ler → confirmar
// o código → assinar. Toda chamada leva o ID do contrato que está na tela.

async function postar(url: string, body: unknown) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true as const };
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    return {
      ok: false as const,
      erro: json.error ?? "Não foi possível concluir.",
    };
  } catch {
    return { ok: false as const, erro: "Falha de conexão. Tente de novo." };
  }
}

const PASSOS = ["Ler o contrato", "Confirmar o código", "Assinar"] as const;

function Passos({ atual }: { atual: number }) {
  return (
    <>
      {/* No celular a barra fica presa embaixo: uma linha só, pra sobrar tela pro texto. */}
      <p className="text-xs font-medium text-muted-foreground sm:hidden">
        Passo {atual + 1} de {PASSOS.length}: {PASSOS[atual]}
      </p>
      <ol
        className="hidden flex-wrap items-center gap-x-4 gap-y-2 sm:flex"
        aria-label="Etapas da assinatura"
      >
        {PASSOS.map((p, i) => (
          <li
            key={p}
            className="flex items-center gap-2 text-sm"
            aria-current={i === atual ? "step" : undefined}
          >
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border text-xs font-semibold",
                i < atual && "border-emerald-600 bg-emerald-600 text-white",
                i === atual && "border-primary bg-primary text-primary-foreground",
                i > atual && "border-border text-muted-foreground",
              )}
            >
              {i < atual ? <Check className="size-3.5" aria-hidden /> : i + 1}
            </span>
            <span className={i === atual ? "font-medium" : "text-muted-foreground"}>{p}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

const ESPERA_REENVIO_S = 30;

export function ContratoAssinar({
  contratoId,
  email,
  jaVerificado,
}: {
  contratoId: string;
  email: string;
  jaVerificado: boolean;
}) {
  const router = useRouter();
  const [etapa, setEtapa] = useState(jaVerificado ? 2 : 0);
  const [codigo, setCodigo] = useState("");
  const [aceito, setAceito] = useState(false);
  const [pending, setPending] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Segundos até poder reenviar o código: evita cliques repetidos que só
  // geram e-mails em fila (e o rate limit do servidor).
  const [espera, setEspera] = useState(0);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  // "Contrato aberto" entra na trilha só quando a página é exibida de fato.
  useEffect(() => {
    void postar("/api/portal-parceiro/contrato/visualizado", { contratoId });
  }, [contratoId]);

  async function rodar(
    fn: () => Promise<{ ok: true } | { ok: false; erro: string }>,
    depois: () => void,
  ) {
    setErro(null);
    setAviso(null);
    setPending(true);
    const r = await fn();
    setPending(false);
    if (!r.ok) {
      setErro(r.erro);
      // Código vencido (10 min) ou confirmação vencida (15 min): volta pro
      // passo de pedir código, em vez de deixar o botão de assinar inútil.
      if (/c[oó]digo/i.test(r.erro) && /expir/i.test(r.erro)) {
        setCodigo("");
        setAceito(false);
        setEtapa(0);
      }
      // Contrato mudou enquanto a página estava aberta: recarrega o texto novo.
      if (/foi atualizado/i.test(r.erro)) router.refresh();
      return;
    }
    depois();
  }

  const pedirCodigo = () => postar("/api/portal-parceiro/contrato/codigo", { contratoId });

  return (
    <section
      aria-label="Assinatura"
      className="sticky bottom-0 z-20 -mx-4 space-y-4 border-t bg-card/95 px-4 py-4 shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.25)] backdrop-blur sm:mx-0 sm:rounded-xl sm:border"
    >
      <Passos atual={etapa} />
      {erro && (
        <Alert variant="danger">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}
      {aviso && !erro && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
          {aviso}
        </p>
      )}

      {etapa === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Depois de ler, enviamos um código de 6 dígitos para{" "}
            <strong className="text-foreground">{email}</strong>.
          </p>
          <Button
            className="h-11 w-full sm:h-9 sm:w-auto"
            disabled={pending}
            onClick={() =>
              void rodar(pedirCodigo, () => {
                setEtapa(1);
                setEspera(ESPERA_REENVIO_S);
              })
            }
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            Li o contrato — enviar código
          </Button>
        </div>
      )}

      {etapa === 1 && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void rodar(
              () =>
                postar("/api/portal-parceiro/contrato/verificar", {
                  contratoId,
                  codigo,
                }),
              () => setEtapa(2),
            );
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="ct-codigo">Código enviado para {email}</Label>
            <Input
              id="ct-codigo"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              className="h-11 w-40 text-center text-lg tracking-[0.4em]"
              value={codigo}
              // Sem maxLength: colar "123 456" ou "123-456" cortava o último
              // dígito antes da limpeza. Limpa primeiro, corta depois.
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
              disabled={pending}
            />
          </div>
          <Button type="submit" className="h-11 sm:h-9" disabled={pending || codigo.length !== 6}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            Conferir código
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-11 sm:h-9"
            disabled={pending || espera > 0}
            onClick={() =>
              void rodar(pedirCodigo, () => {
                setCodigo("");
                setEspera(ESPERA_REENVIO_S);
                setAviso(`Enviamos um novo código para ${email}. Use o mais recente.`);
              })
            }
          >
            {espera > 0 ? `Reenviar em ${espera}s` : "Reenviar código"}
          </Button>
          <p className="w-full text-xs text-muted-foreground">
            O código vale por 10 minutos. Não chegou? Confira a caixa de spam.
          </p>
        </form>
      )}

      {etapa === 2 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex max-w-xl items-start gap-2 text-sm leading-snug cursor-pointer">
            <Checkbox
              aria-label="Li o contrato, concordo com todas as cláusulas e assino eletronicamente"
              checked={aceito}
              onCheckedChange={(v) => setAceito(v === true)}
              disabled={pending}
              className="mt-0.5"
            />
            <span>
              Li o contrato de parceria acima, concordo com todas as cláusulas e assino
              eletronicamente.
            </span>
          </label>
          <Button
            className="h-11 w-full sm:h-9 sm:w-auto"
            disabled={pending || !aceito}
            onClick={() =>
              void rodar(
                () =>
                  postar("/api/portal-parceiro/contrato/assinar", {
                    contratoId,
                    aceito: true,
                  }),
                () => {
                  router.replace("/portal-parceiro/contrato?assinado=1");
                  router.refresh();
                },
              )
            }
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            Assinar contrato
          </Button>
        </div>
      )}
    </section>
  );
}

/** Parceiro PJ: quem assina pela empresa. Sem isso o contrato não é gerado. */
export function RepresentanteForm({ nomeSugerido }: { nomeSugerido: string }) {
  const router = useRouter();
  const [nome, setNome] = useState(nomeSugerido);
  const [cpf, setCpf] = useState("");
  const [declaro, setDeclaro] = useState(false);
  const [pending, setPending] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!declaro) return setErro("Confirme que você tem poderes para assinar pela empresa.");
    setPending(true);
    const r = await postar("/api/portal-parceiro/contrato/representante", {
      nome,
      cpf,
      declaroPoderes: true,
    });
    setPending(false);
    if (!r.ok) return setErro(r.erro);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="max-w-md space-y-4 rounded-xl border bg-card p-5" noValidate>
      {erro && (
        <Alert variant="danger">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="rp-nome">Nome completo de quem assina</Label>
        <Input
          id="rp-nome"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          disabled={pending}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rp-cpf">CPF</Label>
        <Input
          id="rp-cpf"
          inputMode="numeric"
          placeholder="000.000.000-00"
          value={cpf}
          onChange={(e) => setCpf(maskCpf(e.target.value))}
          disabled={pending}
        />
      </div>
      <label className="flex items-start gap-2 text-sm leading-snug cursor-pointer">
        <Checkbox
          aria-label="Declaro ter poderes para assinar pela empresa"
          checked={declaro}
          onCheckedChange={(v) => setDeclaro(v === true)}
          disabled={pending}
          className="mt-0.5"
        />
        <span>
          Declaro que sou representante legal ou procurador da empresa, com poderes para assinar
          contratos em nome dela.
        </span>
      </label>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        Continuar para o contrato
      </Button>
    </form>
  );
}
