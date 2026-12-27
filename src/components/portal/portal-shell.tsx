import localFont from "next/font/local";
import Image from "next/image";
import type { ReactNode } from "react";

/** A fonte do site, de onde o cliente vem. No repositório, como as outras (CLAUDE.md §15). */
const instrument = localFont({
  src: "../../app/fonts/InstrumentSans-latin.woff2",
  weight: "400 700",
  variable: "--font-instrument",
  display: "swap",
});

/**
 * Moldura da página do cliente: as cores e a letra do site (`data-portal`, em
 * globals.css), uma fonte, contraste alto (WCAG AAA no texto corrido). Quem usa está no celular, muitas vezes com pressa e sem
 * intimidade com tecnologia: nada de brilho, vidro ou letra pequena.
 */
export function PortalShell({
  topo,
  baixo,
  children,
}: {
  topo: ReactNode;
  /** Topo mais baixo no celular: o primeiro botão sobe para a primeira tela. */
  baixo?: boolean;
  children: ReactNode;
}) {
  return (
    <div data-portal="cliente" className={`${instrument.variable} min-h-dvh w-full bg-ivory-base font-sans text-base text-blue-950`}>
      <header className="bg-blue-950 text-white">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex h-16 items-center justify-between sm:h-20">
            <Image
              src="/credios-logo.png"
              alt="Credios"
              width={100}
              height={32}
              priority
              className="h-7 w-auto brightness-0 invert"
            />
            <p className="flex items-center gap-2 text-sm font-medium text-blue-100">
              <Cadeado /> Página segura
            </p>
          </div>
          <div className={`max-w-2xl ${baixo ? "pt-2 pb-7 sm:pt-4 sm:pb-9" : "pt-6 pb-10 sm:pt-10 sm:pb-14"}`}>{topo}</div>
        </div>
      </header>
      {children}
    </div>
  );
}

function Cadeado() {
  return (
    <svg viewBox="0 0 20 20" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
      <rect x="3.5" y="8.5" width="13" height="8.5" rx="2" />
      <path d="M6.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5" strokeLinecap="round" />
    </svg>
  );
}
