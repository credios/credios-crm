"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { AreaFormulario } from "./configuracoes-nav";
import { RuleEditDialog } from "./rule-edit-dialog";
import { RulesList } from "./rules-list";
import { RuleTester } from "./rule-tester";
import { PageHeader } from "@/components/shared/page-header";
import { Section } from "@/components/shared/section";
import { Button } from "@/components/ui/button";
import { naoFoiPossivel } from "@/lib/mensagens-erro";
import type { RoutingRule } from "@/lib/routing/types";

type Props = {
  initialRules: RoutingRule[];
  usuarios: { id: string; nome: string; email: string; perfil: string }[];
};

export function RulesPageClient({ initialRules, usuarios }: Props) {
  const router = useRouter();
  const [rules, setRules] = useState(initialRules);
  const [editing, setEditing] = useState<RoutingRule | null | "new">(null);
  const [, startTransition] = useTransition();

  async function reorderInBackend(newOrder: RoutingRule[]) {
    setRules(newOrder); // optimistic
    const res = await fetch("/api/configuracoes/roteamento/reorder", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: newOrder.map((r) => r.id) }),
    });
    if (!res.ok) {
      toast.error(naoFoiPossivel("mudar a ordem das regras", "A lista foi recarregada."));
      router.refresh();
      return;
    }
    startTransition(() => router.refresh());
  }

  async function deleteRule(rule: RoutingRule) {
    const prev = rules;
    setRules(rules.filter((r) => r.id !== rule.id)); // optimistic
    const res = await fetch(`/api/configuracoes/roteamento/${rule.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setRules(prev);
      toast.error(naoFoiPossivel("excluir a regra"));
      return;
    }
    toast.success("Regra excluída.");
    startTransition(() => router.refresh());
  }

  async function toggleAtiva(rule: RoutingRule, ativa: boolean) {
    const prev = rules;
    setRules(rules.map((r) => (r.id === rule.id ? { ...r, ativa } : r)));
    const res = await fetch(`/api/configuracoes/roteamento/${rule.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nome: rule.nome,
        ativa,
        condicoes: rule.condicoes,
        acao: rule.acao,
        parametros: rule.parametros ?? {},
      }),
    });
    if (!res.ok) {
      setRules(prev);
      toast.error(naoFoiPossivel("atualizar a regra"));
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <AreaFormulario>
      <PageHeader
        title="Roteamento"
        description="Vale a regra de maior prioridade. Se nenhuma se aplicar, o lead fica sem dono."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            Nova regra
          </Button>
        }
      />

      <p className="mb-3 text-xs text-fg-secondary">
        Arraste para mudar a ordem: a regra de cima vale primeiro.
      </p>

      <RulesList
        rules={rules}
        usuarios={usuarios}
        onReorder={reorderInBackend}
        onEdit={(r) => setEditing(r)}
        onDelete={deleteRule}
        onToggleAtiva={toggleAtiva}
      />

      <Section title="Testar a distribuição">
        <RuleTester />
      </Section>

      <RuleEditDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        rule={editing === "new" ? null : editing}
        usuarios={usuarios}
        onSaved={() => startTransition(() => router.refresh())}
      />
    </AreaFormulario>
  );
}
