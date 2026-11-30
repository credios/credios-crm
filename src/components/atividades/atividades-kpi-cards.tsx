"use client";

import { Stat, StatGroup } from "@/components/shared/stat";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { totaisDaEquipe } from "@/lib/atividades/totais";
import { type AtividadesKpi, type AtividadeTipo } from "@/lib/atividades/types";

type Props = {
  kpis: AtividadesKpi[];
};

// Ordem de exibição dos tipos (mais comuns primeiro) e nome curto para caber
// em nove colunas.
const TIPOS: Array<{ tipo: AtividadeTipo; rotulo: string }> = [
  { tipo: "whatsapp", rotulo: "WhatsApp" },
  { tipo: "ligacao", rotulo: "Ligações" },
  { tipo: "email", rotulo: "E-mails" },
  { tipo: "reuniao", rotulo: "Reuniões" },
  { tipo: "contato", rotulo: "Contatos" },
  { tipo: "anotacao", rotulo: "Anotações" },
  { tipo: "simulacao", rotulo: "Simulações" },
  { tipo: "documento_recebido", rotulo: "Documentos" },
];

/**
 * Totais do período por tipo de atividade. Sem atividade, os números mostram
 * zero (a tela não pede uma segunda mensagem de "nada aqui": a lista abaixo
 * já diz). Com mais de um consultor, uma tabela abre o total de cada um.
 */
export function AtividadesKpiCards({ kpis }: Props) {
  const { total, porTipo } = totaisDaEquipe(kpis);
  // Na tabela por consultor, só as colunas de tipo que alguém usou.
  const tiposUsados = TIPOS.filter((t) => (porTipo[t.tipo] ?? 0) > 0);

  return (
    <div className="space-y-4">
      <StatGroup size="sm">
        <Stat label="Total" value={total} />
        {TIPOS.map((t) => (
          <Stat key={t.tipo} label={t.rotulo} value={porTipo[t.tipo] ?? 0} />
        ))}
      </StatGroup>

      {kpis.length > 1 && (
        <Table>
          <THead>
            <Tr className="hover:bg-transparent">
              <Th className="w-full">Consultor</Th>
              <Th numeric>Total</Th>
              {tiposUsados.map((t) => (
                <Th key={t.tipo} numeric>
                  {t.rotulo}
                </Th>
              ))}
            </Tr>
          </THead>
          <TBody>
            {kpis.map((k) => (
              <Tr key={k.consultorId}>
                <Td className="font-medium text-fg-primary" title={k.consultorNome}>
                  {k.consultorNome}
                </Td>
                <Td numeric className="max-w-none font-medium">
                  {k.total}
                </Td>
                {tiposUsados.map((t) => (
                  <Td key={t.tipo} numeric className="max-w-none text-fg-secondary">
                    {k.porTipo[t.tipo] ?? 0}
                  </Td>
                ))}
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
