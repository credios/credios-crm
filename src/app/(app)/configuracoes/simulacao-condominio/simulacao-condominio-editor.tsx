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
import { type LinhaCondominio, simularPrazo, VALIDADE_LINK_DIAS } from "@/lib/condominio/simulacao";
import { dinheiro, MOTIVO_SEM_IOF, porcento } from "@/lib/condominio/textos";
import { mensagemDeErro } from "@/lib/mensagens-erro";
import {
  MAX_PRAZOS,
  PRAZO_MAX_MESES,
  PRAZO_MIN_MESES,
  type SimulacaoCondominioConfig,
} from "@/lib/simulador/condominio-config";

// Juros de condomínio (admin): valem para o link do síndico e para o portal.
// A prévia recalcula na hora com a mesma conta dos dois, para o admin ver o
// efeito antes de salvar.

type Linha = { key: number; meses: string; taxa: string };

const num = (s: string) => Number(s.trim().replace(/\./g, "").replace(",", "."));
const taxaNum = (s: string) => Number(s.trim().replace(",", "."));
const decimal = (v: number) => String(v).replace(".", ",");

let seq = 0;

export function SimulacaoCondominioEditor({ initial }: { initial: SimulacaoCondominioConfig }) {
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    initial.prazos.map((p) => ({ key: seq++, meses: String(p.meses), taxa: decimal(p.taxaAm) })),
  );
  const [validade, setValidade] = useState(String(initial.validadeDias));
  const [minimo, setMinimo] = useState(String(Math.round(initial.valorMinimo)));
  const [maximo, setMaximo] = useState(String(Math.round(initial.valorMaximo)));
  const [exemplo, setExemplo] = useState("500000");
  const [taxaTodos, setTaxaTodos] = useState("");
  const [saving, setSaving] = useState(false);

  const set = (key: number, campo: "meses" | "taxa", v: string) =>
    setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, [campo]: v } : l)));

  // Prévia: só linhas válidas, com a primeira parcela em 30 dias.
  const previa = useMemo(() => {
    const valor = Number(exemplo) || 0;
    const mapa = new Map<number, LinhaCondominio>();
    if (!(valor > 0)) return mapa;
    for (const l of linhas) {
      const meses = num(l.meses);
      const taxa = taxaNum(l.taxa);
      if (!Number.isInteger(meses) || meses < 1 || !(taxa > 0)) continue;
      // Duas casas, como o servidor guarda.
      const taxaAm = Math.round(taxa * 100) / 100;
      mapa.set(l.key, simularPrazo({ valor, carencia: 30, unidades: null }, { meses, taxaAm }));
    }
    return mapa;
  }, [linhas, exemplo]);

  function aplicarATodos() {
    const t = taxaNum(taxaTodos);
    if (!(t > 0)) {
      toast.error("Informe uma taxa válida, por exemplo 2,50.");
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
      toast.error(mensagemDeErro(json, "salvar os juros", "Confira os valores."));
      return;
    }
    // Reflete a versão saneada (ordenada) do servidor.
    setLinhas(
      json.data.prazos.map((p) => ({ key: seq++, meses: String(p.meses), taxa: decimal(p.taxaAm) })),
    );
    toast.success("Juros salvos. Já valem para os próximos links e simulações.");
  }

  return (
    <div>
      <Section title="Taxa por prazo (% ao mês)" bare>
        <p className="mb-3 text-sm text-fg-secondary">
          Com estes juros abre o formulário do link do síndico, na ficha do lead, e calcula o
          simulador do portal de parceiros. No link, a equipe ainda pode mudar a taxa de cada
          prazo.
        </p>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="sc-todos">Mesma taxa para todos</Label>
            <div className="flex gap-2">
              <Input
                id="sc-todos"
                className="w-28"
                inputMode="decimal"
                placeholder="2,50"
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
              <Th numeric>CET a.a.</Th>
              <Th numeric>Parcela (prévia)</Th>
              <Th numeric>Total (prévia)</Th>
              <Th className="w-10">
                <span className="sr-only">Remover</span>
              </Th>
            </Tr>
          </THead>
          <TBody>
            {linhas.map((l) => {
              const p = previa.get(l.key);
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
                    {p ? porcento(p.taxaAa) : "—"}
                  </Td>
                  <Td numeric className="font-medium">
                    {p ? dinheiro(p.parcela) : "—"}
                  </Td>
                  <Td numeric className="text-fg-secondary">
                    {p ? dinheiro(p.total) : "—"}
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
              { key: seq++, meses: "", taxa: ls[ls.length - 1]?.taxa ?? "" },
            ])
          }
        >
          <Plus className="size-4" />
          Adicionar prazo
        </Button>
        <p className="mt-3 text-xs text-fg-secondary">
          Até {MAX_PRAZOS} prazos, de {PRAZO_MIN_MESES} a {PRAZO_MAX_MESES} meses. Prévia com a
          primeira parcela em 30 dias. Ao salvar, os prazos ficam em ordem, do menor para o maior.
        </p>
      </Section>

      <Section title="Regras da simulação">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sc-validade">Validade da simulação do parceiro (dias)</Label>
            <Input
              id="sc-validade"
              inputMode="numeric"
              value={validade}
              onChange={(e) => setValidade(e.currentTarget.value)}
              aria-describedby="sc-validade-ajuda"
            />
            <p id="sc-validade-ajuda" className="text-xs text-fg-secondary">
              O link do síndico vale sempre {VALIDADE_LINK_DIAS} dias.
            </p>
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
        </div>
        <p className="mt-3 text-xs text-fg-secondary">
          O valor mínimo e o máximo valem para o link e para o portal. {MOTIVO_SEM_IOF} Por isso o
          CET é igual à taxa de juros.
        </p>
      </Section>

      <div className="mt-6 flex justify-end border-t border-line-subtle pt-4">
        <Button onClick={() => void salvar()} disabled={saving}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar juros
        </Button>
      </div>
    </div>
  );
}
