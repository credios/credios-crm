import { Stat, StatGroup } from "@/components/shared/stat";

type Props = {
  agora: { total: number; atrasados: number };
  hoje: number;
  decidir: number;
  contatosHoje: number;
};

/**
 * Os números da mesa (plano de design, C10): Agora · Hoje · Decidir · Contatos
 * hoje. Os três primeiros levam ao grupo da fila; "Agora" ganha um ponto
 * vermelho quando há prazo estourado. O pipeline em reais saiu: é resultado, e
 * está em Meu desempenho.
 */
export function MiniPlacar({ agora, hoje, decidir, contatosHoje }: Props) {
  return (
    <StatGroup size="sm" className="mb-4">
      <Stat
        label="Agora"
        value={agora.total}
        tone={agora.atrasados > 0 ? "danger" : undefined}
        href={agora.total > 0 ? "#grupo-agora" : undefined}
      />
      <Stat label="Hoje" value={hoje} href={hoje > 0 ? "#grupo-hoje" : undefined} />
      <Stat label="Decidir" value={decidir} href={decidir > 0 ? "#grupo-decidir" : undefined} />
      <Stat label="Contatos hoje" value={contatosHoje} />
    </StatGroup>
  );
}
