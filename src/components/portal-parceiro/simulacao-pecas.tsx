"use client";

import { useEffect, useState } from "react";

import { Label } from "@/components/ui/label";

// Peças dos formulários do portal que simulam e cadastram clientes.

/** Dedo no celular, compacto no computador. */
export const ALTURA = "h-11 sm:h-9";
export const ALTURA_SELECT = "w-full data-[size=default]:h-11 sm:data-[size=default]:h-9";
export const ALTURA_OPCAO = "min-h-11 sm:min-h-0";

/**
 * Duas colunas no computador. No celular as colunas somem e os cartões entram
 * numa fila só, na ordem de `order-*`: a resposta logo depois do que a define.
 */
export const GRADE = "grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]";
export const COLUNA = "contents lg:block lg:min-w-0 lg:space-y-6";
/** Acompanha a rolagem quando a janela tem altura para ela inteira. */
export const COLUNA_FIXA = `${COLUNA} lg:[@media(min-height:800px)]:sticky lg:[@media(min-height:800px)]:top-32`;

/** Liga o campo ao texto que o explica: o erro, quando há; senão, a dica. */
export function ariaDoCampo(id: string, erro: string | undefined, comDica = false) {
  return {
    "aria-invalid": erro ? (true as const) : undefined,
    "aria-describedby": erro ? `${id}-erro` : comDica ? `${id}-dica` : undefined,
  };
}

/** Rótulo, controle e o texto de apoio, que dá lugar ao erro. */
export function Campo({
  id,
  label,
  erro,
  dica,
  full,
  children,
}: {
  id?: string;
  label: string;
  erro?: string;
  dica?: string;
  full?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={full ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}
      // Marca o campo com erro: depois de um envio recusado, a tela rola até o
      // primeiro (no celular, o alerta do topo ficava duas telas acima).
      data-erro={erro ? "true" : undefined}
    >
      <Label htmlFor={id}>{label}</Label>
      {children}
      {erro ? (
        <p id={id ? `${id}-erro` : undefined} className="text-xs text-destructive">
          {erro}
        </p>
      ) : dica ? (
        <p id={id ? `${id}-dica` : undefined} className="text-xs text-muted-foreground">
          {dica}
        </p>
      ) : null}
    </div>
  );
}

/** Rola até o primeiro campo marcado com erro (ou ao aviso geral) e põe o foco nele. */
export function focarPrimeiroErro(raiz: HTMLElement | null) {
  const alvo = raiz?.querySelector<HTMLElement>('[data-erro="true"], [data-erro-geral="true"]');
  if (!alvo) return;
  const calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  alvo.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "center" });
  alvo.querySelector<HTMLElement>("input, textarea, button")?.focus({ preventScroll: true });
}

/** Diz o resultado ao leitor de tela quando a pessoa para de digitar, não a cada tecla. */
export function Anuncio({ texto }: { texto: string }) {
  const [dito, setDito] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDito(texto), 900);
    return () => clearTimeout(t);
  }, [texto]);
  return (
    <p role="status" className="sr-only">
      {dito}
    </p>
  );
}

/** Quadro da resposta: a parcela em destaque e, vazio, o que falta para ela aparecer. */
export function Quadro({
  rotulo,
  vazio,
  className,
  children,
}: {
  rotulo: string;
  vazio: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={rotulo} className={`rounded-xl bg-primary p-5 text-primary-foreground ${className}`}>
      {children || (
        <>
          <p className="text-base font-semibold">A parcela aparece aqui</p>
          <p className="mt-1 text-sm">{vazio}</p>
        </>
      )}
    </section>
  );
}

/** Extrato: um rótulo e um valor por linha, com uma observação quando houver. */
export function Extrato({ itens }: { itens: { rotulo: string; valor: string; nota?: string | null }[] }) {
  return (
    <dl className="divide-y">
      {itens.map((i) => (
        <div key={i.rotulo} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
          <dt className="text-muted-foreground">{i.rotulo}</dt>
          <dd className="ml-auto text-right font-medium tabular-nums">
            {i.valor}
            {i.nota && <span className="block text-xs font-normal text-muted-foreground">{i.nota}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A linha toda é o botão da opção; o foco aparece por dentro dela. */
export const OPCAO =
  "min-h-11 cursor-pointer has-checked:bg-primary-soft has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-inset";
export const RADIO = "size-4 shrink-0 cursor-pointer accent-primary outline-none";

/** Poucas opções curtas, lado a lado. */
export function Opcoes<T extends string | number>({
  nome,
  legenda,
  dica,
  opcoes,
  valor,
  onMudar,
}: {
  nome: string;
  legenda: string;
  dica: string;
  opcoes: readonly { valor: T; rotulo: string }[];
  valor: T;
  onMudar: (v: T) => void;
}) {
  return (
    <fieldset className="min-w-0 space-y-1.5 sm:col-span-2" aria-describedby={`${nome}-dica`}>
      <legend className="text-sm font-medium">{legenda}</legend>
      <div className="flex divide-x overflow-hidden rounded-lg border">
        {opcoes.map((o) => (
          <label
            key={o.valor}
            className={`flex flex-1 items-center justify-center gap-2 px-2 text-center text-sm ${OPCAO}`}
          >
            <input
              type="radio"
              name={nome}
              value={o.valor}
              checked={o.valor === valor}
              onChange={() => onMudar(o.valor)}
              className={RADIO}
            />
            {o.rotulo}
          </label>
        ))}
      </div>
      <p id={`${nome}-dica`} className="text-xs text-muted-foreground">
        {dica}
      </p>
    </fieldset>
  );
}
