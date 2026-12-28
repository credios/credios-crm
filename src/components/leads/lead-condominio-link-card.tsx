"use client";

import { Check, Copy, ExternalLink, MessageCircle, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { CondominioLinkDialog } from "./lead-condominio-link-dialog";
import { avisarFalha } from "@/components/mensagens/enviar";
import { Confirmar } from "@/components/shared/confirmar";
import { DefinitionList } from "@/components/shared/definition-list";
import { Section } from "@/components/shared/section";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LinkCondominio } from "@/lib/condominio/link";
import type { CondicoesCondominio, LimitesValor } from "@/lib/condominio/simulacao";
import { dia, dinheiro, oCondominio, porcento } from "@/lib/condominio/textos";
import { formatRelative } from "@/lib/formatters/date";
import { whatsappUrl } from "@/lib/formatters/phone";
import { formatProperName } from "@/lib/formatters/proper-name";
import { urlWhatsapp } from "@/lib/leads/abrir-whatsapp";

/** O que a pessoa manda ao síndico com o link. Ela revisa e envia pelo WhatsApp dela. */
export function mensagemParaSindico(p: {
  condominio: string;
  sindico: string | null;
  url: string;
  validaAte: string;
}): string {
  const nome = formatProperName(p.sindico).split(/\s+/)[0];
  return [
    `Olá${nome ? `, ${nome}` : ""}! Tudo bem?`,
    `Preparei uma simulação de crédito para ${oCondominio(p.condominio)}. No link, você escolhe o valor, o prazo e quando começa a pagar, e já vê quanto fica a parcela:`,
    p.url,
    `Também dá para baixar em PDF e mandar para o conselho. As condições valem até ${dia(p.validaAte)}. Se ficar alguma dúvida, é só me chamar.`,
  ].join("\n\n");
}

/** Aba Crédito do condomínio: gerar, copiar, mudar e desativar o link de simulação. */
export function LeadCondominioLinkCard({
  leadId,
  condominio,
  sindico,
  whatsapp,
  valorCreditoCentavos,
  link,
  padrao,
  limites,
  podeEditar,
  encerrado,
}: {
  leadId: string;
  condominio: string;
  sindico: string | null;
  whatsapp: string | null;
  valorCreditoCentavos: number | null;
  link: LinkCondominio | null;
  /** Juros da configuração, com que um link novo abre. */
  padrao: CondicoesCondominio;
  limites: LimitesValor;
  podeEditar: boolean;
  encerrado: boolean;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [atualizando, startTransition] = useTransition();

  async function copiar(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      toast.error("Não consegui copiar. Selecione o endereço e copie.");
    }
  }

  async function desativar() {
    const res = await fetch(`/api/leads/${leadId}/link-condominio`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      avisarFalha("Não foi possível desativar o link.", (await res?.json().catch(() => null)) ?? {});
      return;
    }
    toast.success("Link desativado.");
    startTransition(() => router.refresh());
  }

  // Proposta vencida ou lead encerrado: não há o que mandar ao síndico.
  const enviavel = link !== null && !link.vencido && !encerrado;
  const wa = enviavel
    ? urlWhatsapp(
        whatsappUrl(whatsapp),
        mensagemParaSindico({ condominio, sindico, url: link.url, validaAte: link.validaAte }),
      )
    : null;

  return (
    <Section
      bare
      title="Simulação para o síndico"
      action={
        podeEditar && !encerrado ? (
          <Button size="sm" variant="outline" onClick={() => setEditando(true)} disabled={atualizando}>
            {!link ? "Gerar link" : link.vencido ? "Renovar" : "Mudar taxas"}
          </Button>
        ) : undefined
      }
    >
      {!link ? (
        <p className="text-sm text-fg-secondary">
          {encerrado
            ? "Nenhum link ativo. Para gerar um, reabra o lead."
            : "O síndico abre o link, escolhe valor e prazo, vê as parcelas e baixa o PDF para o conselho."}
        </p>
      ) : (
        <div className="space-y-4">
          {link.vencido && (
            <Alert variant="warning">
              <TriangleAlert aria-hidden />
              <AlertTitle>A proposta venceu em {dia(link.validaAte)}</AlertTitle>
              <AlertDescription>
                Quem abre o link não vê mais as parcelas.
                {podeEditar && !encerrado && " Renove para valer por mais 60 dias, no mesmo endereço."}
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Input
              readOnly
              aria-label="Endereço da simulação"
              value={link.url}
              onFocus={(e) => e.currentTarget.select()}
              className="text-ellipsis"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" className="min-w-24" onClick={() => void copiar(link.url)}>
                {copiado ? <Check /> : <Copy />}
                {copiado ? "Copiado" : "Copiar"}
              </Button>
              {wa && (
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={
                    <a href={wa} target="_blank" rel="noopener noreferrer">
                      <MessageCircle />
                      WhatsApp do síndico
                    </a>
                  }
                />
              )}
              <Button
                variant="outline"
                nativeButton={false}
                render={
                  <a href={link.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink />
                    Abrir
                  </a>
                }
              />
              {podeEditar && (
                <Confirmar
                  titulo="Desativar o link?"
                  descricao="Quem abrir o endereço vai ver que o link não está mais ativo. Ele não volta: se você gerar outro, o endereço será novo."
                  rotulo="Desativar"
                  destrutivo
                  onConfirmar={desativar}
                >
                  {(abrir) => (
                    <Button variant="ghost" onClick={abrir} disabled={atualizando} className="ml-auto">
                      Desativar
                    </Button>
                  )}
                </Confirmar>
              )}
            </div>
            {enviavel && !wa && (
              <p className="text-xs text-fg-tertiary">
                Com o WhatsApp do síndico no cadastro, a mensagem já abre pronta daqui.
              </p>
            )}
          </div>

          <DefinitionList
            campos={[
              {
                label: "Validade",
                valor: `${link.vencido ? "Venceu em" : "Válida até"} ${dia(link.validaAte)}`,
              },
              {
                label: "Taxa ao mês",
                valor: (
                  <ul className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-x-4 tabular-nums">
                    {link.condicoes.prazos.map((p) => (
                      <li key={p.meses} className="whitespace-nowrap">
                        <span className="text-fg-secondary">{p.meses} meses</span> {porcento(p.taxaAm)}
                      </li>
                    ))}
                  </ul>
                ),
              },
              {
                label: "Valor inicial",
                valor: link.valorInicialCentavos
                  ? dinheiro(link.valorInicialCentavos / 100)
                  : valorCreditoCentavos
                    ? `${dinheiro(valorCreditoCentavos / 100)}, o valor buscado do lead`
                    : "Não definido: a página abre com um exemplo",
              },
              {
                label: "Aberturas",
                valor: link.ultimoAcessoEm
                  ? `${link.acessos}, a última ${formatRelative(link.ultimoAcessoEm)}`
                  : "Ainda não foi aberto",
              },
            ]}
          />
        </div>
      )}

      {editando && (
        <CondominioLinkDialog
          onOpenChange={setEditando}
          leadId={leadId}
          atuais={link?.condicoes ?? null}
          padrao={padrao}
          valorInicialCentavos={link ? link.valorInicialCentavos : valorCreditoCentavos}
          valorDoLeadCentavos={valorCreditoCentavos}
          limites={limites}
        />
      )}
    </Section>
  );
}
