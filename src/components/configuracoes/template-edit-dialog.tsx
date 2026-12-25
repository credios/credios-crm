"use client";

import { Eye, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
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
import { variaveisSemValor } from "@/lib/leads/mensagem-pronta";
import { doCatalogo } from "@/lib/mensagens/catalogo";
import { mensagemDeErro } from "@/lib/mensagens-erro";
import {
  PRODUTO_LABEL,
  PRODUTO_PADRAO,
  PRODUTOS_ATIVOS,
  type Produto,
} from "@/lib/produtos";
import { statusRotulo } from "@/lib/status/visual";
import { renderTemplate, SAMPLE_CONDOMINIO, SAMPLE_LEAD, VARIAVEIS } from "@/lib/templates";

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
  /** Produto da aba aberta, para a mensagem nova. */
  produto?: string;
  onSaved: () => void;
};

export function TemplateEditDialog({ open, onOpenChange, template, produto, onSaved }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="max-h-[90vh] overflow-y-auto">
        {open && (
          <TemplateForm
            key={template?.id ?? "new"}
            template={template}
            produtoInicial={produto}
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
  produtoInicial = PRODUTO_PADRAO,
  onCancel,
  onSaved,
}: {
  template: TemplateRow | null;
  produtoInicial?: string;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [nome, setNome] = useState(template?.nome ?? "");
  const [conteudo, setConteudo] = useState(template?.conteudo ?? "");
  const [statusAplicavel, setStatusAplicavel] = useState<string[]>(template?.statusAplicavel ?? []);
  const [ativa, setAtiva] = useState(template?.ativa ?? true);
  const [produto, setProduto] = useState<string>(template?.produto ?? produtoInicial);
  const [showPreview, setShowPreview] = useState(false);
  const statuses = useStatusConfig();
  // Etapas ativas, na ordem do funil. Etapas já marcadas na mensagem entram
  // mesmo desativadas, para a pessoa poder tirá-las.
  const opcoesStatus = statuses
    .filter((s) => s.ativo !== false || statusAplicavel.includes(s.key))
    .sort((a, b) => a.ordem - b.ordem)
    .map((s) => s.key);
  const campo = useRef<HTMLTextAreaElement>(null);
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
    if (desconhecidas.length > 0) {
      setError(
        `O CRM não conhece ${desconhecidas.join(" e ")}. Use os botões abaixo do texto ou escreva entre colchetes, como [data].`,
      );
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
    { agenda: "[link da agenda]", docs: "[link dos documentos]" },
  );
  /** `{{variável}}` escrita errada: a mensagem ficaria sempre bloqueada. */
  const desconhecidas = variaveisSemValor(preview);
  const catalogo = doCatalogo(template?.id);

  function inserir(chave: string) {
    const el = campo.current;
    const trecho = `{{${chave}}}`;
    const inicio = el?.selectionStart ?? conteudo.length;
    const fim = el?.selectionEnd ?? conteudo.length;
    setConteudo(conteudo.slice(0, inicio) + trecho + conteudo.slice(fim));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(inicio + trecho.length, inicio + trecho.length);
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{template ? "Editar mensagem" : "Nova mensagem"}</DialogTitle>
        <DialogDescription>
          {catalogo
            ? `Quando usar: ${catalogo.quandoUsar}`
            : "O CRM troca as palavras entre chaves pelos dados do lead. O que estiver entre colchetes, como [data], o consultor completa antes de enviar."}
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
          <p className="text-xs text-fg-secondary">
            Sem etapa marcada, ela aparece só em “Outras situações” e nas tarefas que a usam.
          </p>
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
            ref={campo}
            id="t-conteudo"
            rows={8}
            value={conteudo}
            onChange={(e) => setConteudo(e.currentTarget.value)}
            placeholder="{{saudacao}}, {{primeiro_nome}}! …"
            disabled={pending}
          />
          <div className="flex flex-wrap gap-1" role="group" aria-label="Inserir dado do lead">
            {VARIAVEIS.filter((v) => !v.so || v.so === produto).map((v) => (
              <Button
                key={v.chave}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => inserir(v.chave)}
                disabled={pending}
              >
                {v.rotulo}
              </Button>
            ))}
          </div>
          {showPreview && (
            <div className="rounded-lg border border-line bg-card p-3 text-sm">
              <p className="mb-1.5 text-xs font-medium text-fg-secondary">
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
