"use client";

import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { InputReais } from "@/components/portal-parceiro/campos";
import { Section } from "@/components/shared/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { mensagemDeErro } from "@/lib/mensagens-erro";
import { anualiza, buildSimulacaoCondominio } from "@/lib/simulador/condominio";
import {
  MAX_PRAZOS,
  type SimulacaoCondominioConfig,
} from "@/lib/simulador/condominio-config";

// Editor da simulação de condomínio (admin). Cada prazo tem a própria taxa;
// a coluna de exemplo recalcula na hora com o mesmo motor do PDF, pra o admin
// ver o efeito antes de salvar.

type Linha = { key: number; meses: string; taxa: string };

const num = (s: string) => Number(s.trim().replace(/\./g, "").replace(",", "."));
const taxaNum = (s: string) => Number(s.trim().replace(",", "."));
const fmtPct = (v: number) => v.toFixed(2).replace(".", ",") + "%";
const fmtBrl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
const decimal = (v: number) => String(v).replace(".", ",");

let seq = 0;

export function SimulacaoCondominioEditor({ initial }: { initial: SimulacaoCondominioConfig }) {
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    initial.prazos.map((p) => ({ key: seq++, meses: String(p.meses), taxa: decimal(p.taxaAm) })),
  );
  const [validade, setValidade] = useState(String(initial.validadeDias));
  const [iofAd, setIofAd] = useState(decimal(initial.iofAdicionalPct));
  const [iofDia, setIofDia] = useState(decimal(initial.iofDiarioPct));
  const [minimo, setMinimo] = useState(String(Math.round(initial.valorMinimo)));
  const [maximo, setMaximo] = useState(String(Math.round(initial.valorMaximo)));
  const [exemplo, setExemplo] = useState("500000");
  const [taxaTodos, setTaxaTodos] = useState("");
  const [saving, setSaving] = useState(false);

  const set = (key: number, campo: "meses" | "taxa", v: string) =>
    setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, [campo]: v } : l)));

  // Prévia: só linhas válidas, mesmo motor do PDF.
  const previa = useMemo(() => {
    const valor = Number(exemplo) || 0;
    const ad = taxaNum(iofAd);
    const dia = taxaNum(iofDia);
    const mapa = new Map<number, { parcela: number; cet: number }>();
    if (!(valor > 0) || !(ad >= 0) || !(dia >= 0)) return mapa;
    for (const l of linhas) {
      const meses = num(l.meses);
      const taxa = taxaNum(l.taxa);
      if (!Number.isInteger(meses) || meses < 1 || !(taxa > 0)) continue;
      const r = buildSimulacaoCondominio(
        { condominioNome: "-", cnpj: "", valorCredito: valor, parceiro: { nome: "-" } },
        { prazos: [{ meses, taxaAm: taxa }], validadeDias: 1, iofAdicionalPct: ad, iofDiarioPct: dia },
        { codigo: "-" },
      ).linhas[0]!;
      mapa.set(l.key, { parcela: r.parcela, cet: r.cetAm });
    }
    return mapa;
  }, [linhas, exemplo, iofAd, iofDia]);

  function aplicarATodos() {
    const t = taxaNum(taxaTodos);
    if (!(t > 0)) {
      toast.error("Informe uma taxa válida, por exemplo 2,5.");
      return;
    }
    setLinhas((ls) => ls.map((l) => ({ ...l, taxa: decimal(t) })));
  }

  async function salvar() {
    const prazos = linhas
      .filter((l) => l.meses.trim() !== "" || l.taxa.trim() !== "")
      .map((l) => ({ meses: num(l.meses), taxaAm: taxaNum(l.taxa) }));
    const body = {
      prazos,
      validadeDias: num(validade),
      iofAdicionalPct: taxaNum(iofAd),
      iofDiarioPct: taxaNum(iofDia),
      valorMinimo: Number(minimo) || 0,
      valorMaximo: Number(maximo) || 0,
    };
    setSaving(true);
    const res = await fetch("/api/configuracoes/simulacao-condominio", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    const json = (await res.json().catch(() => ({}))) as {
      error?: string;
      data?: SimulacaoCondominioConfig;
    };
    if (!res.ok || !json.data) {
      toast.error(mensagemDeErro(json, "salvar a simulação", "Confira os valores."));
      return;
    }
    // Reflete a versão saneada (ordenada) do servidor.
    setLinhas(
      json.data.prazos.map((p) => ({ key: seq++, meses: String(p.meses), taxa: decimal(p.taxaAm) })),
    );
    toast.success("Simulação de condomínio salva. A próxima simulação já usa as taxas novas.");
  }

  return (
    <div>
      <Section title="Taxa por prazo (% ao mês)" bare>
        <p className="mb-3 text-sm text-fg-secondary">
          Todos os prazos abaixo saem no PDF, cada um com a sua taxa. Pode usar taxas diferentes
          por prazo, por exemplo mais alta no curto e mais baixa no longo.
        </p>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="sc-todos">Mesma taxa para todos</Label>
            <div className="flex gap-2">
              <Input
                id="sc-todos"
                className="w-28"
                inputMode="decimal"
                placeholder="2,5"
                value={taxaTodos}
                onChange={(e) => setTaxaTodos(e.currentTarget.value)}
              />
              <Button type="button" variant="outline" onClick={aplicarATodos}>
                Aplicar
              </Button>
            </div>
          </div>
          <div className="ml-auto space-y-1.5">
            <Label htmlFor="sc-exemplo">Prévia com crédito de</Label>
            <div className="w-44">
              <InputReais id="sc-exemplo" value={exemplo} onChange={setExemplo} />
            </div>
          </div>
        </div>

        <Table>
          <THead>
            <Tr>
              <Th>Prazo (meses)</Th>
              <Th>Taxa % a.m.</Th>
              <Th numeric>Taxa a.a.</Th>
              <Th numeric>Parcela (prévia)</Th>
              <Th numeric>CET a.m.</Th>
              <Th className="w-10">
                <span className="sr-only">Remover</span>
              </Th>
            </Tr>
          </THead>
          <TBody>
            {linhas.map((l) => {
              const p = previa.get(l.key);
              const taxa = taxaNum(l.taxa);
              return (
                <Tr key={l.key}>
                  <Td className="max-w-none">
                    <Input
                      aria-label="Prazo em meses"
                      className="h-8 w-24"
                      inputMode="numeric"
                      value={l.meses}
                      onChange={(e) => set(l.key, "meses", e.currentTarget.value.replace(/\D/g, ""))}
                    />
                  </Td>
                  <Td className="max-w-none">
                    <Input
                      aria-label="Taxa ao mês"
                      className="h-8 w-24"
                      inputMode="decimal"
                      value={l.taxa}
                      onChange={(e) => set(l.key, "taxa", e.currentTarget.value)}
                    />
                  </Td>
                  <Td numeric className="text-fg-secondary">
                    {taxa > 0 ? fmtPct(anualiza(taxa)) : "—"}
                  </Td>
                  <Td numeric className="font-medium">
                    {p ? fmtBrl(p.parcela) : "—"}
                  </Td>
                  <Td numeric className="text-fg-secondary">
                    {p ? fmtPct(p.cet) : "—"}
                  </Td>
                  <Td className="w-10 px-1 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remover o prazo de ${l.meses || "novo"} meses`}
                      disabled={linhas.length <= 1}
                      onClick={() => setLinhas((ls) => ls.filter((x) => x.key !== l.key))}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          disabled={linhas.length >= MAX_PRAZOS}
          onClick={() =>
            setLinhas((ls) => [
              ...ls,
              { key: seq++, meses: "", taxa: ls[ls.length - 1]?.taxa ?? "2,5" },
            ])
          }
        >
          <Plus className="size-4" />
          Adicionar prazo
        </Button>
        <p className="mt-3 text-xs text-fg-secondary">
          Até {MAX_PRAZOS} prazos, de 1 a 180 meses. Ao salvar, os prazos ficam em ordem, do menor
          para o maior.
        </p>
      </Section>

      <Section title="Regras da simulação">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sc-validade">Validade da simulação (dias)</Label>
            <Input id="sc-validade" inputMode="numeric" value={validade} onChange={(e) => setValidade(e.currentTarget.value)} />
          </div>
          <div className="hidden sm:block" />
          <div className="space-y-1.5">
            <Label htmlFor="sc-min">Valor mínimo simulável</Label>
            <InputReais id="sc-min" value={minimo} onChange={setMinimo} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sc-max">Valor máximo simulável</Label>
            <InputReais id="sc-max" value={maximo} onChange={setMaximo} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sc-iof-ad">IOF adicional (% do crédito)</Label>
            <Input id="sc-iof-ad" inputMode="decimal" value={iofAd} onChange={(e) => setIofAd(e.currentTarget.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sc-iof-dia">IOF diário (% ao dia)</Label>
            <Input id="sc-iof-dia" inputMode="decimal" value={iofDia} onChange={(e) => setIofDia(e.currentTarget.value)} />
          </div>
        </div>
        <p className="mt-3 text-xs text-fg-secondary">
          IOF de pessoa jurídica (Decreto 12.499/2025): 0,95% mais 0,0082% ao dia sobre cada
          amortização (limite de 365 dias), financiado junto com o crédito. Zere os dois campos
          para simular sem IOF; o PDF passa a dizer que as parcelas não incluem IOF.
        </p>
      </Section>

      <div className="mt-6 flex justify-end border-t border-line-subtle pt-4">
        <Button onClick={() => void salvar()} disabled={saving}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar simulação
        </Button>
      </div>
    </div>
  );
}
