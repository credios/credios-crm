import { z } from "zod";

import { PRODUTOS } from "@/lib/produtos";

export const upsertTemplateSchema = z.object({
  nome: z.string().trim().min(2, "Nome muito curto").max(100),
  conteudo: z
    .string()
    .trim()
    .min(5, "Conteúdo muito curto")
    .max(2000, "Conteúdo muito longo (máx 2000)"),
  // Vazio = não aparece em etapa nenhuma, só em "Outras situações" e nas tarefas.
  // As etapas são as da configuração do admin, inclusive as que ele criar.
  statusAplicavel: z.array(z.string().regex(/^[a-z0-9_]{1,60}$/)).max(40),
  ativa: z.boolean().optional().default(true),
  // Opcional de propósito: ausente = não mexe no produto (edição) / CGI (criação).
  produto: z.enum(PRODUTOS).optional(),
});
export type UpsertTemplateInput = z.infer<typeof upsertTemplateSchema>;

export const reorderTemplatesSchema = z.object({
  ids: z.array(z.uuid()).min(1),
});
export type ReorderTemplatesInput = z.infer<typeof reorderTemplatesSchema>;
