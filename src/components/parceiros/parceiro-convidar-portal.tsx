"use client";

import { ExternalLink, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Section } from "@/components/shared/section";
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
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";

// Handoff CRM → Portal de Parceiros (admin only). Um clique: cria o Partner
// no portal (status INVITED), dispara o convite por e-mail e vincula os dois
// registros (portal_partner_id aqui, crmPartnerRef lá). Pré-requisitos:
// e-mail e CPF/CNPJ (o contrato do portal exige documento).

type Props = {
  parceiro: {
    id: string;
    status: string;
    email: string | null;
    cpfCnpj: string | null;
    portalPartnerId: string | null;
    convidadoPortalEm: string | null;
  };
};

export function ParceiroConvidarPortal({ parceiro }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const jaConvidado = Boolean(parceiro.portalPartnerId);
  const faltam: string[] = [];
  if (!parceiro.email) faltam.push("e-mail");
  if (!parceiro.cpfCnpj) faltam.push("CPF/CNPJ");

  async function convidar() {
    setBusy(true);
    try {
      const res = await fetch(`/api/parceiros/${parceiro.id}/convidar-portal`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(mensagemDeErro(json, "criar o convite no portal"));
        setBusy(false);
        return;
      }
      toast.success("Convite enviado. O parceiro recebe o e-mail do portal.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error(naoFoiPossivel("falar com o portal", "Verifique a conexão e tente de novo."));
    }
    setBusy(false);
  }

  return (
    <Section title="Portal de parceiros (antigo)">
      <div className="space-y-3">
        {jaConvidado ? (
          <>
            <p className="text-sm text-fg-secondary">
              {parceiro.status === "ativo"
                ? "Parceria ativa: contrato assinado no portal."
                : "Convite enviado. Quando o parceiro assinar o contrato, o status vira Ativo automaticamente."}
            </p>
            <a
              href="https://parceiros.credios.com.br/admin/parceiros"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-text-link hover:underline"
            >
              Abrir no portal <ExternalLink className="size-4" />
            </a>
          </>
        ) : (
          <>
            <p className="text-sm text-fg-secondary">
              Fechou a parceria? Crie o cadastro no portal e envie o convite com o contrato para
              assinatura eletrônica, em um clique.
            </p>
            {faltam.length > 0 && (
              <Alert variant="warning">
                <AlertDescription>
                  Antes, preencha em &quot;Editar&quot;: {faltam.join(" e ")}.
                </AlertDescription>
              </Alert>
            )}
            <Button size="sm" disabled={faltam.length > 0} onClick={() => setOpen(true)}>
              <Send className="size-4" /> Criar no portal e convidar
            </Button>
          </>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Convidar para o portal</DialogTitle>
            <DialogDescription>
              O parceiro será criado no portal e receberá, por e-mail, o convite para
              definir a senha e assinar o contrato de parceria eletronicamente. Confirma?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => void convidar()} disabled={busy}>
              {busy ? "Enviando…" : "Confirmar convite"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
