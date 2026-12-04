"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Section } from "@/components/shared/section";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { mensagemDeErro } from "@/lib/mensagens-erro";

type Config = { condominioParaResponsavel: boolean; distribuirTriagem: boolean };

export function ParceirosConfigForm({ inicial }: { inicial: Config }) {
  const [c, setC] = useState(inicial);
  const [busy, setBusy] = useState(false);

  async function salvar(parcial: Partial<Config>) {
    const antes = c;
    setC({ ...c, ...parcial });
    setBusy(true);
    const res = await fetch("/api/parceiros/configuracoes", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(parcial),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      setC(antes);
      toast.error(mensagemDeErro((await res?.json().catch(() => ({}))) ?? {}, "salvar"));
      return;
    }
    toast.success("Configuração salva.");
  }

  return (
    <div className="space-y-6">
      <Section title="Leads dos parceiros">
        <p className="mb-3 text-sm text-fg-secondary">
          Todo lead indicado por um parceiro vai para o responsável por ele (a carteira), antes das
          regras de roteamento. Sem responsável ativo, valem as regras de sempre.
        </p>
        <div className="flex items-start gap-3">
          <Switch
            id="cfg-cond"
            checked={c.condominioParaResponsavel}
            disabled={busy}
            onCheckedChange={(v) => void salvar({ condominioParaResponsavel: v })}
            className="mt-0.5"
          />
          <Label htmlFor="cfg-cond" className="cursor-pointer flex-col items-start gap-0.5">
            <span>Leads de condomínio também vão para o responsável</span>
            <span className="text-xs font-normal text-fg-secondary">
              Desligado, condomínio segue as{" "}
              <Link href="/configuracoes/roteamento" className="text-text-link hover:underline">
                regras de roteamento
              </Link>{" "}
              (útil se alguém cuida só de condomínio).
            </span>
          </Label>
        </div>
      </Section>

      <Section title="Candidatos do site">
        <div className="flex items-start gap-3">
          <Switch
            id="cfg-triagem"
            checked={c.distribuirTriagem}
            disabled={busy}
            onCheckedChange={(v) => void salvar({ distribuirTriagem: v })}
            className="mt-0.5"
          />
          <Label htmlFor="cfg-triagem" className="cursor-pointer flex-col items-start gap-0.5">
            <span>Distribuir automaticamente entre quem tem o módulo</span>
            <span className="text-xs font-normal text-fg-secondary">
              Cada candidato vai para quem tem menos prospects em aberto. Desligado, eles esperam
              na triagem para o admin ou o gerente distribuir.
            </span>
          </Label>
        </div>
      </Section>

      <p className="text-xs text-fg-secondary">
        Quem tem o módulo de parceiros se define em{" "}
        <Link href="/configuracoes/usuarios" className="text-text-link hover:underline">
          Configurações → Usuários
        </Link>
        .
      </p>
    </div>
  );
}
