import { mensagensTemplate } from "../../../../../db/schema";
import { TemplatesPageClient } from "@/components/configuracoes/templates-page-client";
import type { TemplateRow } from "@/components/configuracoes/template-edit-dialog";
import { listCadencias } from "@/lib/cadencia/config";
import { db } from "@/lib/db";
import { usosDaMensagem } from "@/lib/mensagens/usos";

export default async function MensagensPage() {
  const [rows, cadencias] = await Promise.all([
    db.select().from(mensagensTemplate).orderBy(mensagensTemplate.ordem, mensagensTemplate.nome),
    listCadencias(),
  ]);

  const initial: TemplateRow[] = rows.map((r) => ({
    id: r.id,
    nome: r.nome,
    ordem: r.ordem,
    conteudo: r.conteudo,
    statusAplicavel: r.statusAplicavel ?? null,
    produto: r.produto,
    ativa: r.ativa,
  }));

  const usos = Object.fromEntries(rows.map((r) => [r.id, usosDaMensagem(r.id, cadencias)]));

  return <TemplatesPageClient initial={initial} usos={usos} />;
}
