"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ATALHOS,
  acaoDaTecla,
  atalhoIgnorado,
  ehFichaDeLead,
} from "@/lib/atalhos";
import type { Perfil } from "@/lib/auth/types";

function emCampoEditavel(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return (el as HTMLElement).isContentEditable === true;
}

/** Foca a busca visível da tela; sem ela, abre a busca rápida. */
function irParaBusca() {
  const campos = Array.from(
    document.querySelectorAll<HTMLInputElement>(
      'input[type="search"], input[data-busca], input[placeholder^="Buscar"]',
    ),
  ).filter((el) => el.offsetParent !== null);
  const campo = campos[0];
  if (campo) {
    campo.focus();
    campo.select();
  } else {
    window.dispatchEvent(new CustomEvent("crm:command-palette:open"));
  }
}

/**
 * Atalhos globais (plano de design, 7.2): `?` lista, `/` busca da tela, `n`
 * novo lead e, na ficha, `c` registrar contato, `s` mudar status, `w` WhatsApp,
 * `1`–`5` abas. Letra solta nunca dispara em campo de texto nem com diálogo
 * aberto. Marketing não cria lead, então `n` não vale para ele.
 */
export function AtalhosGlobais({ perfil }: { perfil: Perfil }) {
  const router = useRouter();
  const pathname = usePathname();
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      if (
        atalhoIgnorado({
          tecla: e.key,
          ctrl: e.ctrlKey,
          meta: e.metaKey,
          alt: e.altKey,
          emCampo: emCampoEditavel(document.activeElement),
          dialogoAberto: !!document.querySelector('[role="dialog"], [role="alertdialog"]'),
        })
      ) {
        return;
      }
      const acao = acaoDaTecla(e.key, ehFichaDeLead(pathname));
      if (!acao) return;

      switch (acao.tipo) {
        case "lista-atalhos":
          e.preventDefault();
          setAberto(true);
          return;
        case "foco-busca":
          e.preventDefault();
          irParaBusca();
          return;
        case "novo-lead":
          if (perfil === "marketing") return;
          e.preventDefault();
          router.push("/leads/novo");
          return;
        case "ficha": {
          const el = document.querySelector<HTMLElement>(`[data-atalho="${acao.alvo}"]`);
          if (!el) return;
          e.preventDefault();
          if (acao.alvo === "contato") el.focus();
          else el.click();
          return;
        }
        case "aba": {
          const abas = document.querySelectorAll<HTMLElement>('[role="tab"]');
          const aba = abas[acao.indice];
          if (!aba) return;
          e.preventDefault();
          aba.click();
          return;
        }
      }
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [pathname, perfil, router]);

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Atalhos de teclado</DialogTitle>
          <DialogDescription>
            As letras só funcionam fora de campos de texto.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-line-subtle">
          {ATALHOS.map((a) => (
            <li key={a.acao} className="flex items-center gap-3 py-2">
              <span className="flex w-24 shrink-0 gap-1">
                {a.teclas.map((t, i) => (
                  <kbd
                    key={`${t}${i}`}
                    className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-sunken px-1 text-2xs font-medium text-fg-secondary"
                  >
                    {t}
                  </kbd>
                ))}
              </span>
              <span className="min-w-0 flex-1 text-sm">
                {a.acao}
                <span className="block text-xs text-fg-tertiary">{a.onde}</span>
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
