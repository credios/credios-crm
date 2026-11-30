/* eslint-disable react-hooks/set-state-in-effect */
// Effects abaixo escutam o sistema (matchMedia) e leem localStorage no mount —
// padrão correto pra "hydration de preferência" mas o lint não distingue.
"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type Density = "compact" | "comfortable" | "spacious";
type Theme = "auto" | "light" | "dark";

const DENSITY_KEY = "credios:density";
const THEME_KEY = "credios:theme";
const REDUCE_MOTION_KEY = "credios:reduce-motion";

function applyDensity(d: Density) {
  const html = document.documentElement;
  html.classList.remove("dens-compact", "dens-comfortable", "dens-spacious");
  html.classList.add(`dens-${d}`);
}

function applyTheme(t: Theme) {
  const html = document.documentElement;
  let dark = t === "dark";
  if (t === "auto") {
    dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  html.classList.toggle("dark", dark);
}

function applyReduceMotion(on: boolean) {
  document.documentElement.classList.toggle("reduce-motion", on);
}

export function AparenciaCard() {
  const [density, setDensity] = useState<Density>("comfortable");
  const [theme, setTheme] = useState<Theme>("auto");
  const [reduceMotion, setReduceMotion] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const d = (localStorage.getItem(DENSITY_KEY) as Density | null) ?? "comfortable";
    const t = (localStorage.getItem(THEME_KEY) as Theme | null) ?? "auto";
    const rm = localStorage.getItem(REDUCE_MOTION_KEY) === "true";
    setDensity(d);
    setTheme(t);
    setReduceMotion(rm);
    setHydrated(true);
    applyDensity(d);
    applyTheme(t);
    applyReduceMotion(rm);
  }, []);

  // Reage a mudança do sistema quando theme=auto.
  useEffect(() => {
    if (theme !== "auto") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyTheme("auto");
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [theme]);

  function changeDensity(d: Density) {
    setDensity(d);
    localStorage.setItem(DENSITY_KEY, d);
    applyDensity(d);
  }

  function changeTheme(t: Theme) {
    setTheme(t);
    localStorage.setItem(THEME_KEY, t);
    applyTheme(t);
  }

  function changeReduceMotion(v: boolean) {
    setReduceMotion(v);
    localStorage.setItem(REDUCE_MOTION_KEY, String(v));
    applyReduceMotion(v);
  }

  if (!hydrated) {
    return <p className="text-sm text-fg-secondary">Carregando preferências…</p>;
  }

  const densidades = {
    compact: { rotulo: "Compacto", desc: "Linhas de 32 px: mais leads na tela" },
    comfortable: { rotulo: "Confortável", desc: "O padrão, com linhas de 36 px" },
    spacious: { rotulo: "Amplo", desc: "Linhas de 44 px e texto maior" },
  } as const;

  return (
    <div className="space-y-5">
      <p className="text-sm text-fg-secondary">Preferências salvas neste navegador.</p>

      <div className="space-y-2">
        <p className="text-sm font-medium text-fg-primary">Tema</p>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { v: "auto" as const, label: "Sistema", icon: Monitor },
              { v: "light" as const, label: "Claro", icon: Sun },
              { v: "dark" as const, label: "Escuro", icon: Moon },
            ]
          ).map(({ v, label, icon: Icon }) => {
            const active = theme === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => changeTheme(v)}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
                  active
                    ? "border-primary bg-selected font-medium text-fg-primary"
                    : "border-line text-fg-secondary hover:bg-hover",
                )}
                aria-pressed={active}
              >
                <Icon className="size-4" /> {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-fg-primary">Densidade</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {(["compact", "comfortable", "spacious"] as Density[]).map((d) => {
            const active = density === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => changeDensity(d)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left transition-colors",
                  active
                    ? "border-primary bg-selected"
                    : "border-line hover:bg-hover",
                )}
                aria-pressed={active}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-fg-primary">{densidades[d].rotulo}</span>
                  {active && <Check className="size-4 text-brand" />}
                </div>
                <p className="mt-0.5 text-xs text-fg-secondary">{densidades[d].desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line-subtle pt-4">
        <div>
          <p className="text-sm font-medium text-fg-primary">Reduzir movimento</p>
          <p className="text-xs text-fg-secondary">
            Desliga as animações e transições. Por padrão, segue a configuração do sistema.
          </p>
        </div>
        <Switch
          checked={reduceMotion}
          onCheckedChange={changeReduceMotion}
          aria-label="Reduzir movimento"
        />
      </div>
    </div>
  );
}
