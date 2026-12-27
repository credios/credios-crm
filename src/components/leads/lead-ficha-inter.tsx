import { DefinitionList, type CampoDef } from "@/components/shared/definition-list";
import { Section } from "@/components/shared/section";
import type { CampoFicha, FichaInter } from "@/lib/piloto/ficha-inter";

// Ficha para cadastrar o caso no portal do Inter: mesma ordem de campos, um
// botão de copiar por linha e o que falta em destaque. Quem confere e envia é
// uma pessoa (piloto de atendimento por IA).

const QUEM: Record<NonNullable<CampoFicha["falta"]>, string> = {
  cliente: "Falta: perguntar ao cliente",
  consultor: "Definir com o cliente",
};

/** No meio da frase: "Habite-se" vira "habite-se", "CPF" continua "CPF". */
const noMeio = (rotulo: string) =>
  /^[A-Z]{2}/.test(rotulo) ? rotulo : rotulo.charAt(0).toLowerCase() + rotulo.slice(1);

function campo(c: CampoFicha): CampoDef {
  if (c.valor === null) {
    return {
      label: c.rotulo,
      valor: <span className="text-warning-fg">{QUEM[c.falta ?? "cliente"]}</span>,
    };
  }
  return {
    label: c.rotulo,
    copiar: c.copiar,
    valor: c.nota ? (
      <>
        {c.valor} <span className="text-xs text-fg-secondary">({c.nota})</span>
      </>
    ) : (
      c.valor
    ),
  };
}

export function LeadFichaInter({ ficha }: { ficha: FichaInter }) {
  return (
    <Section title="Ficha para o Inter" className="mt-4 pt-4">
      <p className="text-sm text-fg-secondary">
        Os dados na ordem do portal. Confira nos documentos antes de cadastrar e, depois do envio,
        registre em Bancos e propostas: o cliente acompanha pelo link dele.
      </p>
      {ficha.perguntar.length > 0 && (
        <p className="mt-2 text-sm text-warning-fg">
          Perguntar ao cliente: {ficha.perguntar.map(noMeio).join(", ")}.
        </p>
      )}
      <div className="mt-4 grid gap-x-8 gap-y-5 md:grid-cols-2">
        {ficha.grupos.map((g) => (
          <div key={g.titulo}>
            <h3 className="mb-1 text-xs font-medium text-fg-secondary">{g.titulo}</h3>
            <DefinitionList campos={g.campos.map(campo)} mostrarVazios />
          </div>
        ))}
      </div>
    </Section>
  );
}
