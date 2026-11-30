"use client";

import { Loader2, Play } from "lucide-react";
import { useState } from "react";

import { descreverRegraAplicada } from "./regras-texto";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TIPOS_IMOVEL, UFS } from "@/lib/constants";
import { mensagemDeErro } from "@/lib/mensagens-erro";
import {
  PRODUTO_LABEL_CURTO,
  PRODUTO_PADRAO,
  PRODUTOS_ATIVOS,
  type Produto,
} from "@/lib/produtos";
import { CANONICAL_SOURCES } from "@/lib/tracking/taxonomy";

const ORIGENS_AVAILABLE = CANONICAL_SOURCES.map((s) => s.source);

type Result = {
  consultorId: string | null;
  consultorNome: string | null;
  regraAplicada: string;
  regraId: string | null;
};

/** Simulador de roteamento: o admin informa um lead fictício e vê quem receberia. */
export function RuleTester() {
  const [valorCredito, setValorCredito] = useState<number | null>(null);
  const [valorImovel, setValorImovel] = useState<number | null>(null);
  const [estado, setEstado] = useState("");
  const [origem, setOrigem] = useState("");
  const [tipoImovel, setTipoImovel] = useState("");
  const [produto, setProduto] = useState<string>(PRODUTO_PADRAO);
  const [forcarHorario, setForcarHorario] = useState(false);
  const [horarioComercial, setHorarioComercial] = useState(true);

  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function testar() {
    setError(null);
    setResult(null);
    setPending(true);
    const body = {
      valorCreditoCentavos: valorCredito,
      valorImovelCentavos: valorImovel,
      estado: estado || null,
      origem: origem || null,
      tipoImovel: tipoImovel || null,
      produto,
      ...(forcarHorario ? { horarioComercial } : {}),
    };
    const res = await fetch("/api/configuracoes/roteamento/testar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setPending(false);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(mensagemDeErro(json, "testar a distribuição"));
      return;
    }
    setResult(json as Result);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-fg-secondary">
        Simule um lead e veja quem receberia. O revezamento é só simulado e não muda a vez de ninguém.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="t-credito">Valor buscado</Label>
          <MoneyInput
            id="t-credito"
            decimals={0}
            value={valorCredito}
            onValueChange={setValorCredito}
            placeholder="350.000"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="t-imovel">Valor do imóvel</Label>
          <MoneyInput
            id="t-imovel"
            decimals={0}
            value={valorImovel}
            onValueChange={setValorImovel}
            placeholder="900.000"
          />
        </div>
        <div className="space-y-1.5">
          <Label>UF</Label>
          <Select value={estado} onValueChange={(v) => setEstado(v ?? "")}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Qualquer" />
            </SelectTrigger>
            <SelectContent>
              {UFS.map((u) => (
                <SelectItem key={u} value={u}>
                  {u}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Origem</Label>
          <Select value={origem} onValueChange={(v) => setOrigem(v ?? "")}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Qualquer" />
            </SelectTrigger>
            <SelectContent>
              {ORIGENS_AVAILABLE.map((u) => (
                <SelectItem key={u} value={u}>
                  {u}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Produto</Label>
          <Select value={produto} onValueChange={(v) => setProduto(v ?? PRODUTO_PADRAO)}>
            <SelectTrigger className="w-full">
              <SelectValue>
                {(v: unknown) => PRODUTO_LABEL_CURTO[v as Produto] ?? String(v ?? "")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {PRODUTOS_ATIVOS.map((p) => (
                <SelectItem key={p} value={p}>
                  {PRODUTO_LABEL_CURTO[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Tipo de imóvel</Label>
          <Select value={tipoImovel} onValueChange={(v) => setTipoImovel(v ?? "")}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Qualquer" />
            </SelectTrigger>
            <SelectContent>
              {TIPOS_IMOVEL.map((u) => (
                <SelectItem key={u} value={u}>
                  {u}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label className="flex items-center gap-2">
            <Switch checked={forcarHorario} onCheckedChange={setForcarHorario} />
            Simular um horário específico
          </Label>
          {forcarHorario && (
            <div className="flex items-center gap-2">
              <Switch checked={horarioComercial} onCheckedChange={setHorarioComercial} />
              <span className="text-sm text-fg-secondary">
                {horarioComercial ? "Dentro" : "Fora"} do horário comercial
              </span>
            </div>
          )}
        </div>
      </div>

      <Button variant="outline" onClick={testar} disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
        Testar
      </Button>

      {error && (
        <Alert variant="danger">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {result && (
        <Alert variant="neutral">
          <AlertTitle>{descreverRegraAplicada(result.regraAplicada)}</AlertTitle>
          <AlertDescription>
            {result.consultorId
              ? `O lead seria atribuído a ${result.consultorNome ?? "um usuário que não está mais ativo"}.`
              : "O lead ficaria sem dono."}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
