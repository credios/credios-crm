"use client"

import * as React from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/**
 * Campo de dinheiro com prefixo "R$" e separador de milhar (plano de design,
 * 5.13). O valor é sempre em CENTAVOS (inteiro) — o mesmo que o banco guarda.
 *
 * - `decimals={2}` (padrão): digita-se como em app de banco; "125000" vira
 *   "1.250,00";
 * - `decimals={0}`: reais inteiros ("500.000"), para valor de imóvel e crédito.
 *
 * Substitui o `type="number"` cru, em que R$ 1.250.000,00 se digitava
 * `1250000` sem nenhuma separação.
 */
function formatar(centavos: number | null, decimals: 0 | 2): string {
  if (centavos == null) return ""
  const reais = Math.floor(centavos / 100)
  const inteiro = reais.toLocaleString("pt-BR")
  if (decimals === 0) return inteiro
  return `${inteiro},${String(centavos % 100).padStart(2, "0")}`
}

function lerCentavos(texto: string, decimals: 0 | 2): number | null {
  const digitos = texto.replace(/\D/g, "")
  if (!digitos) return null
  const n = parseInt(digitos, 10)
  return decimals === 0 ? n * 100 : n
}

type Props = Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: number | null
  onValueChange: (centavos: number | null) => void
  decimals?: 0 | 2
}

function MoneyInput({
  value,
  onValueChange,
  decimals = 2,
  className,
  placeholder,
  ...props
}: Props) {
  return (
    <div className="relative">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-fg-tertiary"
      >
        R$
      </span>
      <Input
        {...props}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder ?? (decimals === 2 ? "0,00" : "0")}
        value={formatar(value, decimals)}
        onChange={(e) => onValueChange(lerCentavos(e.currentTarget.value, decimals))}
        className={cn("pl-8 tabular-nums", className)}
      />
    </div>
  )
}

export { MoneyInput, formatar as formatarDinheiroCampo, lerCentavos as lerDinheiroCampo }
