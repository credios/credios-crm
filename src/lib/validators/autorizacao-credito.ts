import { z } from "zod";

/**
 * Aceite da consulta ao SCR, montado pelo SERVIDOR do site
 * (src/lib/crm-lead-sinais.ts, no repo do site). Sem acesso ao banco aqui: a
 * validação do webhook também é usada em componentes de tela.
 */
export const autorizacaoCreditoSchema = z.object({
  versao: z.string().trim().min(1).max(20),
  texto: z.string().trim().min(20).max(1000),
  aceito_em: z.string().datetime(),
  pagina_parceiras: z.string().trim().max(200).optional(),
  parceiras: z.array(z.string().trim().max(80)).max(80).optional(),
  parceiras_conferidas_em: z.string().trim().max(10).optional(),
});

export type AutorizacaoCredito = z.infer<typeof autorizacaoCreditoSchema>;
