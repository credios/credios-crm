"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { DefinitionList, type CampoDef } from "@/components/shared/definition-list";
import { Section } from "@/components/shared/section";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import { Textarea } from "@/components/ui/textarea";
import { formatCpfOrCnpj, limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { formatPhoneNacional, whatsappUrl } from "@/lib/formatters/phone";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";
import {
  ATIVIDADE_INTERMEDIACAO,
  ATIVIDADE_INTERMEDIACAO_LABEL,
  PARCEIRO_MOTIVO_PERDA_LABEL,
  PARCEIRO_SEGMENTO_LABEL,
  PARCEIRO_SEGMENTOS,
  type AtividadeIntermediacao,
  type ParceiroSegmento,
} from "@/lib/parceiros/constants";

// Seção "Cadastro" do parceiro, com edição em diálogo. CPF/CNPJ importa: é
// pré-requisito do contrato e do portal.

type ParceiroDados = {
  id: string;
  nome: string;
  empresa: string | null;
  email: string | null;
  whatsapp: string | null;
  segmento: string | null;
  cidade: string | null;
  estado: string | null;
  cpfCnpj: string | null;
  /** O CNPJ já tem a atividade de intermediação? Declarado pelo parceiro. */
  atividadeIntermediacao: string | null;
  representanteNome: string | null;
  representanteCpf: string | null;
  notas: string | null;
};

const ehCnpj = (doc: string | null) => limparDocumento(doc).length === 14;
const ehCpf = (doc: string | null) => limparDocumento(doc).length === 11;
const rotuloAtividade = (v: unknown) =>
  ATIVIDADE_INTERMEDIACAO_LABEL[v as AtividadeIntermediacao] ?? null;

export function ParceiroEditar({
  parceiro,
  origem,
  motivoPerda,
}: {
  parceiro: ParceiroDados;
  /** Nome da origem ("Site", "Indicação"…), já traduzido. */
  origem: string;
  motivoPerda: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    nome: parceiro.nome,
    empresa: parceiro.empresa ?? "",
    email: parceiro.email ?? "",
    whatsapp: parceiro.whatsapp ?? "",
    segmento: parceiro.segmento ?? "",
    cidade: parceiro.cidade ?? "",
    estado: parceiro.estado ?? "",
    cpfCnpj: parceiro.cpfCnpj ?? "",
    atividadeIntermediacao: parceiro.atividadeIntermediacao ?? "",
    representanteNome: parceiro.representanteNome ?? "",
    representanteCpf: parceiro.representanteCpf ?? "",
    notas: parceiro.notas ?? "",
  });

  function set<K extends keyof typeof f>(k: K, v: string) {
    setF((prev) => ({ ...prev, [k]: v }));
  }

  async function salvar() {
    setBusy(true);
    try {
      const res = await fetch(`/api/parceiros/${parceiro.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          nome: f.nome,
          empresa: f.empresa || null,
          email: f.email || null,
          whatsapp: f.whatsapp || null,
          segmento: f.segmento || null,
          cidade: f.cidade || null,
          estado: f.estado || null,
          cpfCnpj: f.cpfCnpj || null,
          // Só faz sentido para CNPJ.
          atividadeIntermediacao: ehCnpj(f.cpfCnpj) ? f.atividadeIntermediacao || null : null,
          representanteNome: f.representanteNome || null,
          representanteCpf: f.representanteCpf || null,
          notas: f.notas || null,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(mensagemDeErro(json, "salvar o cadastro"));
        setBusy(false);
        return;
      }
      toast.success("Cadastro atualizado.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error(naoFoiPossivel("salvar o cadastro", "Verifique a conexão e tente de novo."));
    }
    setBusy(false);
  }

  const campos: CampoDef[] = [
    { label: "Empresa", valor: parceiro.empresa },
    {
      label: "WhatsApp",
      valor: parceiro.whatsapp ? formatPhoneNacional(parceiro.whatsapp) : null,
      href: whatsappUrl(parceiro.whatsapp) ?? undefined,
      copiar: parceiro.whatsapp ?? undefined,
    },
    {
      label: "E-mail",
      valor: parceiro.email,
      href: parceiro.email ? `mailto:${parceiro.email}` : undefined,
      copiar: parceiro.email ?? undefined,
    },
    { label: "Cidade/UF", valor: [parceiro.cidade, parceiro.estado].filter(Boolean).join("/") || null },
    {
      label: ehCnpj(parceiro.cpfCnpj) ? "CNPJ" : ehCpf(parceiro.cpfCnpj) ? "CPF" : "CPF ou CNPJ",
      valor: formatCpfOrCnpj(parceiro.cpfCnpj) || null,
    },
    ...(ehCnpj(parceiro.cpfCnpj)
      ? [
          {
            label: "Atividade de intermediação",
            valor: rotuloAtividade(parceiro.atividadeIntermediacao),
          },
        ]
      : []),
    {
      label: "Representante legal",
      valor: parceiro.representanteNome
        ? `${parceiro.representanteNome}${
            parceiro.representanteCpf ? ` · CPF ${formatCpfOrCnpj(parceiro.representanteCpf)}` : ""
          }`
        : null,
    },
  ];
  campos.push({ label: "Origem", valor: origem });
  if (motivoPerda) {
    const [chave, ...resto] = motivoPerda.split(":");
    const label =
      PARCEIRO_MOTIVO_PERDA_LABEL[chave as keyof typeof PARCEIRO_MOTIVO_PERDA_LABEL] ??
      chave;
    campos.push({
      label: "Motivo da perda",
      valor: [label, resto.join(":").trim()].filter(Boolean).join(", "),
    });
  }

  return (
    <Section
      title="Cadastro"
      bare
      action={
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
          <Pencil className="size-4" /> Editar
        </Button>
      }
    >
      <DefinitionList campos={campos} vazioTexto="Nenhum dado de contato." />
      {parceiro.notas && (
        <p className="mt-3 rounded-lg bg-sunken px-3 py-2 text-sm text-fg-secondary">
          {parceiro.notas}
        </p>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar cadastro</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Nome</Label>
              <Input value={f.nome} onChange={(e) => set("nome", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Empresa</Label>
              <Input value={f.empresa} onChange={(e) => set("empresa", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Segmento</Label>
              <Select value={f.segmento} onValueChange={(v) => set("segmento", v ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecione">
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
                      {PARCEIRO_SEGMENTO_LABEL[s as ParceiroSegmento]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>WhatsApp</Label>
              <Input value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>E-mail</Label>
              <Input value={f.email} type="email" onChange={(e) => set("email", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>CPF ou CNPJ</Label>
              <Input
                value={f.cpfCnpj}
                onChange={(e) => set("cpfCnpj", e.target.value)}
                placeholder="Necessário para o contrato"
              />
            </div>
            {ehCnpj(f.cpfCnpj) && (
              <div className="space-y-1.5">
                <Label>Atividade de intermediação no CNPJ</Label>
                <Select
                  value={f.atividadeIntermediacao}
                  onValueChange={(v) => set("atividadeIntermediacao", v ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Não informado">{rotuloAtividade}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {ATIVIDADE_INTERMEDIACAO.map((a) => (
                      <SelectItem key={a} value={a}>
                        {ATIVIDADE_INTERMEDIACAO_LABEL[a]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Representante legal (PJ)</Label>
              <Input
                value={f.representanteNome}
                onChange={(e) => set("representanteNome", e.target.value)}
                placeholder="Quem assina pela empresa"
              />
            </div>
            <div className="space-y-1.5">
              <Label>CPF do representante</Label>
              <Input
                value={f.representanteCpf}
                onChange={(e) => set("representanteCpf", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Cidade</Label>
              <Input value={f.cidade} onChange={(e) => set("cidade", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>UF</Label>
              <Input
                value={f.estado}
                onChange={(e) => set("estado", e.target.value.toUpperCase().slice(0, 2))}
                maxLength={2}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Notas</Label>
              <Textarea value={f.notas} rows={3} onChange={(e) => set("notas", e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => void salvar()} disabled={busy}>
              {busy ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
