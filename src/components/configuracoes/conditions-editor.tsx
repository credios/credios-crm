"use client";

import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MoneyInput } from "@/components/ui/money-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TIPOS_IMOVEL, UFS } from "@/lib/constants";
import { PRODUTO_LABEL, PRODUTOS_ATIVOS } from "@/lib/produtos";
import { CANONICAL_SOURCES } from "@/lib/tracking/taxonomy";

// Lista de sources usada nas condições de roteamento. Vem da taxonomia
// canônica em vez do enum ORIGENS legado — alinha com tracking_sources.
const ORIGENS_AVAILABLE = CANONICAL_SOURCES.map((s) => s.source);
const PERFIL_LABEL: Record<string, string> = {
  AA: "AA — residencial ≥ R$ 1,5 mi com crédito ≥ R$ 700 mil",
  A: "A — residencial ≥ R$ 900 mil com crédito ≥ R$ 300 mil",
  B: "B — valores de A ou AA, com score abaixo de 600 ou imóvel de outro tipo",
  padrao: "Padrão — abaixo desses valores",
};
import { FAMILIAS_PERFIL } from "@/lib/leads/perfil";
import type { RuleCondicoes } from "@/lib/routing/types";
import { cn } from "@/lib/utils";

const TIPOS_CONDICAO = [
  { key: "produto_in", label: "Produto", kind: "produto_multi" },
  { key: "perfil_in", label: "Perfil do lead (CGI)", kind: "perfil_multi" },
  { key: "valor_credito_min", label: "Valor buscado, a partir de", kind: "money" },
  { key: "valor_credito_max", label: "Valor buscado, até", kind: "money" },
  { key: "valor_imovel_min", label: "Valor do imóvel, a partir de", kind: "money" },
  { key: "valor_imovel_max", label: "Valor do imóvel, até", kind: "money" },
  { key: "estado_in", label: "Estado (UF)", kind: "uf_multi" },
  { key: "origem_in", label: "Origem", kind: "origem_multi" },
  { key: "tipo_imovel_in", label: "Tipo de imóvel", kind: "tipo_multi" },
  { key: "horario_comercial", label: "Horário comercial", kind: "bool" },
  { key: "valida_ate", label: "Regra temporária: vale até", kind: "date" },
] as const;

type CondKey = (typeof TIPOS_CONDICAO)[number]["key"];

type Props = {
  value: RuleCondicoes;
  onChange: (next: RuleCondicoes) => void;
  disabled?: boolean;
};

