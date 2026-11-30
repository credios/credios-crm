"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/leads/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { maskCpf } from "@/lib/formatters/cpf-cnpj";
import { tempoRelativo } from "@/lib/leads/tempo-relativo";
import { mensagemDeErro } from "@/lib/mensagens-erro";

export type Duplicidade = {
  id: string;
  cpf: string;
  criadoEm: string;
  novoId: string;
  novoNome: string;
  novoStatus: string;
  novoCriadoEm: string;
  existenteId: string;
  existenteNome: string;
  existenteStatus: string;
  existenteCriadoEm: string;
};

const fmtData = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  }).format(new Date(iso));

/**
 * Duplicidades de CPF pendentes: uma tabela, uma linha por par. "Resolver"
 * abre o diálogo com as duas fichas lado a lado e as duas saídas.
 */
export function DuplicidadesTabela({ duplicidades }: { duplicidades: Duplicidade[] }) {
  const [aberta, setAberta] = useState<Duplicidade | null>(null);
  const [resolvidas, setResolvidas] = useState<Set<string>>(new Set());

  const pendentes = duplicidades.filter((d) => !resolvidas.has(d.id));

  if (pendentes.length === 0) {
    return (
      <EmptyState
        title="Nenhuma duplicidade pendente"
        description="Quando o mesmo CPF entrar mais de uma vez, o par aparece aqui para você decidir."
      />
    );
  }

  return (
    <>
      <Table>
        <THead>
          <Tr>
            <Th>CPF</Th>
            <Th>Lead novo</Th>
            <Th>Lead existente</Th>
            <Th>Detectada</Th>
            <Th className="w-px">
              <span className="sr-only">Resolver</span>
            </Th>
          </Tr>
        </THead>
        <TBody>
          {pendentes.map((d) => (
            <Tr key={d.id}>
              <Td className="min-w-32 tabular-nums text-fg-secondary">{maskCpf(d.cpf)}</Td>
              <Td className="min-w-52">
                <LeadDaLinha id={d.novoId} nome={d.novoNome} status={d.novoStatus} />
              </Td>
              <Td className="min-w-52">
                <LeadDaLinha id={d.existenteId} nome={d.existenteNome} status={d.existenteStatus} />
              </Td>
              <Td className="min-w-24 text-fg-secondary">{tempoRelativo(d.criadoEm)}</Td>
              <Td className="w-px max-w-none">
                <Button variant="tonal" size="sm" onClick={() => setAberta(d)}>
                  Resolver
                </Button>
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>

      {aberta && (
        <ResolverDialog
          dup={aberta}
          onClose={() => setAberta(null)}
          onResolvida={() => {
            setResolvidas((r) => new Set(r).add(aberta.id));
            setAberta(null);
          }}
        />
      )}
    </>
  );
}

function LeadDaLinha({ id, nome, status }: { id: string; nome: string; status: string }) {
  return (
    <span className="flex items-center gap-2">
      <Link
        href={`/leads/${id}`}
        prefetch={false}
        className="truncate font-medium text-fg-primary hover:underline"
      >
        {nome}
      </Link>
      <StatusBadge status={status} className="shrink-0" />
    </span>
  );
}

function ResolverDialog({
  dup,
  onClose,
  onResolvida,
}: {
  dup: Duplicidade;
  onClose: () => void;
  onResolvida: () => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [pending, setPending] = useState<string | null>(null);

  async function resolver(resolucao: "manter_separado" | "descartar") {
    setPending(resolucao);
    const res = await fetch(`/api/duplicidades/${dup.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ resolucao }),
    });
    setPending(null);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(mensagemDeErro(json, "resolver a duplicidade"));
      return;
    }
    toast.success(resolucao === "manter_separado" ? "Mantidos como casos separados." : "Aviso descartado.");
    onResolvida();
    startTransition(() => router.refresh());
  }

  const fichas = [
    { rotulo: "Lead novo", id: dup.novoId, nome: dup.novoNome, status: dup.novoStatus, em: dup.novoCriadoEm },
    {
      rotulo: "Lead existente",
      id: dup.existenteId,
      nome: dup.existenteNome,
      status: dup.existenteStatus,
      em: dup.existenteCriadoEm,
    },
  ];

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Resolver duplicidade</DialogTitle>
          <DialogDescription>
            O mesmo CPF ({maskCpf(dup.cpf)}) entrou duas vezes. O lead novo foi criado normalmente:
            decida se são casos separados ou se o aviso deve ser descartado.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          {fichas.map((f) => (
            <div key={f.id} className="space-y-2 rounded-lg border border-line p-3">
              <p className="text-2xs font-medium uppercase tracking-wider text-fg-tertiary">
                {f.rotulo}
              </p>
              <p className="truncate text-sm font-semibold text-fg-primary">{f.nome}</p>
              <div className="flex items-center gap-2">
                <StatusBadge status={f.status} />
                <span className="text-xs text-fg-secondary">Criado em {fmtData(f.em)}</span>
              </div>
              <Link
                href={`/leads/${f.id}`}
                prefetch={false}
                target="_blank"
                className="inline-block text-xs text-text-link hover:underline"
              >
                Abrir ficha
              </Link>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={!!pending} onClick={() => void resolver("descartar")}>
            {pending === "descartar" && <Loader2 className="size-4 animate-spin" />}
            Descartar aviso
          </Button>
          <Button disabled={!!pending} onClick={() => void resolver("manter_separado")}>
            {pending === "manter_separado" && <Loader2 className="size-4 animate-spin" />}
            São casos separados
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
