"use client";

import { Check, ChevronDown, Loader2, MessageCircle, Phone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { StatusIcon } from "@/components/leads/status-badge";
import { useStatusFlow } from "@/components/leads/status-flow";
import { WhatsappFolha, type TemplateMenu } from "@/components/leads/whatsapp-menu";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { STATUS_LEAD_LABEL } from "@/lib/constants";
import { digitsOnly } from "@/lib/formatters/phone";
import { statusRotulo, statusVisual } from "@/lib/status/visual";
import type { TemplateLeadVars } from "@/lib/templates";
import { cn } from "@/lib/utils";

/**
 * "Registrar contato" em um toque (o antigo "Último contato"): grava um contato
 * sem texto — contato sem descrição é fluxo válido (consultor que fala pelo
 * WhatsApp próprio e só quer marcar a data).
 */
export function useRegistrarContato(leadId: string) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [pending, setPending] = useState(false);

  async function registrar() {
    setPending(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/interacoes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tipo: "contato", conteudo: null }),
      });
      if (!res.ok) {
        toast.error("Não foi possível registrar o contato. Tente de novo.");
        return false;
      }
      toast.success("Contato registrado.");
      startTransition(() => router.refresh());
      return true;
    } catch {
      toast.error("Não foi possível registrar o contato. Confira a conexão e tente de novo.");
      return false;
    } finally {
      setPending(false);
    }
  }

  return { registrar, pending };
}

type Props = {
  lead: {
    id: string;
    nome: string;
    produto: string;
    status: string;
    whatsapp: string | null;
  };
  canEdit: boolean;
  isAdmin: boolean;
  /** Fechado: só o admin muda. */
  statusTravado: boolean;
  whatsappMenu: {
    vars: TemplateLeadVars;
    templates: TemplateMenu[];
    statusRotulo: string;
  };
};

const BOTAO =
  "flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-fg-primary outline-none transition-colors active:bg-hover disabled:opacity-50 focus-visible:bg-hover [&_svg]:size-4";

/**
 * Barra de ações da ficha no celular (plano de design, 2.4.4): WhatsApp ·
 * Ligar · Contato · Status, fixa embaixo, no lugar da navegação inferior.
 */
export function LeadActionBar({ lead, canEdit, isAdmin, statusTravado, whatsappMenu }: Props) {
  const { registrar, pending } = useRegistrarContato(lead.id);
  const digitos = digitsOnly(lead.whatsapp);
  const [statusAberto, setStatusAberto] = useState(false);

  return (
    <>
      <div
        role="toolbar"
        aria-label="Ações do lead"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-raised pb-[env(safe-area-inset-bottom)] shadow-elev-md md:hidden"
      >
        <WhatsappFolha
          leadId={lead.id}
          whatsapp={lead.whatsapp}
          lead={whatsappMenu.vars}
          templates={whatsappMenu.templates}
          statusRotulo={whatsappMenu.statusRotulo}
          podeRegistrar={canEdit}
          isAdmin={isAdmin}
          gatilho={(abrir) => (
            <button type="button" onClick={abrir} className={BOTAO} disabled={!digitos}>
              <MessageCircle aria-hidden />
              WhatsApp
            </button>
          )}
        />
        {digitos ? (
          <a href={`tel:+${digitos}`} className={BOTAO}>
            <Phone aria-hidden />
            Ligar
          </a>
        ) : (
          <button type="button" className={BOTAO} disabled>
            <Phone aria-hidden />
            Ligar
          </button>
        )}
        {canEdit && (
          <>
            <button type="button" className={BOTAO} onClick={() => void registrar()} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
              Contato
            </button>
            <button
              type="button"
              className={BOTAO}
              onClick={() => setStatusAberto(true)}
              disabled={statusTravado}
              title={statusTravado ? "Só o admin reabre" : undefined}
            >
              <ChevronDown aria-hidden />
              Status
            </button>
          </>
        )}
      </div>
      {canEdit && (
        <FolhaStatus
          lead={lead}
          podeFechar={isAdmin}
          aberto={statusAberto}
          aoMudarAberto={setStatusAberto}
        />
      )}
    </>
  );
}

/** Folha de baixo com os status, no mesmo fluxo do menu do cabeçalho. */
function FolhaStatus({
  lead,
  podeFechar,
  aberto,
  aoMudarAberto,
}: {
  lead: Props["lead"];
  podeFechar: boolean;
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
}) {
  const statuses = useStatusConfig();
  // O fluxo (e os diálogos de fechamento, motivo e bancos) fica montado mesmo com
  // a folha fechada: escolher "Fechado" fecha a folha e abre o diálogo.
  const { mudar, pending, dialogs } = useStatusFlow({
    leadId: lead.id,
    leadNome: lead.nome,
    produto: lead.produto,
  });

  const { andamento, encerrar } = useMemo(() => {
    const ativos = statuses.filter((s) => s.ativo !== false).sort((a, b) => a.ordem - b.ordem);
    return {
      andamento: ativos.filter((s) => !s.eTerminal),
      encerrar: ativos.filter((s) => s.eTerminal && (s.key !== "fechado" || podeFechar)),
    };
  }, [statuses, podeFechar]);

  function renderItem(chave: string) {
    const visual = statusVisual(chave, statuses);
    const atual = chave === lead.status;
    return (
      <li key={chave}>
        <button
          type="button"
          disabled={atual || pending}
          onClick={() => {
            aoMudarAberto(false);
            void mudar(chave);
          }}
          className={cn(
            "flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm hover:bg-hover disabled:opacity-60",
            atual && "font-medium",
          )}
        >
          <StatusIcon fase={visual.fase} fracao={visual.fracao} />
          {statusRotulo(chave, statuses, STATUS_LEAD_LABEL)}
          {atual && <Check className="ml-auto size-4 text-fg-tertiary" aria-hidden />}
        </button>
      </li>
    );
  }

  return (
    <>
      <Sheet open={aberto} onOpenChange={aoMudarAberto}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)]">
          <SheetHeader className="pb-0">
            <SheetTitle>Mudar status</SheetTitle>
          </SheetHeader>
          <div className="px-2 pb-3">
            <p className="px-3 pt-1 pb-1 text-xs font-medium text-fg-secondary">Em andamento</p>
            <ul>
              {andamento.map((s) => renderItem(s.key))}
            </ul>
            {encerrar.length > 0 && (
              <>
                <p className="mt-2 border-t border-line-subtle px-3 pt-3 pb-1 text-xs font-medium text-fg-secondary">
                  Encerrar
                </p>
                <ul>
                  {encerrar.map((s) => renderItem(s.key))}
                </ul>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
      {dialogs}
    </>
  );
}
