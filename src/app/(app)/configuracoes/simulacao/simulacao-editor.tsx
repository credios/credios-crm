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

// Editor das taxas, seguros, despesas e prazos da proposta (admin). Campos numéricos simples + prazos
// como lista separada por vírgula — salvar valida no server (zod) e invalida
// o cache; a próxima proposta gerada já usa os valores novos.

type Props = { initial: SimulacaoFaixaConfig };

/** 0.02 → "0,02": o admin lê e digita com vírgula. */
const decimal = (n: number) => String(n).replace(".", ",");

export function SimulacaoConfigEditor({ initial }: Props) {
  const [posMin, setPosMin] = useState(decimal(initial.pos.taxaMinAm));
  const [posMax, setPosMax] = useState(decimal(initial.pos.taxaMaxAm));
  const [preMin, setPreMin] = useState(decimal(initial.pre.taxaMinAm));
  const [preMax, setPreMax] = useState(decimal(initial.pre.taxaMaxAm));
  const [prazos, setPrazos] = useState(initial.prazos.join(", "));
  const [prazoDestaque, setPrazoDestaque] = useState(String(initial.prazoDestaque));
  const [comprometimento, setComprometimento] = useState(
    String(initial.comprometimentoRendaPct),
  );
  const [validade, setValidade] = useState(String(initial.validadeDias));
  const [mip, setMip] = useState(decimal(initial.seguros.mipPctMes));
  const [dfi, setDfi] = useState(decimal(initial.seguros.dfiPctMes));
  const [despesas, setDespesas] = useState(decimal(initial.despesasPct));
  const [saving, setSaving] = useState(false);

  // Campo em branco vira inválido (não zero): zero desliga o seguro da conta.
  const num = (s: string) => (s.trim() === "" ? Number.NaN : Number(s.replace(",", ".")));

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
      seguros: { mipPctMes: num(mip), dfiPctMes: num(dfi) },
      despesasPct: num(despesas),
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
      toast.error(mensagemDeErro(json, "salvar a configuração", "Confira os valores."));
      return;
    }
    toast.success("Configuração salva. A próxima proposta já usa os valores novos.");
  }

  return (
    <div>
      <Section title="Faixas de taxa (% ao mês)" bare>
        <p className="mb-3 text-sm text-fg-secondary">
          O cliente lê &ldquo;a partir de&rdquo; a taxa mínima e vê as parcelas entre a mínima e a
          máxima. Na pós-fixada, o IPCA é somado por fora.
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

      <Section title="Seguros obrigatórios (estimativa)">
        <p className="mb-3 text-sm text-fg-secondary">
          Entram na parcela e no CET mostrados ao cliente. São uma estimativa: o valor real sai na
          análise. Use 0 para não contar.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="seguro-mip">Morte e invalidez (MIP), % ao mês</Label>
            <Input
              id="seguro-mip"
              value={mip}
              onChange={(e) => setMip(e.currentTarget.value)}
              inputMode="decimal"
              aria-describedby="seguro-mip-ajuda"
            />
            <p id="seguro-mip-ajuda" className="text-xs text-fg-secondary">
              Quita a dívida em caso de morte ou invalidez. Calculado sobre o saldo devedor.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="seguro-dfi">Danos ao imóvel (DFI), % ao mês</Label>
            <Input
              id="seguro-dfi"
              value={dfi}
              onChange={(e) => setDfi(e.currentTarget.value)}
              inputMode="decimal"
              aria-describedby="seguro-dfi-ajuda"
            />
            <p id="seguro-dfi-ajuda" className="text-xs text-fg-secondary">
              Cobre incêndio, alagamento e desmoronamento. Calculado sobre o valor do imóvel.
            </p>
          </div>
        </div>
      </Section>

      <Section title="Avaliação do imóvel e cartório (estimativa)">
        <p className="mb-3 text-sm text-fg-secondary">
          Entram no valor financiado, com o IOF, e por isso na parcela e no CET. Use 0 para não contar.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="despesas">Avaliação e cartório, % do crédito</Label>
            <Input id="despesas" value={despesas} onChange={(e) => setDespesas(e.currentTarget.value)} inputMode="decimal" />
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
          A renda mínima sugerida na proposta é a menor 1ª parcela do prazo em destaque, já com
          seguros, dividida pelo comprometimento. O IOF segue o teto anual do Decreto 12.499/2025: 3,38%, o
          mesmo para pessoa física e jurídica.
        </p>
      </Section>

      <div className="mt-6 flex justify-end border-t border-line-subtle pt-4">
        <Button onClick={() => void salvar()} disabled={saving}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar
        </Button>
      </div>
    </div>
  );
}
