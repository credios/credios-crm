import { AlertCircle, Mail, MessageCircle } from "lucide-react";
import Link from "next/link";

import {
  ParceiroRegistrarContato,
  ParceiroStatusSelect,
} from "@/components/parceiros/parceiro-acoes";
import type { ComissaoEmVigor } from "@/components/parceiros/comissao-tela";
import {
  ParceiroConversa,
  type ConversaDaFicha,
} from "@/components/parceiros/parceiro-conversa";
import {
  ParceiroEmitirContrato,
  type ComissaoNaEmissao,
} from "@/components/parceiros/parceiro-emitir-contrato";
import { ParceiroTransferir } from "@/components/parceiros/parceiro-transferir";
import { ParceiroAcessoPortal } from "@/components/parceiros/parceiro-acesso-portal";
import {
  ParceiroContratos,
  type ContratoRow,
} from "@/components/parceiros/parceiro-contratos";
import { ParceiroEditar } from "@/components/parceiros/parceiro-editar";
import {
  ParceiroComissoes,
  ParceiroGestaoComercial,
  type ComissaoRow,
} from "@/components/parceiros/parceiro-gestao";
import { StatusBadge } from "@/components/leads/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { Stat, StatGroup } from "@/components/shared/stat";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { whatsappUrl } from "@/lib/formatters/phone";
import { tempoRelativo } from "@/lib/leads/tempo-relativo";
import {
  PARCEIRO_INTERACAO_LABEL,
  PARCEIRO_ORIGEM_LABEL,
  PARCEIRO_SEGMENTO_LABEL,
  type ParceiroSegmento,
  type ParceiroStatus,
} from "@/lib/parceiros/constants";
import { COMISSAO_STATUS_LABEL, type ComissaoStatus } from "@/lib/parceiros/constants";
import { diasDesde, SAUDE_ROTULO, SAUDE_TOM, type Saude } from "@/lib/parceiros/saude";
import type { ProdutoContrato } from "@/lib/portal-parceiro/contrato/modelo";
import { PRODUTO_LABEL_CURTO, type Produto } from "@/lib/produtos";

const PORTAL_ROTULO: Record<string, string> = {
  sem_acesso: "Sem acesso",
  convidado: "Convite enviado",
  ativo: "Ativo",
  suspenso: "Suspenso",
};

/** Dados do parceiro que a ficha mostra (subconjunto da linha do banco). */
export type ParceiroFichaDados = {
  id: string;
  nome: string;
  empresa: string | null;
  email: string | null;
  whatsapp: string | null;
  segmento: string | null;
  cidade: string | null;
  estado: string | null;
  status: string;
  origem: string;
  consultorId: string | null;
  cpfCnpj: string | null;
  atividadeIntermediacao: string | null;
  representanteNome: string | null;
  representanteCpf: string | null;
  notas: string | null;
  motivoPerda: string | null;
  produtosHabilitados: string[];
  produtosContratados: string[];
  pixChave: string | null;
  portalAcesso: string;
  portalPartnerId: string | null;
  convidadoPortalEm: string | null;
  ultimoContato: Date | string | null;
};

export type EventoHistorico = {
  id: string;
  tipo: string;
  conteudo: string | null;
  /** Data e hora já formatadas (fuso de Brasília). */
  quando: string;
  autorNome: string | null;
};

export type IndicacaoFicha = {
  leadId: string;
  nome: string;
  produto: string;
  status: string;
  valorCreditoCentavos: number | null;
  valorLiberadoCentavos: number | null;
  consultorNome?: string | null;
  /** Quem está vendo pode abrir o lead (admin/gerente ou quem atende). */
  podeAbrir?: boolean;
};

export type ProducaoFicha = {
  total: number;
  ativos: number;
  fechados: number;
  /** Somas em R$: só o admin recebe. */
  valorPipeline: string | number | null;
  valorLiberado: string | number | null;
};

type Props = {
  p: ParceiroFichaDados;
  historico: EventoHistorico[];
  indicacoes: IndicacaoFicha[];
  producao: ProducaoFicha | null;
  comissoes: ComissaoRow[];
  /** Regra em vigor por produto. Só o admin recebe. */
  comissaoEmVigor: Record<ProdutoContrato, ComissaoEmVigor> | null;
  comissaoNaEmissao: Record<ProdutoContrato, ComissaoNaEmissao>;
  /** Null = este parceiro nunca conversou com a Heloísa. */
  conversa: ConversaDaFicha | null;
  contratos: ContratoRow[];
  consultores: { id: string; nome: string }[];
  consultorAtual: string | null;
  /** Admin e gerente. */
  admin: boolean;
  /** Só admin: PIX, comissões, portal e contrato. */
  superAdmin: boolean;
  portalLegadoAtivo: boolean;
  ultimoLoginPortal: string | null;
  /** Sinais "Precisa de você" deste parceiro, do mais urgente ao menos. */
  alertas: string[];
  saude: Saude | null;
  ultimaIndicacao: string | null;
  temAcessoPortal: boolean;
};

