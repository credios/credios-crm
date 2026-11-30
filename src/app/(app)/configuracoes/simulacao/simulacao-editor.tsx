"use client";

import { Loader2, Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Section } from "@/components/shared/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mensagemDeErro } from "@/lib/mensagens-erro";
import type { SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";

// Editor das faixas da proposta (admin). Campos numéricos simples + prazos
// como lista separada por vírgula — salvar valida no server (zod) e invalida
// o cache; a próxima proposta gerada já usa os valores novos.

type Props = { initial: SimulacaoFaixaConfig };

export function SimulacaoConfigEditor({ initial }: Props) {
  const [posMin, setPosMin] = useState(String(initial.pos.taxaMinAm));
  const [posMax, setPosMax] = useState(String(initial.pos.taxaMaxAm));
  const [preMin, setPreMin] = useState(String(initial.pre.taxaMinAm));
  const [preMax, setPreMax] = useState(String(initial.pre.taxaMaxAm));
  const [prazos, setPrazos] = useState(initial.prazos.join(", "));
  const [prazoDestaque, setPrazoDestaque] = useState(String(initial.prazoDestaque));
  const [comprometimento, setComprometimento] = useState(
    String(initial.comprometimentoRendaPct),
  );
  const [validade, setValidade] = useState(String(initial.validadeDias));
  const [saving, setSaving] = useState(false);

  const num = (s: string) => Number(s.replace(",", "."));

  async function salvar() {
    const body = {
      pos: { taxaMinAm: num(posMin), taxaMaxAm: num(posMax) },
      pre: { taxaMinAm: num(preMin), taxaMaxAm: num(preMax) },
      prazos: prazos
        .split(/[,;\s]+/)
        .map((p) => Number(p))
        .filter((n) => Number.isFinite(n) && n > 0),
      prazoDestaque: num(prazoDestaque),
      comprometimentoRendaPct: num(comprometimento),
      validadeDias: num(validade),
    };
    setSaving(true);
    const res = await fetch("/api/configuracoes/simulacao", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(mensagemDeErro(json, "salvar as faixas", "Confira os valores."));
      return;
    }
    toast.success("Faixas salvas. A próxima proposta já usa os valores novos.");
  }

  return (
    <div>
      <Section title="Faixas de taxa (% ao mês)" bare>
        <p className="mb-3 text-sm text-fg-secondary">
          A proposta mostra as parcelas entre a taxa mínima e a máxima. Na pós-fixada, o IPCA
          é somado por fora.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pos-min">Pós-fixada (IPCA +), mínima</Label>
            <Input id="pos-min" value={posMin} onChange={(e) => setPosMin(e.currentTarget.value)} inputMode="decimal" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pos-max">Pós-fixada (IPCA +), máxima</Label>
            <Input id="pos-max" value={posMax} onChange={(e) => setPosMax(e.currentTarget.value)} inputMode="decimal" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pre-min">Pré-fixada, mínima</Label>
            <Input id="pre-min" value={preMin} onChange={(e) => setPreMin(e.currentTarget.value)} inputMode="decimal" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pre-max">Pré-fixada, máxima</Label>
            <Input id="pre-max" value={preMax} onChange={(e) => setPreMax(e.currentTarget.value)} inputMode="decimal" />
          </div>
        </div>
      </Section>

      <Section title="Prazos e parâmetros">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="prazos">Prazos exibidos (meses, separados por vírgula)</Label>
            <Input id="prazos" value={prazos} onChange={(e) => setPrazos(e.currentTarget.value)} placeholder="60, 120, 180, 240" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prazo-destaque">Prazo em destaque (cenário sugerido)</Label>
            <Input id="prazo-destaque" value={prazoDestaque} onChange={(e) => setPrazoDestaque(e.currentTarget.value)} inputMode="numeric" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="comprometimento">Comprometimento de renda (%)</Label>
            <Input id="comprometimento" value={comprometimento} onChange={(e) => setComprometimento(e.currentTarget.value)} inputMode="numeric" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="validade">Validade da proposta (dias)</Label>
            <Input id="validade" value={validade} onChange={(e) => setValidade(e.currentTarget.value)} inputMode="numeric" />
          </div>
        </div>
        <p className="mt-3 text-xs text-fg-secondary">
          A renda mínima sugerida no PDF é a menor parcela do prazo em destaque dividida pelo
          comprometimento. O IOF segue o teto anual do Decreto 12.499/2025: 3,38% para pessoa
          física e 3,95% para pessoa jurídica.
        </p>
      </Section>

      <div className="mt-6 flex justify-end border-t border-line-subtle pt-4">
        <Button onClick={() => void salvar()} disabled={saving}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar faixas
        </Button>
      </div>
    </div>
  );
}
