"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { FormFooter } from "@/components/shared/form-footer";
import { Section } from "@/components/shared/section";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { UFS } from "@/lib/constants";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";
import {
  PARCEIRO_ORIGEM_LABEL,
  PARCEIRO_ORIGENS,
  PARCEIRO_SEGMENTO_LABEL,
  PARCEIRO_SEGMENTOS,
  type ParceiroSegmento,
} from "@/lib/parceiros/constants";
import { maskCpfCnpj } from "@/lib/formatters/cpf-cnpj";
import { PRODUTO_LABEL, PRODUTOS_ATIVOS } from "@/lib/produtos";

// Cadastro manual de parceiro (indicação, prospecção ativa, evento).
// Quem tem o módulo de parceiros cadastra (vira o responsável); admin e
// gerente escolhem o responsável ou deixam na triagem. O sistema recusa
// parceiro repetido (documento, e-mail ou WhatsApp) e mostra de quem é.

type ConsultorOption = { id: string; nome: string };

export function ParceiroForm({
  consultores,
  isAdmin,
}: {
  consultores: ConsultorOption[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    nome: "",
    empresa: "",
    email: "",
    whatsapp: "",
    segmento: "",
    cidade: "",
    estado: "",
    origem: "prospeccao",
    notas: "",
    consultorId: "",
    cpfCnpj: "",
  });
  const [existente, setExistente] = useState<{ id: string; erro: string } | null>(null);

  const [produtos, setProdutos] = useState<string[]>(["CGI"]);

  function set<K extends keyof typeof f>(k: K, v: string) {
    setF((prev) => ({ ...prev, [k]: v }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.nome.trim().length < 2) {
      toast.error("Informe o nome do parceiro.");
      return;
    }
    if (produtos.length === 0) {
      toast.error("Habilite pelo menos um produto.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/parceiros", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          nome: f.nome,
          empresa: f.empresa || null,
          email: f.email || null,
          whatsapp: f.whatsapp || null,
          segmento: f.segmento || null,
          cidade: f.cidade || null,
          estado: f.estado || null,
          origem: f.origem,
          notas: f.notas || null,
          cpfCnpj: f.cpfCnpj || null,
          consultorId: isAdmin ? f.consultorId || null : undefined,
          produtosHabilitados: produtos,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { id: string };
        error?: string;
        existenteId?: string;
      };
      if (res.status === 409 && json.existenteId) {
        setExistente({ id: json.existenteId, erro: json.error ?? "Parceiro já cadastrado." });
        setBusy(false);
        return;
      }
      if (!res.ok || !json.data) {
        toast.error(mensagemDeErro(json, "cadastrar o parceiro"));
        setBusy(false);
        return;
      }
      toast.success("Parceiro cadastrado.");
      router.push(`/parceiros/${json.data.id}`);
    } catch {
      toast.error(naoFoiPossivel("cadastrar o parceiro", "Verifique a conexão e tente de novo."));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      {existente && (
        <div className="mb-4 rounded-lg border border-warning-border bg-warning-bg px-3 py-2.5 text-sm">
          {existente.erro}{" "}
          {isAdmin ? (
            <a href={`/parceiros/${existente.id}`} className="font-medium text-text-link hover:underline">
              Abrir o cadastro
            </a>
          ) : (
            <span className="text-fg-secondary">
              Se ele está trabalhando com você, peça a transferência ao administrador.
            </span>
          )}
        </div>
      )}
      <Section title="Dados do parceiro" bare>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="pf-nome">
              Nome <span className="text-danger-fg">*</span>
            </Label>
            <Input
              id="pf-nome"
              className="h-9"
              value={f.nome}
              onChange={(e) => set("nome", e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-empresa">Empresa</Label>
            <Input
              id="pf-empresa"
              className="h-9"
              value={f.empresa}
              onChange={(e) => set("empresa", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-doc">CPF ou CNPJ</Label>
            <Input
              id="pf-doc"
              className="h-9"
              value={f.cpfCnpj}
              onChange={(e) => set("cpfCnpj", maskCpfCnpj(e.target.value))}
              placeholder="Opcional agora; obrigatório no contrato"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Segmento</Label>
            <Select value={f.segmento} onValueChange={(v) => set("segmento", v ?? "")}>
              <SelectTrigger className="h-9 w-full">
                <SelectValue placeholder="Escolha o segmento">
                  {(v: unknown) =>
                    typeof v === "string" && v
                      ? (PARCEIRO_SEGMENTO_LABEL[v as ParceiroSegmento] ?? v)
                      : null
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {PARCEIRO_SEGMENTOS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {PARCEIRO_SEGMENTO_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-whatsapp">WhatsApp</Label>
            <Input
              id="pf-whatsapp"
              className="h-9"
              value={f.whatsapp}
              onChange={(e) => set("whatsapp", e.target.value)}
              placeholder="(47) 99999-9999"
              inputMode="tel"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-email">E-mail</Label>
            <Input
              id="pf-email"
              className="h-9"
              value={f.email}
              onChange={(e) => set("email", e.target.value)}
              type="email"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-cidade">Cidade</Label>
            <Input
              id="pf-cidade"
              className="h-9"
              value={f.cidade}
              onChange={(e) => set("cidade", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>UF</Label>
            <Select value={f.estado} onValueChange={(v) => set("estado", v ?? "")}>
              <SelectTrigger className="h-9 w-full">
                <SelectValue placeholder="UF" />
              </SelectTrigger>
              <SelectContent>
                {UFS.map((uf) => (
                  <SelectItem key={uf} value={uf}>
                    {uf}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Section>

      <Section title="Origem e responsável">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Origem</Label>
            <Select value={f.origem} onValueChange={(v) => set("origem", v ?? "")}>
              <SelectTrigger className="h-9 w-full">
                <SelectValue>
                  {(v: unknown) =>
                    PARCEIRO_ORIGEM_LABEL[v as (typeof PARCEIRO_ORIGENS)[number]] ?? String(v ?? "")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {/* "heloisa" e "portal" só nascem sozinhas. */}
                {PARCEIRO_ORIGENS.filter((o) => o !== "heloisa" && o !== "portal").map((o) => (
                  <SelectItem key={o} value={o}>
                    {PARCEIRO_ORIGEM_LABEL[o]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {isAdmin && (
            <div className="space-y-1.5">
              <Label>Responsável</Label>
              <Select value={f.consultorId} onValueChange={(v) => set("consultorId", v ?? "")}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="Deixar na triagem (sem dono)">
                    {(v: unknown) =>
                      typeof v === "string" && v
                        ? (consultores.find((c) => c.id === v)?.nome ?? null)
                        : null
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {consultores.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </Section>

      <Section title="O que o parceiro pode indicar">
        <div className="space-y-2">
          {PRODUTOS_ATIVOS.map((p) => (
            <label key={p} className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={produtos.includes(p)}
                onCheckedChange={(v) =>
                  setProdutos((prev) =>
                    v === true ? Array.from(new Set([...prev, p])) : prev.filter((x) => x !== p),
                  )
                }
              />
              {PRODUTO_LABEL[p]}
            </label>
          ))}
        </div>
        <div className="mt-4 space-y-1.5">
          <Label htmlFor="pf-notas">Notas (opcional)</Label>
          <Textarea
            id="pf-notas"
            value={f.notas}
            onChange={(e) => set("notas", e.target.value)}
            rows={3}
            placeholder="Contexto: quem indicou, volume esperado, observações"
          />
        </div>
      </Section>

      <FormFooter>
        <Button type="button" variant="outline" className="h-9" onClick={() => router.back()} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" className="h-9" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          Cadastrar parceiro
        </Button>
      </FormFooter>
    </form>
  );
}
