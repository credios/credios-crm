import { MessageCircle } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { whatsappUrl } from "@/lib/formatters/phone";
import { tempoRelativo } from "@/lib/leads/tempo-relativo";
import {
  PARCEIRO_SEGMENTO_LABEL,
  type ParceiroSegmento,
} from "@/lib/parceiros/constants";

import { ParceiroStatusBadge } from "./parceiro-status-badge";

export type ParceiroLinha = {
  id: string;
  nome: string;
  empresa: string | null;
  segmento: string | null;
  cidade: string | null;
  estado: string | null;
  status: string;
  whatsapp: string | null;
  /** Sem responsável (a triagem do admin). */
  semDono: boolean;
  consultorNome: string | null;
  ultimoContato: string | null;
  createdAt: string;
  /** Por que precisa de atenção (consultor): "Sem contato há 14+ dias". */
  atencao: string | null;
};

/**
 * Tabela única da lista de parceiros (plano de design, 3.9). Em triagem a
 * linha traz "Chamar" e "Fazer triagem", sempre visíveis. Componente de
 * apresentação: não lê o banco.
 */
export function ParceirosTabela({
  parceiros,
  admin,
  mensagemVazia,
}: {
  parceiros: ParceiroLinha[];
  /** Admin e gerente fazem triagem. */
  admin: boolean;
  mensagemVazia?: string;
}) {
  if (parceiros.length === 0) {
    return (
      <EmptyState
        title="Nenhum parceiro encontrado"
        description={mensagemVazia ?? "Candidatos do site aparecem aqui automaticamente."}
      />
    );
  }

  return (
    <Table>
      <THead>
        <Tr>
          <Th>Nome</Th>
          <Th>Segmento</Th>
          <Th className="hidden md:table-cell">Cidade/UF</Th>
          <Th>Status</Th>
          <Th className="hidden lg:table-cell">Responsável</Th>
          <Th className="hidden md:table-cell">Últ. contato</Th>
          <Th>Criado</Th>
          <Th className="w-px">
            <span className="sr-only">Ações</span>
          </Th>
        </Tr>
      </THead>
      <TBody>
        {parceiros.map((p) => {
          const triagem = p.semDono && p.status === "novo";
          const wa = whatsappUrl(p.whatsapp);
          return (
            <Tr key={p.id}>
              <Td className="min-w-44">
                <Link
                  href={`/parceiros/${p.id}`}
                  prefetch={false}
                  className="font-medium text-fg-primary hover:underline"
                >
                  {p.nome}
                </Link>
                {p.empresa && <span className="ml-2 text-xs text-fg-tertiary">{p.empresa}</span>}
              </Td>
              <Td className="min-w-32 text-fg-secondary">
                {p.segmento
                  ? (PARCEIRO_SEGMENTO_LABEL[p.segmento as ParceiroSegmento] ?? p.segmento)
                  : "—"}
              </Td>
              <Td className="hidden text-fg-secondary md:table-cell">
                {[p.cidade, p.estado].filter(Boolean).join("/") || "—"}
              </Td>
              <Td className="min-w-36">
                <ParceiroStatusBadge status={p.status} />
              </Td>
              <Td className="hidden text-fg-secondary lg:table-cell">
                {p.semDono ? "Sem dono" : (p.consultorNome ?? "—")}
              </Td>
              <Td
                className="hidden min-w-28 md:table-cell"
                title={
                  p.atencao
                    ? `${p.atencao}${p.ultimoContato ? ` (último contato ${tempoRelativo(p.ultimoContato)})` : ""}`
                    : undefined
                }
              >
                {p.atencao ? (
                  <span className="text-warning-fg">{p.atencao}</span>
                ) : p.ultimoContato ? (
                  <span className="text-fg-secondary">{tempoRelativo(p.ultimoContato)}</span>
                ) : (
                  <span className="text-fg-faint-2">—</span>
                )}
              </Td>
              <Td className="min-w-24 text-fg-secondary">{tempoRelativo(p.createdAt)}</Td>
              <Td className="w-px max-w-none text-right">
                {triagem && admin && (
                  <span className="inline-flex items-center gap-1">
                    {wa && (
                      <Button
                        variant="ghost"
                        size="sm"
                        nativeButton={false}
                        render={
                          <a href={wa} target="_blank" rel="noopener noreferrer">
                            <MessageCircle className="size-4" /> Chamar
                          </a>
                        }
                      />
                    )}
                    <Button
                      variant="tonal"
                      size="sm"
                      nativeButton={false}
                      render={
                        <Link href={`/parceiros/${p.id}`} prefetch={false}>
                          Fazer triagem
                        </Link>
                      }
                    />
                  </span>
                )}
              </Td>
            </Tr>
          );
        })}
      </TBody>
    </Table>
  );
}
