"use client";

import { ACAO_ROTULO } from "./regras-texto";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  RadioGroup,
  RadioGroupItem,
} from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AcaoTipo } from "@/lib/routing/types";

const PERFIL_ROTULO: Record<string, string> = {
  admin: "Administrador",
  gerente: "Gerente",
  consultor: "Consultor",
  marketing: "Marketing",
};

export type AcaoState = {
  acao: AcaoTipo;
  parametros: Record<string, unknown>;
};

type Props = {
  value: AcaoState;
  onChange: (v: AcaoState) => void;
  usuarios: { id: string; nome: string; perfil: string }[];
  disabled?: boolean;
};

export function ActionEditor({ value, onChange, usuarios, disabled }: Props) {
  function setAcao(novo: AcaoTipo) {
    let parametros: Record<string, unknown> = {};
    if (novo === "atribuir_usuario") parametros = { usuario_id: "" };
    if (novo === "round_robin_grupo") parametros = { grupo_usuarios: [] };
    onChange({ acao: novo, parametros });
  }

  return (
    <div className="space-y-4">
      <RadioGroup
        value={value.acao}
        onValueChange={(v) => v && setAcao(v as AcaoTipo)}
        disabled={disabled}
        className="grid gap-2"
      >
        <ActionOption value="atribuir_usuario" label={ACAO_ROTULO.atribuir_usuario} />
        <ActionOption value="round_robin_grupo" label={ACAO_ROTULO.round_robin_grupo} />
        <ActionOption value="pool_nao_atribuido" label={ACAO_ROTULO.pool_nao_atribuido} />
      </RadioGroup>

      {value.acao === "atribuir_usuario" && (
        <div className="space-y-1.5">
          <Label>Quem recebe o lead</Label>
          <Select
            value={(value.parametros.usuario_id as string) || ""}
            onValueChange={(v) =>
              onChange({ ...value, parametros: { usuario_id: v ?? "" } })
            }
            disabled={disabled}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Escolha uma pessoa">
                {(v: unknown) => {
                  if (typeof v !== "string" || !v) return null;
                  const u = usuarios.find((u) => u.id === v);
                  return u ? `${u.nome} (${PERFIL_ROTULO[u.perfil] ?? u.perfil})` : v;
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {usuarios.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.nome} <span className="text-xs text-fg-tertiary">({PERFIL_ROTULO[u.perfil] ?? u.perfil})</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {value.acao === "round_robin_grupo" && (
        <div className="space-y-2">
          <Label>Quem entra no revezamento</Label>
          <div className="grid gap-2 rounded-lg border border-line-subtle bg-sunken p-3 sm:grid-cols-2">
            {usuarios.map((u) => {
              const grupo = (value.parametros.grupo_usuarios as string[]) ?? [];
              const checked = grupo.includes(u.id);
              return (
                <label
                  key={u.id}
                  className="flex items-center gap-2 text-sm cursor-pointer"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(v) => {
                      const isCheck = v === true;
                      const novoGrupo = isCheck
                        ? Array.from(new Set([...grupo, u.id]))
                        : grupo.filter((id) => id !== u.id);
                      onChange({
                        ...value,
                        parametros: { grupo_usuarios: novoGrupo },
                      });
                    }}
                    disabled={disabled}
                  />
                  {u.nome}
                  <span className="text-xs text-fg-tertiary">({PERFIL_ROTULO[u.perfil] ?? u.perfil})</span>
                </label>
              );
            })}
          </div>
          {(value.parametros.grupo_usuarios as string[] | undefined)?.length === 0 && (
            <p className="text-xs text-danger-fg">Escolha pelo menos uma pessoa.</p>
          )}
        </div>
      )}

      {value.acao === "pool_nao_atribuido" && (
        <p className="text-sm text-fg-secondary">
          O lead fica sem dono, na triagem. O administrador atribui à mão.
        </p>
      )}
    </div>
  );
}

function ActionOption({ value, label }: { value: AcaoTipo; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line p-3 has-data-checked:border-primary has-data-checked:bg-selected">
      <RadioGroupItem value={value} />
      <span className="text-sm">{label}</span>
    </label>
  );
}
