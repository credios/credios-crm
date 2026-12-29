"use client";

import { useState } from "react";
import { Archive, Check, Circle, Copy, Download, FileText, Link2, Loader2, Mail } from "lucide-react";
import { toast } from "sonner";

import { Section } from "@/components/shared/section";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type LeadDoc = {
  id: string;
  tipo: string;
  categoria: string;
  rotulo: string;
  filenameOriginal: string | null;
  tamanhoBytes: number | null;
  origem: string;
  createdAt: string;
};

/** Item da documentação essencial (o que o cliente precisa mandar). */
export type DocEssencial = {
  rotulo: string;
  ok: boolean;
  /** Por que ainda não está ok quando chegou algo que não serve. */
  pendencia: string | null;
  /** Não é arquivo: telefone e e-mail do cônjuge, que ficam em Dados. */
  dado?: boolean;
};

const CAT_LABEL: Record<string, string> = {
  titular: "Do titular",
  renda: "Renda",
  estado_civil: "Estado civil",
  conjuge: "Cônjuge",
  imovel: "Imóvel",
  whatsapp: "Recebidos pelo WhatsApp",
};

type TipoGroup = {
  tipo: string;
  categoria: string;
  rotulo: string;
  count: number;
  origem: string;
};

/**
 * Aba Documentos (plano de design, 3.2): a lista dos essenciais com o que já
 * chegou e o que falta, os arquivos por tipo e o link do portal (copiar ou
 * enviar por e-mail) no cabeçalho da seção.
 */
export function LeadDocumentosCard({
  leadId,
  docs,
  essenciais = [],
  textoLista = null,
  canGerarLink,
  leadTemEmail,
}: {
  leadId: string;
  docs: LeadDoc[];
  essenciais?: DocEssencial[];
  /** A lista do que falta, pronta para colar na conversa. Null = não falta nada. */
  textoLista?: string | null;
  canGerarLink: boolean;
  leadTemEmail: boolean;
}) {
  const [busy, setBusy] = useState<"link" | "email" | null>(null);
  const [copiada, setCopiada] = useState(false);

  async function copiarLista() {
    if (!textoLista) return;
    try {
      await navigator.clipboard.writeText(textoLista);
      setCopiada(true);
      setTimeout(() => setCopiada(false), 1500);
      toast.success("Lista copiada. É só colar na conversa com o cliente.");
    } catch {
      toast.error("Não consegui copiar a lista. Tente de novo.");
    }
  }

  async function gerar(enviarEmail: boolean) {
    setBusy(enviarEmail ? "email" : "link");
    try {
      const res = await fetch(`/api/leads/${leadId}/portal`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enviarEmail }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        url?: string;
        emailSent?: boolean;
        emailError?: string;
        error?: string;
      };
      if (!res.ok || !json.url) {
        toast.error(json.error ?? "Não foi possível gerar o link.");
        return;
      }
      if (enviarEmail) {
        if (json.emailSent) toast.success("E-mail enviado ao cliente com o link do portal.");
        else toast.error(json.emailError ?? "O link foi gerado, mas o e-mail não saiu.");
      } else {
        await navigator.clipboard.writeText(json.url).catch(() => {});
        toast.success("Link do portal copiado.");
      }
    } catch {
      toast.error("Não foi possível gerar o link. Confira a conexão e tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  // Agrupa por TIPO (um tipo pode ter vários arquivos), preservando categorias.
  const tiposMap = new Map<string, TipoGroup>();
  for (const d of docs) {
    const e = tiposMap.get(d.tipo);
    if (e) e.count++;
    else
      tiposMap.set(d.tipo, {
        tipo: d.tipo,
        categoria: d.categoria,
        rotulo: d.rotulo,
        count: 1,
        origem: d.origem,
      });
  }
  const tipos = [...tiposMap.values()];
  const porCategoria = tipos.reduce<Record<string, TipoGroup[]>>((acc, t) => {
    (acc[t.categoria] ??= []).push(t);
    return acc;
  }, {});

  return (
    <div className="space-y-2">
      <Section
        bare
        title="Documentos"
        action={
          canGerarLink || textoLista ? (
            <div className="flex flex-wrap justify-end gap-2">
              {textoLista && (
                <Button variant="outline" size="sm" onClick={copiarLista} title={textoLista}>
                  {copiada ? <Check /> : <Copy />}
                  Copiar lista
                </Button>
              )}
              {canGerarLink && (
                <>
                  <Button variant="outline" size="sm" onClick={() => gerar(false)} disabled={busy !== null}>
                    {busy === "link" ? <Loader2 className="animate-spin" /> : <Link2 />}
                    Copiar link do portal
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => gerar(true)}
                    disabled={busy !== null || !leadTemEmail}
                    title={leadTemEmail ? undefined : "Lead sem e-mail cadastrado"}
                  >
                    {busy === "email" ? <Loader2 className="animate-spin" /> : <Mail />}
                    Enviar por e-mail
                  </Button>
                </>
              )}
            </div>
          ) : undefined
        }
      >
        {essenciais.length > 0 && (
          <ul className="divide-y divide-line-subtle rounded-lg border border-line-subtle">
            {essenciais.map((i) => (
              <li key={i.rotulo} className="flex items-start gap-2.5 px-3 py-2 text-sm">
                {i.ok ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-success-fg" aria-hidden />
                ) : (
                  <Circle className="mt-0.5 size-4 shrink-0 text-fg-faint-2" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className="text-fg-primary">{i.rotulo}</span>
                  {i.pendencia && (
                    <span className="block text-xs text-warning-fg">{i.pendencia}</span>
                  )}
                </span>
                <span className={cn("shrink-0 text-xs", i.ok ? "text-success-fg" : "text-fg-tertiary")}>
                  {i.ok ? (i.dado ? "na ficha" : "recebido") : "faltando"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Arquivos" className="mt-4 pt-4" action={
        tipos.length > 0 ? (
          <a
            href={`/api/leads/${leadId}/documentos-zip`}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-text-link hover:bg-hover"
          >
            <Archive className="size-3.5" aria-hidden /> Baixar tudo (.zip)
          </a>
        ) : undefined
      }>
        {tipos.length === 0 ? (
          <p className="text-sm text-fg-secondary">
            Nenhum documento recebido ainda. Gere o link do portal e envie ao cliente: ele manda tudo
            por lá, com segurança.
          </p>
        ) : (
          <div className="space-y-4">
            {Object.entries(porCategoria).map(([categoria, grupos]) => (
              <div key={categoria}>
                <p className="mb-1.5 text-xs font-medium text-fg-secondary">
                  {CAT_LABEL[categoria] ?? categoria}
                </p>
                <ul className="divide-y divide-line-subtle rounded-lg border border-line-subtle">
                  {grupos.map((g) => (
                    <li key={g.tipo} className="flex items-center gap-3 px-3 py-2">
                      <FileText className="size-4 shrink-0 text-fg-tertiary" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-fg-primary">{g.rotulo}</p>
                        <p className="truncate text-xs text-fg-secondary">
                          {g.count} {g.count === 1 ? "arquivo" : "arquivos"}
                          {g.origem === "consultor" && " · anexado pelo consultor"}
                        </p>
                      </div>
                      <a
                        href={`/api/leads/${leadId}/documentos-pdf?tipo=${encodeURIComponent(g.tipo)}`}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-text-link hover:bg-hover"
                      >
                        <Download className="size-3.5" aria-hidden /> Baixar PDF
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
