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
import { naoFoiPossivel } from "@/lib/mensagens-erro";

type Props = {
  initial: TemplateRow[];
};

export function TemplatesPageClient({ initial }: Props) {
  const router = useRouter();
  const [templates, setTemplates] = useState(initial);
  const [editing, setEditing] = useState<TemplateRow | null | "new">(null);
  const [, startTransition] = useTransition();

  async function reorder(next: TemplateRow[]) {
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
      toast.error(naoFoiPossivel("excluir a mensagem"));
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
    startTransition(() => router.refresh());
  }

  return (
    <AreaFormulario>
      <PageHeader
        title="Mensagens prontas"
        description="Textos que aparecem na ficha do lead conforme a etapa. As palavras entre chaves duplas são trocadas pelos dados do lead."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            Nova mensagem
          </Button>
        }
      />

      <p className="mb-3 text-xs text-fg-secondary">
        Arraste para mudar a ordem em que aparecem na ficha do lead.
      </p>

      <TemplatesList
        templates={templates}
        onReorder={reorder}
        onEdit={(t) => setEditing(t)}
        onDelete={deleteTemplate}
        onToggleAtiva={toggleAtiva}
      />

      <TemplateEditDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        template={editing === "new" ? null : editing}
        onSaved={() => startTransition(() => router.refresh())}
      />
    </AreaFormulario>
  );
}
