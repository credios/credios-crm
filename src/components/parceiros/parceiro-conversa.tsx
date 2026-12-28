import Link from "next/link";

import { DefinitionList } from "@/components/shared/definition-list";
import { Section } from "@/components/shared/section";

const SITUACAO_ROTULO = {
  ativa: "Em andamento",
  humano: "Com a equipe",
  concluida: "Concluída",
  parou: "Pediu para parar",
} as const;

export type ConversaDaFicha = {
  situacao: keyof typeof SITUACAO_ROTULO;
  /** Data e hora já formatadas (fuso de Brasília). */
  ultimaRecebida: string | null;
  /** Só o admin recebe: abre a conversa na caixa de entrada. */
  link: string | null;
};

/** Situação da conversa com a Heloísa. O conteúdo fica na caixa de entrada (só admin). */
export function ParceiroConversa({ conversa }: { conversa: ConversaDaFicha }) {
  return (
    <Section
      title="Conversa com a Heloísa"
      action={
        conversa.link ? (
          <Link href={conversa.link} prefetch={false} className="text-sm text-text-link hover:underline">
            Abrir no WhatsApp
          </Link>
        ) : undefined
      }
    >
      <DefinitionList
        mostrarVazios
        campos={[
          { label: "Situação", valor: SITUACAO_ROTULO[conversa.situacao] },
          { label: "Última mensagem", valor: conversa.ultimaRecebida ?? "Nenhuma recebida" },
        ]}
      />
    </Section>
  );
}
