import { Stat, StatGroup } from "@/components/shared/stat";
import { Dica } from "@/components/ui/tooltip";
import type { DisciplinaFollowup } from "@/lib/cadencia/metricas";

/**
 * Disciplina de follow-up (últimos 30 dias): o placar do roteiro de
 * atendimento, em sete números. A explicação de "Encerrados sozinhos" mora numa
 * dica no próprio rótulo.
 */
export function DisciplinaFollowupCard({ data }: { data: DisciplinaFollowup }) {
  return (
    <section>
      <h2 className="mb-2 flex items-baseline gap-2 text-sm font-semibold tracking-tight text-fg-primary">
        Disciplina de follow-up
        <span className="text-xs font-normal text-fg-tertiary">últimos 30 dias</span>
      </h2>
      <StatGroup size="sm">
        <Stat label="Reuniões marcadas" value={data.reunioesMarcadas} />
        <Stat label="Realizadas" value={data.reunioesRealizadas} />
        <Stat
          label="Não compareceu"
          value={data.reunioesNoShow}
          tone={data.reunioesNoShow > 0 ? "warning" : undefined}
        />
        <Stat label="Mensagens" value={data.mensagensCadencia} />
        <Stat label="Ligações" value={data.ligacoesCadencia} />
        <Stat label="Decisões" value={data.decisoesTomadas} />
        <Stat
          label={
            <Dica texto="Lead que ficou 7 dias sem a sua decisão no fim da cadência e foi encerrado pelo sistema. O ideal é zero: decida antes.">
              <span className="cursor-help whitespace-nowrap underline decoration-dotted underline-offset-2">
                Encerrados sozinhos
              </span>
            </Dica>
          }
          value={data.autoPerdidos}
          tone={data.autoPerdidos > 0 ? "danger" : undefined}
        />
      </StatGroup>
    </section>
  );
}
