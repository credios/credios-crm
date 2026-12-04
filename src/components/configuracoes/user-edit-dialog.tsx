"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { PERFIL_LABEL, type Perfil } from "@/lib/auth/types";
import { mensagemDeErro } from "@/lib/mensagens-erro";

export type UserRow = {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  ativo: boolean;
  /** Chave do módulo de parceiros (0062). */
  moduloParceiros?: boolean;
  /** Quantos parceiros a pessoa tem na carteira. */
  carteira?: number;
  hasMfa: boolean;
  lastSignInAt?: Date | string | null;
  createdAt?: Date | string;
};

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  user: UserRow;
  isSelf: boolean;
  /** Quem pode receber a carteira desta pessoa, se ela perder o acesso. */
  responsaveis?: UserRow[];
  onSaved: () => void;
};

const TRIAGEM = "__triagem__";

export function UserEditDialog({
  open,
  onOpenChange,
  user,
  isSelf,
  responsaveis = [],
  onSaved,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && (
          <UserEditForm
            key={user.id}
            user={user}
            isSelf={isSelf}
            responsaveis={responsaveis}
            onCancel={() => onOpenChange(false)}
            onSaved={() => {
              onSaved();
              onOpenChange(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function UserEditForm({
  user,
  isSelf,
  responsaveis,
  onCancel,
  onSaved,
}: {
  user: UserRow;
  isSelf: boolean;
  responsaveis: UserRow[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [nome, setNome] = useState(user.nome);
  const [perfil, setPerfil] = useState<Perfil>(user.perfil);
  const [ativo, setAtivo] = useState(user.ativo);
  const [modulo, setModulo] = useState(user.moduloParceiros ?? false);
  // Pessoa com carteira que perde o acesso: para quem vão os parceiros.
  const [carteiraPara, setCarteiraPara] = useState<string | null>(null);
  const perdeCarteira =
    (user.carteira ?? 0) > 0 &&
    (!ativo || perfil === "marketing" || (perfil === "consultor" && !modulo));
  const [pending, setPending] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSave() {
    setError(null);
    if (nome.trim().length < 2) {
      setError("Informe o nome (mínimo de 2 letras).");
      return;
    }
    if (perdeCarteira && !carteiraPara) {
      setError(`Escolha para quem vão os ${user.carteira} parceiro(s) da carteira de ${user.nome}.`);
      return;
    }
    setPending(true);
    const res = await fetch(`/api/configuracoes/usuarios/${user.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nome: nome.trim(),
        perfil,
        ativo,
        moduloParceiros: modulo,
        ...(perdeCarteira && carteiraPara
          ? { carteiraPara: carteiraPara === TRIAGEM ? null : carteiraPara }
          : {}),
      }),
    });
    setPending(false);
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      const msg = mensagemDeErro(json, "salvar o usuário");
      setError(msg);
      toast.error(msg);
      return;
    }
    toast.success("Usuário atualizado.");
    onSaved();
  }

  async function onResetMfa() {
    if (!confirm(`Remover o 2FA de ${user.nome}? No próximo acesso, a pessoa precisará configurar de novo (administrador) ou ficará sem 2FA.`)) return;
    setResetting(true);
    const res = await fetch(`/api/configuracoes/usuarios/${user.id}/reset-mfa`, {
      method: "POST",
    });
    setResetting(false);
    const json = (await res.json().catch(() => ({}))) as { error?: string; removed?: number };
    if (!res.ok) {
      toast.error(mensagemDeErro(json, "redefinir o 2FA"));
      return;
    }
    toast.success("2FA redefinido.");
    onSaved();
  }

  async function onDelete() {
    const msg = [
      `Excluir ${user.nome} de vez?`,
      "",
      "Não dá para desfazer. O acesso ao sistema é revogado na hora.",
      "",
      "Os leads desta pessoa voltam para Sem dono.",
      "O histórico de interações e a auditoria ficam preservados, sem o nome do autor.",
      "",
      "Para confirmar, digite EXCLUIR na próxima janela.",
    ].join("\n");
    if (!confirm(msg)) return;
    const txt = window.prompt(`Digite EXCLUIR para excluir ${user.nome}:`);
    if (txt?.trim().toUpperCase() !== "EXCLUIR") {
      toast.error("Exclusão cancelada: o texto digitado não confere.");
      return;
    }
    setDeleting(true);
    const res = await fetch(`/api/configuracoes/usuarios/${user.id}`, {
      method: "DELETE",
    });
    setDeleting(false);
    const json = (await res
      .json()
      .catch(() => ({}))) as {
      error?: string;
      leadsAtribuidosAtivos?: number;
    };
    if (!res.ok) {
      const m = mensagemDeErro(json, "excluir o usuário");
      setError(m);
      toast.error(m);
      return;
    }
    const liberados = json.leadsAtribuidosAtivos ?? 0;
    toast.success(`${user.nome} excluído.`, {
      description:
        liberados > 0
          ? `${liberados} lead${liberados === 1 ? "" : "s"} ${
              liberados === 1 ? "voltou" : "voltaram"
            } para sem dono.`
          : undefined,
    });
    onSaved();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Editar usuário</DialogTitle>
        <DialogDescription>
          {user.email}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-3 py-2">
        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {isSelf && (
          <Alert variant="neutral">
            <AlertDescription>
              Este é o seu usuário. Você não pode mudar o próprio perfil nem se
              desativar, para não perder o acesso.
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="ed-nome">Nome</Label>
          <Input
            id="ed-nome"
            value={nome}
            onChange={(e) => setNome(e.currentTarget.value)}
            disabled={pending}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Perfil</Label>
          <Select
            value={perfil}
            onValueChange={(v) => setPerfil((v ?? "consultor") as Perfil)}
            disabled={pending || isSelf}
          >
            <SelectTrigger>
              <SelectValue>
                {(v: unknown) =>
                  typeof v === "string" ? PERFIL_LABEL[v as Perfil] ?? v : null
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Administrador</SelectItem>
              <SelectItem value="gerente">Gerente</SelectItem>
              <SelectItem value="consultor">Consultor</SelectItem>
              <SelectItem value="marketing">Marketing</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <Switch
            checked={ativo}
            onCheckedChange={setAtivo}
            disabled={pending || isSelf}
            id="ed-ativo"
          />
          <Label htmlFor="ed-ativo" className="cursor-pointer">
            {ativo ? "Ativo" : "Desativado"}
          </Label>
        </div>

        {perfil === "consultor" ? (
          <div className="flex items-start gap-2">
            <Switch
              checked={modulo}
              onCheckedChange={setModulo}
              disabled={pending}
              id="ed-modulo"
              className="mt-0.5"
            />
            <Label htmlFor="ed-modulo" className="cursor-pointer flex-col items-start gap-0.5">
              <span>Módulo de parceiros</span>
              <span className="text-xs font-normal text-fg-secondary">
                Cadastra parceiros, tem carteira própria e recebe os leads que eles indicam.
              </span>
            </Label>
          </div>
        ) : perfil === "admin" || perfil === "gerente" ? (
          <p className="text-xs text-fg-secondary">
            Administradores e gerentes têm o módulo de parceiros sempre.
          </p>
        ) : null}

        {perdeCarteira && (
          <div className="space-y-1.5 rounded-lg border border-warning-border bg-warning-bg p-3">
            <Label>
              Para quem vão os {user.carteira} parceiro(s) de {user.nome}?
            </Label>
            <Select value={carteiraPara ?? ""} onValueChange={(v) => setCarteiraPara(v || null)}>
              <SelectTrigger>
                <SelectValue placeholder="Escolha o novo responsável">
                  {(v: unknown) =>
                    v === TRIAGEM
                      ? "Triagem (sem responsável)"
                      : (responsaveis.find((r) => r.id === v)?.nome ?? null)
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {responsaveis.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.nome}
                  </SelectItem>
                ))}
                <SelectItem value={TRIAGEM}>Triagem (sem responsável)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-fg-secondary">
              Os leads ainda no começo vão junto; os que já estão em documentação ou negociação
              ficam com quem atende.
            </p>
          </div>
        )}

        <div className="space-y-2 rounded-lg border border-line-subtle bg-sunken p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium">Autenticação em duas etapas</p>
              <p className="text-xs text-fg-secondary">
                {user.hasMfa
                  ? "A pessoa tem 2FA ativo."
                  : "A pessoa ainda não configurou o 2FA."}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={onResetMfa}
              disabled={resetting || !user.hasMfa}
            >
              {resetting && <Loader2 className="size-4 animate-spin" />}
              Redefinir 2FA
            </Button>
          </div>
        </div>
      </div>

      <DialogFooter className="sm:justify-between">
        {!isSelf ? (
          <Button
            variant="destructive"
            onClick={onDelete}
            disabled={deleting || pending}
            className="sm:mr-auto"
          >
            {deleting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Trash2 className="size-4" />
            )}
            Excluir usuário
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button variant="outline" onClick={onCancel} disabled={pending}>
            Cancelar
          </Button>
          <Button onClick={onSave} disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />}
            Salvar
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
