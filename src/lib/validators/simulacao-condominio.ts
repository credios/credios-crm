import { z } from "zod";

import { FINALIDADES_CONDOMINIO } from "@/lib/condominio/constants";
import { CARENCIAS, MAX_UNIDADES } from "@/lib/condominio/simulacao";
import { isValidCnpj, limparDocumento } from "@/lib/formatters/cpf-cnpj";

// Simulação de crédito para condomínio gerada pelo parceiro no portal. Valor em
// CENTAVOS. A faixa de valor e os prazos são da configuração do admin e são
// conferidos no serviço (src/lib/portal-parceiro/simulacoes.ts).

export const simulacaoCondominioSchema = z.object({
  produto: z.literal("CONDOMINIO"),
  condominioNome: z
    .string()
    .trim()
    .min(3, "Informe o nome do condomínio.")
    .max(200, "Nome muito longo."),
  cnpj: z
    .string()
    .refine((v) => isValidCnpj(v), "CNPJ inválido.")
    .transform(limparDocumento),
  valorCreditoCentavos: z.number().int().positive("Informe o valor do crédito."),
  /** Dias até a primeira parcela. */
  carencia: z.literal(CARENCIAS, { message: "Escolha quando começa a pagar." }),
  /** O prazo em destaque; os outros saem na tabela. */
  meses: z.number({ message: "Escolha o prazo." }).int().positive(),
  numUnidades: z
    .number()
    .int("Informe um número inteiro de unidades.")
    .positive("Informe um número de unidades maior que zero.")
    .max(MAX_UNIDADES, `Informe até ${MAX_UNIDADES.toLocaleString("pt-BR")} unidades.`)
    .nullish()
    .transform((v) => v ?? null),
  finalidade: z
    .enum(FINALIDADES_CONDOMINIO, { message: "Finalidade inválida." })
    .nullish()
    .transform((v) => v ?? null),
});
export type SimulacaoCondominioInputPortal = z.infer<typeof simulacaoCondominioSchema>;
