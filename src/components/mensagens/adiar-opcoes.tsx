"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ADIAR_MAX_DIAS } from "@/lib/cadencia/tipos";
import { addDaysYmd, todayYmdBrt } from "@/lib/datetime/brt";

export type Adiamento = { dias: number } | { dia: string };

const OPCOES = [
  { dias: 1, rotulo: "Amanhã" },
  { dias: 3, rotulo: "Em 3 dias" },
  { dias: 7, rotulo: "Em 7 dias" },
];

const diaMes = (ymd: string) => ymd.slice(5).split("-").reverse().join("/");

/** Adiar a tarefa: um toque, ou o dia que o cliente deu ("o habite-se sai dia 20"). */
export function AdiarOpcoes({
  ocupado,
  aoEscolher,
}: {
  ocupado: boolean;
  aoEscolher: (ate: Adiamento, quando: string) => void;
}) {
  const [dia, setDia] = useState("");
  const hoje = todayYmdBrt();
  const min = addDaysYmd(hoje, 1);
  const max = addDaysYmd(hoje, ADIAR_MAX_DIAS);
  const valido = dia >= min && dia <= max;
  return (
    <form
      className="flex flex-wrap items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (valido) aoEscolher({ dia }, diaMes(dia));
      }}
    >
      <span className="text-xs text-fg-secondary">Adiar para</span>
      {OPCOES.map((o) => (
        <Button
          key={o.dias}
          type="button"
          variant="outline"
          size="sm"
          disabled={ocupado}
          onClick={() =>
            aoEscolher({ dias: o.dias }, o.dias === 1 ? "amanhã" : diaMes(addDaysYmd(hoje, o.dias)))
          }
        >
          {o.rotulo}
        </Button>
      ))}
      <Input
        type="date"
        value={dia}
        min={min}
        max={max}
        onChange={(e) => setDia(e.target.value)}
        aria-label="Outro dia"
        className="h-7 w-36"
      />
      <Button type="submit" variant="outline" size="sm" disabled={ocupado || !valido}>
        Adiar
      </Button>
    </form>
  );
}
