"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Section } from "@/components/shared/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  BANCOS_PARCEIROS,
  STATUS_PROPOSTA_BANCO_LABEL,
} from "@/lib/constants";
import { formatRelative } from "@/lib/formatters/date";

export type LeadBancoRow = {
  id: string;
  banco: string;
  status: string;
  enviadoEm: Date | string;
  atualizadoEm: Date | string;
  observacoes: string | null;
};

const STATUS_OPTIONS = Object.entries(STATUS_PROPOSTA_BANCO_LABEL);

// Valor sentinela do select — nunca persiste: o nome digitado é o que vai pra API.
const OUTRO_VALUE = "__outro__";

/** Mostra o NOME do status no seletor, nunca a chave interna ("em_analise"). */
function rotuloStatusBanco(v: unknown): string {
  return typeof v === "string" ? (STATUS_PROPOSTA_BANCO_LABEL[v] ?? v) : "";
}

/**
 * Bancos e propostas (plano de design, 3.2): tabela com o status de cada banco e
 * "Adicionar banco" só quando se pede (antes o formulário ficava sempre aberto).
 */
export function LeadBancosCard({
  leadId,
  rows,
  canEdit,
}: {
  leadId: string;
  rows: LeadBancoRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [adicionando, setAdicionando] = useState(false);
  const [banco, setBanco] = useState("");
  const [bancoOutro, setBancoOutro] = useState("");
  const [status, setStatus] = useState("enviado");
  const [observacoes, setObservacoes] = useState("");
  const [pending, setPending] = useState(false);

  const isOutro = banco === OUTRO_VALUE;
  const bancoFinal = isOutro
    ? bancoOutro.trim().replace(/\s+/g, " ").slice(0, 80)
    : banco;

  function fechar() {
    setAdicionando(false);
    setBanco("");
    setBancoOutro("");
    setStatus("enviado");
    setObservacoes("");
  }

  async function addBanco() {
    if (!bancoFinal) {
      toast.error(isOutro ? "Informe o nome do banco ou fundo." : "Escolha um banco.");
      return;
    }
    setPending(true);
    const res = await fetch(`/api/leads/${leadId}/bancos`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        banco: bancoFinal,
        status,
        observacoes: observacoes.trim() || null,
      }),
    });
    setPending(false);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error("Não foi possível salvar o banco.", {
        description: typeof json.error === "string" ? json.error : undefined,
      });
      return;
    }
    toast.success("Banco atualizado.");
    fechar();
    startTransition(() => router.refresh());
  }

  async function updateStatus(row: LeadBancoRow, novoStatus: string) {
    const res = await fetch(`/api/leads/${leadId}/bancos/${row.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: novoStatus, observacoes: row.observacoes }),
    });
    if (!res.ok) {
      toast.error("Não foi possível atualizar o status do banco. Tente de novo.");
      return;
    }
    toast.success("Status do banco atualizado.");
    startTransition(() => router.refresh());
  }

  return (
    <Section
      className="mt-4 pt-4"
      title="Bancos e propostas"
      action={
        canEdit && !adicionando ? (
          <Button size="sm" variant="outline" onClick={() => setAdicionando(true)}>
            <Plus />
            Adicionar banco
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-3">
        {rows.length === 0 ? (
          <p className="text-sm text-fg-secondary">
            Nenhum banco vinculado. Quando o lead avançar para documentação enviada ou negociação,
            registre aqui quem recebeu a proposta.
          </p>
        ) : (
          <Table>
            <THead>
              <Tr>
                <Th>Banco</Th>
                <Th>Status</Th>
                <Th>Atualizado</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((row) => (
                <Tr key={row.id} className="h-auto">
                  <Td className="py-2 align-top">
                    <p className="font-medium text-fg-primary">{row.banco}</p>
                    {row.observacoes && (
                      <p className="mt-0.5 text-xs break-words whitespace-normal text-fg-secondary">
                        {row.observacoes}
                      </p>
                    )}
                  </Td>
                  <Td className="py-2 align-top">
                    {canEdit ? (
                      <Select value={row.status} onValueChange={(v) => v && updateStatus(row, v)}>
                        <SelectTrigger size="sm" className="w-40" aria-label={`Status de ${row.banco}`}>
                          <SelectValue>{rotuloStatusBanco}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {STATUS_OPTIONS.map(([value, label]) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      rotuloStatusBanco(row.status)
                    )}
                  </Td>
                  <Td className="py-2 align-top text-xs text-fg-secondary">
                    enviado {formatRelative(row.enviadoEm)}
                    <br />
                    atualizado {formatRelative(row.atualizadoEm)}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}

        {canEdit && adicionando && (
          <div className="space-y-3 rounded-lg border border-line-subtle bg-sunken p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Banco</Label>
                <Select value={banco} onValueChange={(v) => setBanco(v ?? "")}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Escolha" />
                  </SelectTrigger>
                  <SelectContent>
                    {BANCOS_PARCEIROS.map((b) => (
                      <SelectItem key={b} value={b}>
                        {b}
                      </SelectItem>
                    ))}
                    <SelectItem value={OUTRO_VALUE}>Outro (banco ou fundo não listado)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {isOutro && (
                <div className="space-y-1.5">
                  <Label htmlFor="banco-outro-nome">Nome do banco ou fundo</Label>
                  <Input
                    id="banco-outro-nome"
                    value={bancoOutro}
                    maxLength={80}
                    placeholder="Ex.: Fundo XPTO Capital"
                    onChange={(e) => setBancoOutro(e.currentTarget.value)}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v ?? "enviado")}>
                  <SelectTrigger className="w-full">
                    <SelectValue>{rotuloStatusBanco}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Observação</Label>
              <Textarea
                rows={2}
                value={observacoes}
                onChange={(e) => setObservacoes(e.currentTarget.value)}
                placeholder="Pendências, retorno do banco, condição recebida…"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={fechar} disabled={pending}>
                Cancelar
              </Button>
              <Button size="sm" onClick={addBanco} disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : <Plus />}
                Adicionar ou atualizar
              </Button>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}
