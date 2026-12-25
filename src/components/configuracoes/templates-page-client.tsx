"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  TemplateEditDialog,
  type TemplateRow,
} from "./template-edit-dialog";
import { AreaFormulario } from "./configuracoes-nav";
import { TemplatesList } from "./templates-list";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { UsoDaMensagem } from "@/lib/mensagens/usos";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";
import { PRODUTO_LABEL, PRODUTO_LABEL_CURTO, PRODUTO_PADRAO, PRODUTOS_ATIVOS, type Produto } from "@/lib/produtos";

type Props = {
  initial: TemplateRow[];
  /** Em quais tarefas cada mensagem é usada, pelo id. */
  usos: Record<string, UsoDaMensagem[]>;
};

export function TemplatesPageClient({ initial, usos }: Props) {
  const router = useRouter();
  const [templates, setTemplates] = useState(initial);
  // O servidor manda a lista nova depois de cada mudança (`router.refresh`).
  const [recebida, setRecebida] = useState(initial);
  if (recebida !== initial) {
    setRecebida(initial);
    setTemplates(initial);
  }
  const [produto, setProduto] = useState<Produto>(PRODUTO_PADRAO);
  const [editing, setEditing] = useState<TemplateRow | null | "new">(null);
  const [, startTransition] = useTransition();

  /** O grupo arrastado ocupa, na ordem nova, os mesmos lugares da lista toda. */
  async function reorder(grupo: TemplateRow[]) {
    const doGrupo = new Set(grupo.map((t) => t.id));
    const fila = [...grupo];
    const next = templates.map((t) => (doGrupo.has(t.id) ? fila.shift()! : t));
    setTemplates(next.map((t, i) => ({ ...t, ordem: i + 1 })));
    const res = await fetch("/api/configuracoes/mensagens/reorder", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: next.map((t) => t.id) }),
    });
    if (!res.ok) {
      toast.error(naoFoiPossivel("mudar a ordem das mensagens", "A lista foi recarregada."));
    }
    startTransition(() => router.refresh());
  }

  async function deleteTemplate(t: TemplateRow) {
    const prev = templates;
    setTemplates(templates.filter((x) => x.id !== t.id));
    const res = await fetch(`/api/configuracoes/mensagens/${t.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setTemplates(prev);
      toast.error(mensagemDeErro(await res.json().catch(() => null), "excluir a mensagem"));
      return;
    }
    toast.success("Mensagem excluída.");
    startTransition(() => router.refresh());
  }

  async function toggleAtiva(t: TemplateRow, ativa: boolean) {
    const prev = templates;
    setTemplates(templates.map((x) => (x.id === t.id ? { ...x, ativa } : x)));
    const res = await fetch(`/api/configuracoes/mensagens/${t.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nome: t.nome,
        conteudo: t.conteudo,
        statusAplicavel: t.statusAplicavel ?? [],
        produto: t.produto,
        ativa,
      }),
    });
    if (!res.ok) {
      setTemplates(prev);
      toast.error(naoFoiPossivel("atualizar a mensagem"));
      return;
    }
    if (!ativa && (usos[t.id] ?? []).some((u) => u.ligada)) {
      toast.warning("Desativada. A tarefa que a usa fica sem texto: escolha outra em Cadências.");
    }
    startTransition(() => router.refresh());
  }

  return (
    <AreaFormulario>
      <PageHeader
        title="Mensagens prontas"
        description="Os textos que o consultor encontra na ficha do lead e na Minha mesa, pela situação do cliente. Arraste para mudar a ordem."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            Nova mensagem
          </Button>
        }
      />

      <Tabs value={produto} onValueChange={(v) => setProduto(v as Produto)} className="mb-4">
        <TabsList aria-label="Produto">
          {PRODUTOS_ATIVOS.map((p) => (
            <TabsTrigger key={p} value={p}>
              <span className="sm:hidden">{PRODUTO_LABEL_CURTO[p]}</span>
              <span className="max-sm:hidden">{PRODUTO_LABEL[p]}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <TemplatesList
        key={produto}
        templates={templates.filter((t) => t.produto === produto)}
        usos={usos}
        onReorder={reorder}
        onEdit={(t) => setEditing(t)}
        onDelete={deleteTemplate}
        onToggleAtiva={toggleAtiva}
      />

      <TemplateEditDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        template={editing === "new" ? null : editing}
        produto={produto}
        onSaved={() => startTransition(() => router.refresh())}
      />
    </AreaFormulario>
  );
}