/**
 * Ficha do parceiro (plano de design, 3.9): mesma anatomia da ficha do lead,
 * em escala menor. Cabeçalho com status, faixa de destaques, painel de dados à
 * esquerda (344 px) e abas à direita: Histórico, Indicações, Portal e
 * contrato e Comissões (só admin). Apresentação pura: a página busca os dados.
 */
export function ParceiroFicha({
  p,
  historico,
  indicacoes,
  producao,
  comissoes,
  comissaoEmVigor,
  comissaoNaEmissao,
  conversa,
  contratos,
  consultores,
  consultorAtual,
  admin,
  superAdmin,
  portalLegadoAtivo,
  ultimoLoginPortal,
  alertas,
  saude,
  ultimaIndicacao,
  temAcessoPortal,
}: Props) {
  const wa = whatsappUrl(p.whatsapp);
  // Portal e contrato: quem gere o parceiro convida e emite contrato; suspender,
  // contra-assinar e cancelar continuam do admin.
  const mostrarPortal = true;
  const encerrado = p.status === "encerrado" || p.status === "perdido";
  const emitir = !encerrado ? (
    <ParceiroEmitirContrato
      admin={superAdmin}
      parceiro={{
        id: p.id,
        nome: p.nome,
        email: p.email,
        cpfCnpj: p.cpfCnpj,
        empresa: p.empresa,
        representanteNome: p.representanteNome,
        representanteCpf: p.representanteCpf,
        produtosHabilitados: p.produtosHabilitados,
        produtosContratados: p.produtosContratados,
        comissoes: comissaoNaEmissao,
        temAcessoPortal,
      }}
    />
  ) : null;
  const semIndicar = diasDesde(ultimaIndicacao);

  return (
    <>
      <PageHeader
        breadcrumb={
          <Link
            href="/parceiros"
            className="text-sm font-normal text-fg-secondary hover:text-fg-primary"
          >
            Parceiros <span className="text-fg-faint-2">/</span>
          </Link>
        }
        title={p.nome}
        actions={
          <>
            {wa && (
              <Button
                variant="outline"
                nativeButton={false}
                render={
                  <a href={wa} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="size-4" /> WhatsApp
                  </a>
                }
              />
            )}
            {p.email && (
              <Button
                variant="outline"
                nativeButton={false}
                render={
                  <a href={`mailto:${p.email}`}>
                    <Mail className="size-4" /> E-mail
                  </a>
                }
              />
            )}
            {emitir}
            <ParceiroStatusSelect
              parceiroId={p.id}
              status={p.status as ParceiroStatus}
              podeEncerrar={superAdmin}
            />
          </>
        }
      />

      {/* Próximo passo: o sinal mais urgente deste parceiro. */}
      {alertas.length > 0 && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-warning-border bg-warning-bg px-3 py-2.5 text-sm">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning-fg" aria-hidden />
          <p>
            <span className="font-medium">Próximo passo:</span> {alertas[0]}
            {alertas.length > 1 && (
              <span className="text-fg-secondary"> · também: {alertas.slice(1).join(" · ")}</span>
            )}
          </p>
        </div>
      )}

      {/* Destaques: o que se quer ver sem abrir nada. */}
      <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3 border-b border-line-subtle pb-4">
        <Destaque rotulo="Segmento">
          {p.segmento
            ? (PARCEIRO_SEGMENTO_LABEL[p.segmento as ParceiroSegmento] ?? p.segmento)
            : "Não informado"}
        </Destaque>
        <Destaque rotulo="Produtos">
          {p.produtosHabilitados.length === 0
            ? "Nenhum"
            : p.produtosHabilitados.map((x, i) => (
                <span key={x}>
                  {i > 0 ? ", " : ""}
                  {PRODUTO_LABEL_CURTO[x as Produto] ?? x}
                  {!p.produtosContratados.includes(x) && (
                    <span className="font-normal text-warning-fg"> (sem contrato)</span>
                  )}
                </span>
              ))}
        </Destaque>
        <Destaque rotulo="Indicações">
          {producao?.total ?? 0}
          {semIndicar != null && (
            <span className="font-normal text-fg-secondary"> · última há {semIndicar} d</span>
          )}
        </Destaque>
        {saude && (
          <Destaque rotulo="Situação">
            <Badge variant={SAUDE_TOM[saude]}>{SAUDE_ROTULO[saude]}</Badge>
          </Destaque>
        )}
        <Destaque rotulo="Responsável">
          <span className="inline-flex items-center gap-2">
            {consultorAtual ?? "Sem responsável (triagem)"}
            {admin && (
              <ParceiroTransferir
                parceiroIds={[p.id]}
                responsavelAtualId={p.consultorId}
                responsaveis={consultores}
                rotulo={p.consultorId ? "Transferir" : "Atribuir"}
                variant="ghost"
                size="sm"
              />
            )}
          </span>
        </Destaque>
        <Destaque rotulo="Último contato">
          {p.ultimoContato ? tempoRelativo(p.ultimoContato) : "Nenhum contato"}
        </Destaque>
        <Destaque rotulo="Portal">{PORTAL_ROTULO[p.portalAcesso] ?? p.portalAcesso}</Destaque>
      </dl>

      <div className="grid gap-8 lg:grid-cols-[344px_minmax(0,1fr)]">
        {/* Painel: o cadastro e a gestão comercial, sempre à vista. */}
        <div className="min-w-0">
          <ParceiroEditar
            parceiro={{
              id: p.id,
              nome: p.nome,
              empresa: p.empresa,
              email: p.email,
              whatsapp: p.whatsapp,
              segmento: p.segmento,
              cidade: p.cidade,
              estado: p.estado,
              cpfCnpj: p.cpfCnpj,
              atividadeIntermediacao: p.atividadeIntermediacao,
              representanteNome: p.representanteNome,
              representanteCpf: p.representanteCpf,
              notas: p.notas,
            }}
            origem={
              PARCEIRO_ORIGEM_LABEL[p.origem as keyof typeof PARCEIRO_ORIGEM_LABEL] ?? p.origem
            }
            motivoPerda={p.motivoPerda}
          />

          <ParceiroGestaoComercial
            parceiro={{
              id: p.id,
              produtosHabilitados: p.produtosHabilitados,
              produtosContratados: p.produtosContratados,
              pixChave: superAdmin ? p.pixChave : null,
              comissoes: comissaoEmVigor,
            }}
            canEdit={superAdmin}
          />

          {conversa && <ParceiroConversa conversa={conversa} />}
        </div>

        {/* Trabalho: histórico, indicações, portal e comissões. */}
        <div className="min-w-0">
          <Tabs defaultValue="historico" className="gap-4">
            <TabsList variant="line" className="overflow-x-auto">
              <TabsTrigger value="historico">
                Histórico
                <span className="tabular-nums text-fg-tertiary">{historico.length}</span>
              </TabsTrigger>
              <TabsTrigger value="indicacoes">
                Indicações
                <span className="tabular-nums text-fg-tertiary">{producao?.total ?? 0}</span>
              </TabsTrigger>
              {mostrarPortal && <TabsTrigger value="portal">Portal e contrato</TabsTrigger>}
              <TabsTrigger value="comissoes">Comissões</TabsTrigger>
            </TabsList>

            <TabsContent value="historico" className="space-y-4">
              <ParceiroRegistrarContato parceiroId={p.id} />
              {historico.length === 0 ? (
                <EmptyState size="section" title="Sem eventos ainda." />
              ) : (
                <ul className="space-y-3">
                  {historico.map((ev) => (
                    <li key={ev.id} className="border-l border-line pl-3">
                      <p className="text-xs text-fg-secondary">
                        {ev.quando} ·{" "}
                        {PARCEIRO_INTERACAO_LABEL[ev.tipo] ?? ev.tipo}
                        {ev.autorNome ? ` · ${ev.autorNome}` : ""}
                      </p>
                      {ev.conteudo && <p className="mt-0.5 text-sm text-fg-primary">{ev.conteudo}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="indicacoes" className="space-y-4">
              {!producao && indicacoes.length === 0 ? (
                <EmptyState
                  title="Nenhuma indicação ainda"
                  description="Quando este parceiro indicar um cliente, ele aparece aqui."
                />
              ) : (
                <>
                  {admin && (
                    <Link
                      href={`/leads?parceiroId=${p.id}&parceiroNome=${encodeURIComponent(p.nome)}&incluirEncerrados=1&incluirFechados=1`}
                      className="text-sm text-text-link hover:underline"
                    >
                      Abrir estas indicações na lista de leads
                    </Link>
                  )}
                  {producao && (
                    <StatGroup>
                      <Stat label="Indicações" value={producao.total} />
                      <Stat label="No funil" value={producao.ativos} />
                      <Stat label="Fechadas" value={producao.fechados} />
                      {superAdmin && (
                        <Stat
                          label="Liberado"
                          value={<Money centavos={Number(producao.valorLiberado)} />}
                          hint={
                            <>
                              Em aberto: <Money centavos={Number(producao.valorPipeline)} />
                            </>
                          }
                        />
                      )}
                    </StatGroup>
                  )}
                  {indicacoes.length > 0 && (
                    <Table>
                      <THead>
                        <Tr>
                          <Th>Cliente</Th>
                          <Th>Produto</Th>
                          <Th numeric>Valor buscado</Th>
                          <Th>Quem atende</Th>
                          <Th>Etapa</Th>
                        </Tr>
                      </THead>
                      <TBody>
                        {indicacoes.map((i) => (
                          <Tr key={i.leadId}>
                            <Td className="min-w-40">
                              {i.podeAbrir === false ? (
                                <span className="font-medium text-fg-primary">{i.nome}</span>
                              ) : (
                                <Link
                                  href={`/leads/${i.leadId}`}
                                  className="font-medium text-fg-primary hover:underline"
                                >
                                  {i.nome}
                                </Link>
                              )}
                            </Td>
                            <Td className="text-fg-secondary">
                              {PRODUTO_LABEL_CURTO[i.produto as Produto] ?? i.produto}
                            </Td>
                            <Td numeric>
                              <Money centavos={i.valorCreditoCentavos} />
                            </Td>
                            <Td className="text-fg-secondary">{i.consultorNome ?? "Sem dono"}</Td>
                            <Td className="min-w-40">
                              <StatusBadge status={i.status} />
                            </Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  )}
                </>
              )}
            </TabsContent>

            {mostrarPortal && (
              <TabsContent value="portal" className="space-y-2">
                <ParceiroAcessoPortal
                  parceiroId={p.id}
                  acesso={p.portalAcesso}
                  temEmail={Boolean(p.email)}
                  legadoAtivo={portalLegadoAtivo}
                  ultimoLogin={ultimoLoginPortal}
                  podeSuspender={superAdmin}
                />
                <ParceiroContratos
                  parceiroId={p.id}
                  contratos={contratos}
                  admin={superAdmin}
                />
              </TabsContent>
            )}

            {!superAdmin && (
              <TabsContent value="comissoes">
                {comissoes.length === 0 ? (
                  <EmptyState
                    size="section"
                    title="Nenhuma comissão ainda"
                    description="Quando uma indicação fechar, a comissão aparece aqui com a situação do pagamento."
                  />
                ) : (
                  <Table>
                    <THead>
                      <Tr>
                        <Th>Operação</Th>
                        <Th>Situação</Th>
                        <Th>Vencimento</Th>
                      </Tr>
                    </THead>
                    <TBody>
                      {comissoes.map((c) => (
                        <Tr key={c.id}>
                          <Td className="min-w-40">{c.leadNome ?? c.descricao ?? "—"}</Td>
                          <Td>
                            {COMISSAO_STATUS_LABEL[c.status as ComissaoStatus] ?? c.status}
                            {c.status === "paga" && c.pagoEm
                              ? ` em ${c.pagoEm.split("-").reverse().join("/")}`
                              : ""}
                          </Td>
                          <Td className="text-fg-secondary">
                            {c.vencimento ? c.vencimento.split("-").reverse().join("/") : "—"}
                          </Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                )}
                <p className="mt-2 text-xs text-fg-tertiary">
                  Valores de comissão ficam com o administrador.
                </p>
              </TabsContent>
            )}
            {superAdmin && (
              <TabsContent value="comissoes">
                <ParceiroComissoes
                  parceiroId={p.id}
                  pixChave={p.pixChave}
                  indicacoes={indicacoes.map((i) => ({
                    leadId: i.leadId,
                    nome: i.nome,
                    produto: i.produto,
                    status: i.status,
                    valorCreditoCentavos: i.valorCreditoCentavos,
                    valorLiberadoCentavos: i.valorLiberadoCentavos,
                  }))}
                  comissoes={comissoes}
                />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </div>
    </>
  );
}

function Destaque({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-secondary">{rotulo}</dt>
      <dd className="mt-0.5 text-sm font-medium text-fg-primary">{children}</dd>
    </div>
  );
}
