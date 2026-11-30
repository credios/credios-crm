import { Stat, StatGroup } from "@/components/shared/stat";
import { hrefVerLista, toneSaude } from "@/lib/reports/saude";

type Props = {
  /** Leads ativos sem contato manual há 5 dias ou mais. */
  semContato: number;
  /** Leads novos sem 1º contato em 30 minutos. */
  primeiroContatoAtrasado: number;
  /** Leads que pedem uma ação do consultor. */
  aguardandoAcao: number;
  /**
   * Consultor de quem são os números. Vai no link "Ver lista": sem ele a lista
   * mostraria os leads de todo mundo e o total não bateria com o número aqui.
   */
  consultorId: string;
};

/**
 * Saúde da carteira: três números com um ponto de cor (âmbar ou vermelho) e,
 * quando há o que ver, o link "Ver lista" para os leads exatos que o número
 * conta. O contêiner nunca muda de cor.
 */
export function SaudeCards({
  semContato,
  primeiroContatoAtrasado,
  aguardandoAcao,
  consultorId,
}: Props) {
  const itens = [
    {
      label: "Sem contato há 5 dias",
      n: semContato,
      hint: "leads ativos sem contato registrado",
      href: hrefVerLista(consultorId, { ultimoContato: "esfriando" }),
    },
    {
      label: "1º contato atrasado",
      n: primeiroContatoAtrasado,
      hint: "novos sem contato em 30 minutos",
      href: hrefVerLista(consultorId, { sla: "atrasado" }),
    },
    {
      label: "Aguardando minha ação",
      n: aguardandoAcao,
      hint: "novos, conversas e documentos parados",
      href: hrefVerLista(consultorId, { acao: "pendente" }),
    },
  ];

  return (
    <StatGroup>
      {itens.map((i) => (
        <Stat
          key={i.label}
          label={i.label}
          value={i.n}
          tone={toneSaude(i.n)}
          href={i.n > 0 ? i.href : undefined}
          hint={
            <>
              <span className="min-w-0 truncate">{i.hint}</span>
              {i.n > 0 && (
                <span className="ml-auto shrink-0 font-medium text-text-link">Ver lista →</span>
              )}
            </>
          }
        />
      ))}
    </StatGroup>
  );
}
