"use client";

import { PainelDeMensagens } from "./painel-mensagens";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PainelMensagens } from "@/lib/mensagens/tipos";

/** O painel de mensagens numa janela: Próximo passo e linhas da Minha mesa. */
export function MensagensDialogo({
  leadId,
  leadNome,
  whatsapp,
  aberto,
  aoMudar,
  inicial = null,
  ajustar = null,
  mensagemDaTarefa = null,
  despedida = null,
  aoRegistrar,
}: {
  leadId: string;
  leadNome: string;
  whatsapp: string | null;
  aberto: boolean;
  aoMudar: (aberto: boolean) => void;
  inicial?: PainelMensagens | null;
  /** Já abre no ajuste desta mensagem. */
  ajustar?: string | null;
  /** Esta mensagem conclui a tarefa que abriu a janela. */
  mensagemDaTarefa?: string | null;
  /** Esta mensagem encerra o lead (tarefa "decidir"). */
  despedida?: string | null;
  aoRegistrar: () => void;
}) {
  return (
    <Dialog open={aberto} onOpenChange={aoMudar}>
      <DialogContent className="gap-0 p-0">
        <DialogHeader className="border-b border-line-subtle px-4 py-3 pr-12">
          <DialogTitle className="truncate">Mensagens para {leadNome}</DialogTitle>
        </DialogHeader>
        <PainelDeMensagens
          leadId={leadId}
          whatsapp={whatsapp}
          inicial={inicial}
          ajustar={ajustar}
          mensagemDaTarefa={mensagemDaTarefa}
          despedida={despedida}
          aoRegistrar={() => {
            aoMudar(false);
            aoRegistrar();
          }}
          aoFechar={() => aoMudar(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
