/* eslint-disable react-hooks/set-state-in-effect */
// Effect lê navigator.platform no mount pra escolher kbd label (Mac vs Win/Linux);
// hidratação de preferência do sistema — padrão correto, lint não distingue.
"use client";

import { Search } from "lucide-react";
import { useEffect, useState } from "react";

export function CommandPaletteTrigger() {
  const [isMac, setIsMac] = useState(true);

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setIsMac(/Mac|iPhone|iPad/i.test(navigator.platform));
    }
  }, []);

  function open() {
    window.dispatchEvent(new CustomEvent("crm:command-palette:open"));
  }

  return (
    <button
      type="button"
      onClick={open}
      className="flex h-8 w-full items-center gap-2 rounded-md border border-line-subtle bg-sunken px-2.5 text-left text-sm text-fg-tertiary transition-colors hover:border-line hover:text-fg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      aria-label="Abrir busca rápida"
    >
      <Search className="size-3.5 shrink-0" />
      <span className="flex-1 truncate">Buscar lead ou ir para…</span>
      <kbd className="ml-auto inline-flex h-5 select-none items-center gap-0.5 rounded border border-line bg-surface-page px-1.5 text-2xs font-medium text-fg-tertiary">
        <span>{isMac ? "⌘" : "Ctrl"}</span>
        <span>K</span>
      </kbd>
    </button>
  );
}
