import { Section } from "@/components/shared/section";
import { cn } from "@/lib/utils";

export type WhatsappMensagem = {
  id: string;
  tipo: string; // whatsapp_recebido (cliente) | whatsapp_enviado (Heloísa)
  conteudo: string | null;
  criadoEm: string; // ISO
  entrega?: string | null; // delivered | read | played | failed (status do Meta)
  /** Quem da equipe respondeu pela caixa de entrada do WhatsApp (null = Heloísa). */
  autorNome?: string | null;
};

function horario(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function entregaLabel(e: string): string {
  if (e === "played") return "ouvido";
  if (e === "read") return "lido";
  if (e === "delivered") return "entregue";
  if (e === "failed") return "não entregue";
  return "";
}

/**
 * Conversa de WhatsApp (Heloísa/equipe ↔ cliente) como chat — somente leitura (plano de
 * design, 5.12 e 6.3). Mostra as DUAS pontas (recebidas e as enviadas pela IA), na
 * ordem real, e só as mensagens do canal: o que o consultor registra à mão fica
 * na Atividade. Balão recebido em cinza, enviado em azul-claro, até 72% da largura.
 */
export function LeadWhatsappConversa({ mensagens }: { mensagens: WhatsappMensagem[] }) {
  if (mensagens.length === 0) return null;

  return (
    <Section
      title="Conversa no WhatsApp"
      className="mt-4 pt-4"
      action={
        <span className="text-xs font-normal tabular-nums text-fg-tertiary">
          {mensagens.length} {mensagens.length === 1 ? "mensagem" : "mensagens"}
        </span>
      }
    >
      <div className="flex max-h-[32rem] flex-col gap-2 overflow-y-auto pr-1">
        {mensagens.map((m) => {
          const daHeloisa = m.tipo === "whatsapp_enviado";
          return (
            <div key={m.id} className={cn("flex", daHeloisa ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[72%] rounded-2xl px-3 py-2 text-sm leading-5 text-fg-primary",
                  daHeloisa ? "rounded-br-sm bg-primary-soft" : "rounded-bl-sm bg-muted",
                )}
              >
                <p className="whitespace-pre-wrap break-words">{m.conteudo}</p>
                <p className={cn("mt-1 text-2xs text-fg-tertiary", daHeloisa && "text-right")}>
                  {daHeloisa ? (m.autorNome ?? "Heloísa") : "Cliente"} · {horario(m.criadoEm)}
                  {daHeloisa && m.entrega ? (
                    <>
                      {" · "}
                      <span className={cn(m.entrega === "failed" && "font-medium text-danger-fg")}>
                        {entregaLabel(m.entrega)}
                      </span>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}
