"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

import { SairButton } from "./auth-forms";

const NAV = [
  { href: "/portal-parceiro", label: "Início", exato: true },
  // No celular o rótulo encurta: as abas cabem sem esconder Contrato/Perfil.
  { href: "/portal-parceiro/clientes", label: "Meus clientes", curto: "Clientes" },
  // Pra quem tem produto com simulador, mesmo antes de assinar o contrato.
  { href: "/portal-parceiro/simulacoes", label: "Simular", simulador: true, semContrato: true },
  { href: "/portal-parceiro/comissoes", label: "Comissões" },
  { href: "/portal-parceiro/contrato", label: "Contrato", semContrato: true },
  { href: "/portal-parceiro/duvidas", label: "Dúvidas", semContrato: true },
  { href: "/portal-parceiro/perfil", label: "Perfil", semContrato: true },
];

export function LogoCredios({ className }: { className?: string }) {
  return (
    <Image
      src="/credios-logo.png"
      alt="Credios"
      width={100}
      height={32}
      priority
      className={cn("h-7 w-auto", className)}
    />
  );
}

/** Cabeçalho da área logada: marca + conta em cima, navegação em abas embaixo
 *  (rola na horizontal no celular, em vez de quebrar em coluna). */
export function CabecalhoPortal({
  parceiroNome,
  simular = false,
  contratoPendente = false,
}: {
  parceiroNome: string;
  simular?: boolean;
  /** Sem contrato assinado, as outras abas só redirecionam pro contrato. */
  contratoPendente?: boolean;
}) {
  const pathname = usePathname();
  const abas = useRef<HTMLElement>(null);
  // Sete abas não cabem em 375 px: a da página atual entra na área visível.
  useEffect(() => {
    const nav = abas.current;
    const ativa = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !ativa) return;
    nav.scrollLeft = ativa.offsetLeft - (nav.clientWidth - ativa.offsetWidth) / 2;
  }, [pathname]);
  return (
    <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 pt-3">
        <Link href="/portal-parceiro" className="flex items-center gap-2" aria-label="Início do portal">
          <LogoCredios />
          <span className="hidden text-sm text-muted-foreground sm:inline">Parceiros</span>
        </Link>
        <div className="flex min-w-0 items-center gap-1 text-sm">
          <span className="hidden truncate text-muted-foreground sm:inline">{parceiroNome}</span>
          <SairButton />
        </div>
      </div>
      <nav
        ref={abas}
        aria-label="Portal"
        // A borda some aos poucos no celular: mostra que há mais abas ao lado.
        className="relative mx-auto flex max-w-5xl gap-0.5 overflow-x-auto pr-8 pl-1 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] [scrollbar-width:none] sm:gap-1 sm:px-3 sm:[mask-image:none]"
      >
        {NAV.filter((n) => (!n.simulador || simular) && (!contratoPendente || n.semContrato)).map((n) => {
          const ativo = n.exato ? pathname === n.href : pathname.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              // Sem pré-carregamento: a página de contrato gera o documento.
              prefetch={false}
              aria-current={ativo ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-2.5 text-sm transition-colors sm:px-3",
                ativo
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {n.curto ? (
                <>
                  <span className="sm:hidden">{n.curto}</span>
                  <span className="hidden sm:inline">{n.label}</span>
                </>
              ) : (
                n.label
              )}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