export function ConditionsEditor({ value, onChange, disabled }: Props) {
  const activeKeys = TIPOS_CONDICAO.filter((t) => value[t.key] !== undefined).map(
    (t) => t.key,
  );
  const availableKeys = TIPOS_CONDICAO.filter(
    (t) => !activeKeys.includes(t.key),
  );

  function setCondition(key: CondKey, v: unknown) {
    onChange({ ...value, [key]: v });
  }

  function removeCondition(key: CondKey) {
    const next = { ...value };
    delete next[key];
    onChange(next);
  }

  function addCondition(key: CondKey) {
    const def = defaultValueFor(key);
    onChange({ ...value, [key]: def });
  }

  return (
    <div className="space-y-3">
      {activeKeys.length === 0 && (
        <p className="text-sm text-fg-secondary">
          Nenhuma condição: a regra vale para qualquer lead. Use só como último recurso, no fim da lista.
        </p>
      )}

      {activeKeys.map((key) => {
        const meta = TIPOS_CONDICAO.find((t) => t.key === key)!;
        return (
          <div
            key={key}
            className="relative space-y-2 rounded-lg border border-line-subtle bg-sunken p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <Label className="text-sm font-medium">{meta.label}</Label>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => removeCondition(key)}
                disabled={disabled}
                aria-label={`Remover a condição: ${meta.label}`}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            {renderEditor(key, value[key], (v) => setCondition(key, v), disabled)}
          </div>
        );
      })}

      {availableKeys.length > 0 && (
        <div className="flex gap-2">
          <Select
            value=""
            onValueChange={(v) => v && addCondition(v as CondKey)}
            disabled={disabled}
          >
            <SelectTrigger className="w-full sm:w-80">
              <SelectValue placeholder="Adicionar condição" />
            </SelectTrigger>
            <SelectContent>
              {availableKeys.map((t) => (
                <SelectItem key={t.key} value={t.key}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}

function defaultValueFor(key: CondKey): unknown {
  switch (key) {
    case "valor_credito_min":
    case "valor_credito_max":
    case "valor_imovel_min":
    case "valor_imovel_max":
      return 0;
    case "estado_in":
    case "origem_in":
    case "tipo_imovel_in":
    case "produto_in":
    case "perfil_in":
      return [];
    case "horario_comercial":
      return true;
    case "valida_ate":
      return new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  }
}

function renderEditor(
  key: CondKey,
  value: unknown,
  onChange: (v: unknown) => void,
  disabled?: boolean,
) {
  switch (key) {
    case "valor_credito_min":
    case "valor_credito_max":
    case "valor_imovel_min":
    case "valor_imovel_max": {
      const cents = typeof value === "number" ? value : 0;
      return (
        <MoneyInput
          decimals={0}
          value={cents}
          disabled={disabled}
          onValueChange={(v) => onChange(v ?? 0)}
        />
      );
    }
    case "estado_in":
      return (
        <CheckboxList
          options={UFS as readonly string[]}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange as (v: string[]) => void}
          disabled={disabled}
          gridClassName="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-9 gap-2"
        />
      );
    case "origem_in":
      return (
        <CheckboxList
          options={ORIGENS_AVAILABLE}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange as (v: string[]) => void}
          disabled={disabled}
          gridClassName="grid grid-cols-2 sm:grid-cols-3 gap-2"
        />
      );
    case "tipo_imovel_in":
      return (
        <CheckboxList
          options={TIPOS_IMOVEL as readonly string[]}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange as (v: string[]) => void}
          disabled={disabled}
          gridClassName="grid grid-cols-2 sm:grid-cols-3 gap-2"
        />
      );
    case "produto_in":
      return (
        <CheckboxList
          options={PRODUTOS_ATIVOS}
          labels={PRODUTO_LABEL}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange as (v: string[]) => void}
          disabled={disabled}
          gridClassName="grid grid-cols-1 sm:grid-cols-2 gap-2"
        />
      );
    case "perfil_in":
      return (
        <CheckboxList
          options={[...FAMILIAS_PERFIL]}
          labels={PERFIL_LABEL}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange as (v: string[]) => void}
          disabled={disabled}
          gridClassName="grid grid-cols-1 gap-2"
        />
      );
    case "valida_ate":
      return (
        <Input
          type="date"
          value={typeof value === "string" ? value : ""}
          disabled={disabled}
          onChange={(ev) => onChange(ev.currentTarget.value)}
        />
      );
    case "horario_comercial":
      return (
        <div className="flex items-center gap-3">
          <Switch
            checked={value === true}
            onCheckedChange={(checked) => onChange(checked === true)}
            disabled={disabled}
          />
          <span className="text-sm text-fg-secondary">
            {value === true ? "Só dentro" : "Só fora"} do horário comercial (8h às 18h, de segunda a sexta)
          </span>
        </div>
      );
  }
}

function CheckboxList({
  options,
  labels,
  value,
  onChange,
  disabled,
  gridClassName,
}: {
  options: readonly string[];
  labels?: Record<string, string>;
  value: string[];
  onChange: (v: string[]) => void;
  disabled?: boolean;
  gridClassName?: string;
}) {
  function toggle(opt: string, checked: boolean) {
    if (checked) onChange(Array.from(new Set([...value, opt])));
    else onChange(value.filter((v) => v !== opt));
  }
  return (
    <div className={cn(gridClassName)}>
      {options.map((opt) => {
        const checked = value.includes(opt);
        return (
          <label
            key={opt}
            className="flex items-center gap-2 text-sm cursor-pointer"
          >
            <Checkbox
              checked={checked}
              onCheckedChange={(v) => toggle(opt, v === true)}
              disabled={disabled}
            />
            {labels?.[opt] ?? opt}
          </label>
        );
      })}
    </div>
  );
}
