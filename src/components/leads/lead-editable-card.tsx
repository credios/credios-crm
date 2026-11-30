"use client";

import { Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { DefinitionList, type CampoDef } from "@/components/shared/definition-list";
import { Section } from "@/components/shared/section";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/tooltip";

type Props = {
  title: string;
  /** Linha de apoio sob o título ("Imóvel dado em garantia"). */
  description?: string;
  canEdit: boolean;
  /**
   * Campos em modo de leitura. Campo vazio não aparece: o fim da seção diz quais
   * faltam ("+ CPF, estado civil"). Aceita copiar, link e número como na
   * `DefinitionList`.
   */
  view: { label: string; value: ReactNode; copiar?: string; href?: string; numerico?: boolean }[];
  /** Componente de form (controlled) renderizado em modo EDIT. */
  edit: ReactNode;
  /** Função de validação opcional. Retorna mensagem ou null. */
  validate?: () => string | null;
  /** Payload PATCH /api/leads/[id] enviado ao salvar. */
  buildPayload: () => Record<string, unknown>;
  /** Callback após save bem-sucedido (ex: reset state local). */
  onSavedReset?: () => void;
  leadId: string;
  /** Primeira seção do painel: sem o fio de cima. */
  primeira?: boolean;
};

function vazio(valor: ReactNode): boolean {
  return valor == null || valor === "" || valor === "—" || valor === false;
}

/**
 * Seção editável do painel de dados da ficha (plano de design, 5.11): título,
 * lápis no hover e `DefinitionList` com os campos preenchidos. Edição POR
 * SEÇÃO, como antes (decisão 23: nada de edição no próprio campo).
 */
export function LeadEditableCard({
  title,
  description,
  canEdit,
  view,
  edit,
  validate,
  buildPayload,
  onSavedReset,
  leadId,
  primeira,
}: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setError(null);
    if (validate) {
      const msg = validate();
      if (msg) {
        setError(msg);
        return;
      }
    }
    setPending(true);
    const res = await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(buildPayload()),
    });
    setPending(false);
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      const msg =
        typeof json.error === "string" ? json.error : "Confira os campos e tente de novo.";
      setError(msg);
      toast.error(`Não foi possível salvar ${title.toLowerCase()}.`, { description: msg });
      return;
    }
    toast.success("Salvo.");
    setEditing(false);
    onSavedReset?.();
    startTransition(() => router.refresh());
  }

  function handleCancel() {
    setEditing(false);
    setError(null);
    onSavedReset?.();
  }

  const campos: CampoDef[] = view.map((v) => ({
    label: v.label,
    valor: v.value,
    copiar: v.copiar,
    href: v.href,
    numerico: v.numerico,
  }));
  const tudoVazio = campos.every((c) => vazio(c.valor));

  return (
    <Section
      bare={primeira}
      className={primeira ? "group/secao" : "group/secao mt-4 pt-4"}
      title={title}
      action={
        canEdit && !editing ? (
          <Dica texto={`Editar ${title.toLowerCase()}`}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Editar ${title.toLowerCase()}`}
              onClick={() => setEditing(true)}
              className="opacity-0 transition-opacity group-hover/secao:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
            >
              <Pencil />
            </Button>
          </Dica>
        ) : undefined
      }
    >
      {description && !editing && (
        <p className="-mt-2 mb-2 text-xs text-fg-tertiary">{description}</p>
      )}
      {editing ? (
        <div className="space-y-3">
          {edit}
          {error && (
            <p role="alert" className="text-sm text-danger-fg">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={handleSave} disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Salvar
            </Button>
            <Button size="sm" variant="ghost" onClick={handleCancel} disabled={pending}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : tudoVazio ? (
        <p className="py-1 text-sm text-fg-secondary">
          Nenhum dado.
          {canEdit && (
            <>
              {" "}
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="text-text-link hover:underline"
              >
                Preencher
              </button>
            </>
          )}
        </p>
      ) : (
        <DefinitionList campos={campos} />
      )}
    </Section>
  );
}
