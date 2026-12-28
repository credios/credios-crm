import { z } from "zod";

import { normalizarWhatsapp } from "./webhook";

// Parceiros → Configurações. A tela e a rota usam as mesmas regras.

export const CARGO_MAX = 80;
const TELEFONES_MAX = 50;

/** Celular ou fixo do Brasil com DDD, só dígitos: 5547999998888. */
const TELEFONE_BR = /^55[1-9]{2}9?\d{8}$/;

/**
 * Chave da Heloísa para parceiros: "off", "on" ou a lista de telefones de
 * teste, gravada só com dígitos e separada por vírgula. Telefone sem DDD ou com
 * dígito a mais é recusado, com o texto digitado na mensagem.
 */
export function normalizarChaveHeloisa(
  valor: string,
): { ok: true; valor: string } | { ok: false; erro: string } {
  const v = valor.trim();
  if (v === "off" || v === "on") return { ok: true, valor: v };
  const digitados = v
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (digitados.length === 0) {
    return { ok: false, erro: "Informe pelo menos um telefone com DDD, ou deixe a Heloísa desligada." };
  }
  if (digitados.length > TELEFONES_MAX) {
    return { ok: false, erro: `São no máximo ${TELEFONES_MAX} telefones de teste.` };
  }
  const telefones = new Set<string>();
  for (const t of digitados) {
    // Letra no meio não é telefone, mesmo que sobrem dígitos suficientes.
    const n = /^[\d\s()+.-]+$/.test(t) ? (normalizarWhatsapp(t) ?? "").replace("+", "") : "";
    if (!TELEFONE_BR.test(n)) {
      return { ok: false, erro: `Confira o telefone "${t.slice(0, 30)}". Use DDD e número.` };
    }
    telefones.add(n);
  }
  return { ok: true, valor: [...telefones].join(",") };
}

export const parceirosConfigSchema = z.object({
  condominioParaResponsavel: z.boolean().optional(),
  distribuirTriagem: z.boolean().optional(),
  /** Quem fala com os parceiros. null = contato geral da Credios. */
  relacionamentoUserId: z.string().uuid().nullable().optional(),
  relacionamentoCargo: z
    .string()
    .max(CARGO_MAX, `O cargo pode ter até ${CARGO_MAX} letras.`)
    .transform((s) => s.trim() || null)
    .nullable()
    .optional(),
  heloisaParceiros: z
    .string()
    .max(2000, "São telefones demais na lista.")
    .transform((v, ctx) => {
      const r = normalizarChaveHeloisa(v);
      if (r.ok) return r.valor;
      ctx.addIssue({ code: "custom", message: r.erro });
      return z.NEVER;
    })
    .optional(),
  cadastroPublico: z.boolean().optional(),
  /** null = sem aviso. */
  limiteVolumeCpfCentavos: z
    .number()
    .int()
    .positive("Informe um valor maior que zero, ou deixe em branco para desligar o aviso.")
    .max(1_000_000_000_000, "O valor do aviso está alto demais.")
    .nullable()
    .optional(),
});
