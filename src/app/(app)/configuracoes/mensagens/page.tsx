import { mensagensTemplate } from "../../../../../db/schema";
import { TemplatesPageClient } from "@/components/configuracoes/templates-page-client";
import type { TemplateRow } from "@/components/configuracoes/template-edit-dialog";
import { db } from "@/lib/db";

export default async function MensagensPage() {
  const rows = await db
    .select()
    .from(mensagensTemplate)
    .orderBy(mensagensTemplate.ordem, mensagensTemplate.nome);

  const initial: TemplateRow[] = rows.map((r) => ({
    id: r.id,
    nome: r.nome,
    ordem: r.ordem,
    conteudo: r.conteudo,
    statusAplicavel: r.statusAplicavel ?? null,
    produto: r.produto,
    ativa: r.ativa,
  }));

  return <TemplatesPageClient initial={initial} />;
}
