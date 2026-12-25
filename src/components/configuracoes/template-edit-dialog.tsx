"use client";

import { Eye, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { STATUS_LEAD_LABEL } from "@/lib/constants";
import { mensagemDeErro } from "@/lib/mensagens-erro";
import {
  PRODUTO_LABEL,
  PRODUTO_PADRAO,
  PRODUTOS_ATIVOS,
  type Produto,
} from "@/lib/produtos";
import { statusRotulo } from "@/lib/status/visual";
import { renderTemplate, SAMPLE_CONDOMINIO, SAMPLE_LEAD } from "@/lib/templates";

export type TemplateRow = {
  id: string;
  nome: string;
  ordem: number;
  conteudo: string;
  statusAplicavel: string[] | null;
  produto: string;
  ativa: boolean;
};

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  template: TemplateRow | null; // null = create
  onSaved: () => void;
};

export function TemplateEditDialog({ open, onOpenChange, template, onSaved }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="max-h-[90vh] overflow-y-auto">
        {open && (
          <TemplateForm
            key={template?.id ?? "new"}
            template={template}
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

function TemplateForm({
  template,
  onCancel,
  onSaved,
}: {
  template: TemplateRow | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [nome, setNome] = useState(template?.nome ?? "");
  const [conteudo, setConteudo] = useState(template?.conteudo ?? "");
  const [statusAplicavel, setStatusAplicavel] = useState<string[]>(
    template?.statusAplicavel ?? ["novo"],
  );
  const [ativa, setAtiva] = useState(template?.ativa ?? true);
  const [produto, setProduto] = useState<string>(template?.produto ?? PRODUTO_PADRAO);
  const [showPreview, setShowPreview] = useState(false);
  const statuses = useStatusConfig();
  // Etapas ativas, na ordem do funil. Etapas já marcadas na mensagem entram
  // mesmo desativadas, para a pessoa poder tirá-las.
  const opcoesStatus = statuses
    .filter((s) => s.ativo !== false || statusAplicavel.includes(s.key))
    .sort((a, b) => a.ordem - b.ordem)
    .map((s) => s.key);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleStatus(s: string, checked: boolean) {
    setStatusAplicavel((prev) => {
      if (checked) return Array.from(new Set([...prev, s]));
      return prev.filter((x) => x !== s);
    });
  }

  async function onSubmit() {
    setError(null);
    if (nome.trim().length < 2) {
      setError("Dê um nome à mensagem (mínimo de 2 letras).");
      return;
    }
    if (conteudo.trim().length < 5) {
      setError("Escreva o texto da mensagem.");
      return;
    }
    if (statusAplicavel.length === 0) {
      setError("Marque pelo menos uma etapa em que a mensagem aparece.");
      return;
    }

    setPending(true);
    const payload = {
      nome: nome.trim(),
      conteudo: conteudo.trim(),
      statusAplicavel,
      produto,
      ativa,
    };
    const url = template
      ? `/api/configuracoes/mensagens/${template.id}`
      : "/api/configuracoes/mensagens";
    const method = template ? "PATCH" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    setPending(false);
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      const msg = mensagemDeErro(json, "salvar a mensagem");
      setError(msg);
      toast.error(msg);
      return;
    }
    toast.success(template ? "Mensagem atualizada." : "Mensagem criada.");
    onSaved();
  }

  const preview = renderTemplate(
    conteudo,
    produto === "CONDOMINIO" ? SAMPLE_CONDOMINIO : SAMPLE_LEAD,
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{template ? "Editar mensagem" : "Nova mensagem"}</DialogTitle>
        <DialogDescription>
          Palavras que o sistema troca pelos dados do lead:{" "}
          <code className="text-xs">{"{{saudacao}}"}</code> (Bom dia, Boa tarde ou Boa noite, conforme a hora),{" "}
          <code className="text-xs">{"{{nome}}"}</code>,{" "}
          <code className="text-xs">{"{{primeiro_nome}}"}</code>,{" "}
          <code className="text-xs">{"{{valor_credito}}"}</code>,{" "}
          <code className="text-xs">{"{{valor_imovel}}"}</code>,{" "}
          <code className="text-xs">{"{{cidade}}"}</code>,{" "}
          <code className="text-xs">{"{{estado}}"}</code>. A mensagem com{" "}
          <code className="text-xs">{"{{resumo_conversa}}"}</code> é a primeira do consultor para quem já conversou com a
          Heloísa: retoma o que o cliente contou, e <code className="text-xs">{"{{proximo_passo}}"}</code> fala da
          reunião marcada ou oferece ligação. Em condomínio,{" "}
          <code className="text-xs">{"{{nome}}"}</code> é o nome do condomínio e{" "}
          <code className="text-xs">{"{{sindico}}"}</code> o primeiro nome do síndico.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-2">
        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="t-nome">Nome da mensagem</Label>
            <Input
              id="t-nome"
              value={nome}
              onChange={(e) => setNome(e.currentTarget.value)}
              placeholder="Ex.: Boas-vindas, Retorno sem resposta"
              disabled={pending}
            />
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={ativa} onCheckedChange={setAtiva} disabled={pending} />
            <Label className="cursor-pointer">{ativa ? "Ativa" : "Desativada"}</Label>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Produto</Label>
          <Select value={produto} onValueChange={(v) => setProduto(v ?? PRODUTO_PADRAO)} disabled={pending}>
            <SelectTrigger className="w-full sm:w-80">
              <SelectValue>
                {(v: unknown) => PRODUTO_LABEL[v as Produto] ?? String(v ?? "")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {PRODUTOS_ATIVOS.map((p) => (
                <SelectItem key={p} value={p}>
                  {PRODUTO_LABEL[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Etapas em que aparece</Label>
          <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 rounded-lg border border-line-subtle bg-sunken p-3 sm:grid-cols-2">
            {opcoesStatus.map((s) => (
              <label
                key={s}
                className="flex items-start gap-2 text-sm cursor-pointer leading-snug"
              >
                <Checkbox
                  checked={statusAplicavel.includes(s)}
                  onCheckedChange={(v) => toggleStatus(s, v === true)}
                  disabled={pending}
                  className="mt-0.5 shrink-0"
                />
                <span>{statusRotulo(s, statuses, STATUS_LEAD_LABEL)}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="t-conteudo">Conteúdo</Label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowPreview((v) => !v)}
              disabled={pending}
            >
              <Eye className="size-4" />
              {showPreview ? "Esconder exemplo" : "Ver com um lead de exemplo"}
            </Button>
          </div>
          <Textarea
            id="t-conteudo"
            rows={6}
            value={conteudo}
            onChange={(e) => setConteudo(e.currentTarget.value)}
            placeholder="{{saudacao}}, {{primeiro_nome}}! …"
            disabled={pending}
          />
          {showPreview && (
            <div className="rounded-lg border border-line bg-card p-3 text-sm">
              <p className="mb-1.5 text-2xs font-medium uppercase tracking-wider text-fg-tertiary">
                Exemplo com um lead fictício
              </p>
              <pre className="whitespace-pre-wrap font-sans">{preview}</pre>
            </div>
          )}
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onCancel} disabled={pending}>
          Cancelar
        </Button>
        <Button onClick={onSubmit} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {template ? "Salvar alterações" : "Criar mensagem"}
        </Button>
      </DialogFooter>
    </>
  );
}
