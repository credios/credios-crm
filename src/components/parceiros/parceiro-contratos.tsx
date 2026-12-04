"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Confirmar } from "@/components/shared/confirmar";
import { Section } from "@/components/shared/section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { mensagemDeErro } from "@/lib/mensagens-erro";

// Contratos de parceria do parceiro na ficha do CRM. Quem gere o parceiro vê
// e baixa; contra-assinar e cancelar são só do admin.

const STATUS: Record<string, string> = {
  enviado: "Aguardando o parceiro",
  visualizado: "Parceiro abriu, não assinou",
  assinado_parceiro: "Assinado pelo parceiro",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

export type ContratoRow = {
  id: string;
  versaoModelo: number;
  status: string;
  codigoVerificacao: string;
  assinadoEm: string | null;
  crediosAssinadoEm: string | null;
  /** Produtos cobertos (texto pronto: "CGI e condomínio"). */
  cobre?: string;
  emitidoPor?: string | null;
};

export function ParceiroContratos({
  parceiroId,
  contratos,
  admin = true,
  acao,
}: {
  parceiroId: string;
  contratos: ContratoRow[];
  /** Contra-assinar e cancelar. */
  admin?: boolean;
  /** Botão "Emitir contrato" no topo da seção. */
  acao?: React.ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function chamar(c: ContratoRow, acao: "contra-assinar" | "cancelar") {
    setBusy(true);
    try {
      const res = await fetch(`/api/parceiros/${parceiroId}/contratos/${c.id}/${acao}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ aceito: true }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(mensagemDeErro(json, acao === "cancelar" ? "cancelar o contrato" : "contra-assinar o contrato"));
        throw new Error("falhou");
      }
      toast.success(
        acao === "cancelar"
          ? "Contrato cancelado."
          : "Contrato concluído. A via final foi enviada por e-mail às duas partes.",
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Contrato de parceria" action={acao}>
      <div>
        {contratos.length === 0 ? (
          <p className="text-sm text-fg-secondary">
            Nenhum contrato ainda. Use “Emitir contrato”: o parceiro recebe o convite do portal
            com o contrato para assinar.
          </p>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {contratos.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    Modelo v{c.versaoModelo}{" "}
                    <Badge variant={c.status === "concluido" ? "success" : "outline"} className="ml-1">
                      {STATUS[c.status] ?? c.status}
                    </Badge>
                  </p>
                  <p className="text-xs text-fg-secondary">
                    {c.cobre ? `${c.cobre} · ` : ""}
                    {c.codigoVerificacao}
                    {c.emitidoPor ? ` · emitido por ${c.emitidoPor}` : ""}
                    {c.assinadoEm ? ` · parceiro em ${c.assinadoEm}` : ""}
                    {c.crediosAssinadoEm ? ` · Credios em ${c.crediosAssinadoEm}` : ""}
                  </p>
                </div>
                {c.status !== "cancelado" && (
                  <a
                    href={`/api/parceiros/${parceiroId}/contratos/${c.id}/pdf`}
                    className="text-text-link hover:underline"
                  >
                    Baixar PDF
                  </a>
                )}
                {admin && c.status === "assinado_parceiro" && (
                  <Confirmar
                    titulo="Assinar pela Credios?"
                    descricao="Confirme que você leu este contrato (baixe o PDF se ainda não leu). Ao assinar, o sistema gera a via final com as duas assinaturas e a envia por e-mail ao parceiro e a você."
                    rotulo="Assinar pela Credios"
                    onConfirmar={() => chamar(c, "contra-assinar")}
                  >
                    {(abrir) => (
                      <Button size="sm" disabled={busy} onClick={abrir}>
                        Contra-assinar
                      </Button>
                    )}
                  </Confirmar>
                )}
                {admin && ["enviado", "visualizado", "assinado_parceiro"].includes(c.status) && (
                  <Confirmar
                    titulo="Cancelar este contrato?"
                    descricao="Use quando houver dado errado. Se este contrato já foi assinado pelo parceiro, volta a valer o anterior (se houver); sem nenhum, ele precisará assinar de novo antes de indicar."
                    rotulo="Cancelar contrato"
                    destrutivo
                    onConfirmar={() => chamar(c, "cancelar")}
                  >
                    {(abrir) => (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={abrir}>
                        Cancelar
                      </Button>
                    )}
                  </Confirmar>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}
