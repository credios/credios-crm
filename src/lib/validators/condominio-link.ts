import { z } from "zod";

import { MAX_PRAZOS } from "@/lib/simulador/condominio-config";
import { TAXA_MAX_CONDOMINIO_AM } from "@/lib/condominio/simulacao";

/** Prazos (em ordem, sem repetir) e a taxa de cada um. Também valida o que vem do banco. */
export const condicoesSchema = z.object({
  prazos: z
    .array(
      z.object({
        meses: z.number().int().min(2, "Prazo mínimo de 2 meses").max(90, "Prazo máximo de 90 meses"),
        taxaAm: z
          .number()
          .gt(0, "Informe a taxa de cada prazo")
          .max(TAXA_MAX_CONDOMINIO_AM, `Taxa acima de ${TAXA_MAX_CONDOMINIO_AM}% ao mês`)
          // A página mostra duas casas: a taxa cobrada é a taxa escrita.
          .transform((t) => Math.round(t * 100) / 100)
          .refine((t) => t > 0, "Informe a taxa de cada prazo"),
      }),
    )
    .min(1, "Informe ao menos um prazo")
    .max(MAX_PRAZOS, `No máximo ${MAX_PRAZOS} prazos`)
    .refine((ps) => new Set(ps.map((p) => p.meses)).size === ps.length, "Há prazos repetidos")
    .transform((ps) => [...ps].sort((a, b) => a.meses - b.meses)),
});

/** Corpo do POST /api/leads/[id]/link-condominio. Valor em centavos. */
export const condominioLinkSchema = condicoesSchema.extend({
  valorInicialCentavos: z.number().int().positive().max(100_000_000_000).nullable(),
});
