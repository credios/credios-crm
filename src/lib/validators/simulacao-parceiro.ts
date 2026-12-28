import { z } from "zod";

import { errosDaOperacao } from "@/lib/portal-parceiro/prequal";

import { simulacaoCondominioSchema } from "./simulacao-condominio";

// Corpo do POST /api/portal-parceiro/simulacoes. Valores em CENTAVOS.

export const simulacaoCgiSchema = z
  .object({
    produto: z.literal("CGI"),
    clienteNome: z.string().trim().min(3, "Informe o nome do cliente.").max(200, "Nome muito longo."),
    tipoImovel: z.string(),
    valorImovelCentavos: z.number().int().nonnegative(),
    valorCreditoCentavos: z.number().int().nonnegative(),
    indexacao: z.enum(["pos", "pre"]).default("pos"),
  })
  .superRefine((d, ctx) => {
    const e = errosDaOperacao(d);
    const erro = (path: string, message?: string) => message && ctx.addIssue({ code: "custom", path: [path], message });
    erro("tipoImovel", e.tipoImovel);
    erro("valorImovelCentavos", e.valorImovel);
    erro("valorCreditoCentavos", e.valorCredito);
  });
export type SimulacaoCgiInputPortal = z.infer<typeof simulacaoCgiSchema>;

export const simulacaoParceiroSchema = z.discriminatedUnion("produto", [
  simulacaoCgiSchema,
  simulacaoCondominioSchema,
]);
export type SimulacaoParceiroInput = z.infer<typeof simulacaoParceiroSchema>;
