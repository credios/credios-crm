"use client";

import { Pencil, Plus, ShieldCheck, ShieldOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { UserEditDialog, type UserRow } from "./user-edit-dialog";
import { UserInviteDialog } from "./user-invite-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { PERFIL_LABEL } from "@/lib/auth/types";
import { formatDateTimeBr } from "@/lib/formatters/date";
import { tempoRelativo } from "@/lib/leads/tempo-relativo";

type Props = {
  users: UserRow[];
  currentUserId: string;
};

export function UsuariosPageClient({ users, currentUserId }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);

  const refresh = () => startTransition(() => router.refresh());

  return (
    <>
      <PageHeader
        title="Usuários"
        count={users.length}
        description="Convide pessoas, mude perfis e desative contas."
        actions={
          <Button onClick={() => setInviteOpen(true)}>
            <Plus className="size-4" /> Convidar usuário
          </Button>
        }
      />

      <Table>
        <THead>
          <Tr>
            <Th>Nome</Th>
            <Th>E-mail</Th>
            <Th>Perfil</Th>
            <Th>Situação</Th>
            <Th>2FA</Th>
            <Th>Último acesso</Th>
            <Th>Criado</Th>
            <Th className="w-10">
              <span className="sr-only">Editar</span>
            </Th>
          </Tr>
        </THead>
        <TBody>
          {users.length === 0 ? (
            <tr>
              <td colSpan={8}>
                <EmptyState size="inline" title="Nenhum usuário cadastrado." />
              </td>
            </tr>
          ) : (
            users.map((u) => {
              const isSelf = u.id === currentUserId;
              return (
                <Tr key={u.id}>
                  <Td className="min-w-40 font-medium text-fg-primary" title={u.nome}>
                    {u.nome}
                    {isSelf && <span className="ml-2 text-xs font-normal text-fg-tertiary">(você)</span>}
                  </Td>
                  <Td className="min-w-48 text-fg-secondary" title={u.email}>
                    {u.email}
                  </Td>
                  <Td className="min-w-28">
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge variant="outline">{PERFIL_LABEL[u.perfil]}</Badge>
                      {u.perfil === "consultor" && u.moduloParceiros && (
                        <Badge variant="neutral" title="Módulo de parceiros ligado">
                          Parceiros{u.carteira ? ` · ${u.carteira}` : ""}
                        </Badge>
                      )}
                    </div>
                  </Td>
                  <Td className="min-w-24">
                    {u.ativo ? (
                      <Badge variant="success">Ativo</Badge>
                    ) : (
                      <Badge variant="neutral">Desativado</Badge>
                    )}
                  </Td>
                  <Td>
                    {u.hasMfa ? (
                      <ShieldCheck className="size-4 text-success-fg" aria-label="Com 2FA" />
                    ) : (
                      <ShieldOff className="size-4 text-fg-tertiary" aria-label="Sem 2FA" />
                    )}
                  </Td>
                  <Td className="min-w-36 text-fg-secondary">
                    {u.lastSignInAt ? tempoRelativo(u.lastSignInAt) : "Nunca entrou"}
                  </Td>
                  <Td
                    className="min-w-32 text-fg-secondary"
                    title={u.createdAt ? formatDateTimeBr(u.createdAt) : ""}
                  >
                    {u.createdAt ? tempoRelativo(u.createdAt) : "—"}
                  </Td>
                  <Td className="w-10">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setEditing(u)}
                      aria-label={`Editar ${u.nome}`}
                    >
                      <Pencil className="size-4" />
                    </Button>
                  </Td>
                </Tr>
              );
            })
          )}
        </TBody>
      </Table>

      <UserInviteDialog open={inviteOpen} onOpenChange={setInviteOpen} onInvited={refresh} />
      {editing && (
        <UserEditDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          user={editing}
          isSelf={editing.id === currentUserId}
          responsaveis={users.filter(
            (u) =>
              u.id !== editing.id &&
              u.ativo &&
              (u.perfil === "admin" ||
                u.perfil === "gerente" ||
                (u.perfil === "consultor" && u.moduloParceiros)),
          )}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
    </>
  );
}
