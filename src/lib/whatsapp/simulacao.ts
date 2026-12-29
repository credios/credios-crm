import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { aceitaContatoAutomatizado, ehCgi } from "@/lib/produtos";
import { getSimulacaoConfig } from "@/lib/simulador/config";
import type { CadastroPf } from "@/lib/score/cadastro-pf";
import { buildProposta } from "@/lib/simulador/faixa";
import { nomeArquivoSimulacaoIndicativa, renderSimulacaoIndicativaPdf } from "@/lib/simulador/faixa-pdf";
import {
  elegivelSimulacaoIndicativa,
  legendaComParcela,
  legendaSimulacao,
  MAX_SIMULACOES_POR_LEAD,
  resumoSimulacao,
  simulacaoEsperaCorrecao,
  valoresMudaram,
} from "@/lib/simulador/indicativa";
import { configPelaIdade, type ConfigDoCliente } from "@/lib/simulador/prazo-idade";
import { generateSimulationId } from "@/lib/simulador/simulation-id";
import { abaixoDoMinimo } from "@/lib/whatsapp/credito-minimo";
import { enviarArquivoWhatsApp } from "@/lib/whatsapp/meta";

/** O que a Credios já escreveu para ele no WhatsApp: para não repetir, nem pular, o que ela faz por ele. */
export async function textosEnviados(leadId: string): Promise<string[]> {
  const rows = await db
    .select({ conteudo: interacoes.conteudo })
    .from(interacoes)
    .where(and(eq(interacoes.leadId, leadId), eq(interacoes.tipo, "whatsapp_enviado")));
  return rows.map((r) => r.conteudo ?? "");
}

/** Simulações já enviadas a este lead (valores de cada uma, da mais antiga à mais nova). */
async function simulacoesEnviadas(leadId: string): Promise<{ credito: number; imovel: number }[]> {
  const rows = await db
    .select({ metadata: interacoes.metadata })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'proposta_faixa_gerada'`,
        sql`${interacoes.metadata} ->> 'origem' = 'heloisa'`,
        // Envio recusado pelo WhatsApp não conta: o cliente não recebeu.
        sql`not exists (select 1 from ${interacoes} f
              where f.lead_id = ${leadId}
                and f.metadata ->> 'simulation_id' = ${interacoes.metadata} ->> 'simulation_id'
                and f.metadata ->> 'entrega' = 'failed')`,
      ),
    )
    .orderBy(interacoes.criadoEm);
  return rows.map((r) => {
    const m = (r.metadata ?? {}) as { credit_amount?: number; property_value?: number };
    return { credito: Number(m.credit_amount ?? 0), imovel: Number(m.property_value ?? 0) };
  });
}

/** A simulação indicativa já foi enviada a este lead? */
export async function simulacaoJaEnviada(leadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_enviado"),
        sql`${interacoes.metadata} ->> 'simulacao_enviada' = 'true'`,
        sql`coalesce(${interacoes.metadata} ->> 'entrega', '') <> 'failed'`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** As taxas do admin, só com os prazos que cabem na idade dele (pela consulta do CPF). */
async function configDoLead(lead: Pick<LeadRow, "cadastroPf">): Promise<ConfigDoCliente> {
  const cadastro = (lead.cadastroPf ?? null) as CadastroPf | null;
  return configPelaIdade(await getSimulacaoConfig(), cadastro?.dataNascimento);
}

/**
 * A configuração das contas da conversa. Quem já tem uma simulação feita sem
 * avaliação e cartório continua vendo as mesmas parcelas dela.
 */
export async function configDaConversa(lead: Pick<LeadRow, "id" | "cadastroPf">): Promise<ConfigDoCliente> {
  const [config, [ultima]] = await Promise.all([
    configDoLead(lead),
    db
      .select({ metadata: interacoes.metadata })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, lead.id),
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = 'proposta_faixa_gerada'`,
        ),
      )
      .orderBy(desc(interacoes.criadoEm))
      .limit(1),
  ]);
  if (!ultima) return config;
  return { ...config, despesasPct: Number((ultima.metadata as { despesas_pct?: number } | null)?.despesas_pct ?? 0) };
}

/** O que o cliente disse da simulação (último registro), pro contexto da Heloísa. */
export async function avaliacaoDaSimulacao(leadId: string): Promise<string | null> {
  const [r] = await db
    .select({ conteudo: interacoes.conteudo })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'avaliacao_simulacao'`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  return r?.conteudo?.replace(/^Simulação indicativa — o cliente achou:\s*/, "") ?? null;
}

/**
 * A Heloísa já mandou alguma mensagem dela (fora o template de abertura)?
 * É o sinal de que o cliente já viu e respondeu à confirmação dos valores —
 * só então a simulação sai, com os valores que ele confirmou ou corrigiu.
 */
export async function heloisaJaFalou(leadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_enviado"),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
        sql`coalesce(${interacoes.metadata} ->> 'proativo', '') <> 'true'`,
        // O lembrete da reunião sai sozinho: não é conversa.
        sql`coalesce(${interacoes.metadata} ->> 'lembrete', '') <> 'true'`,
        // Resposta da equipe pela caixa de entrada do WhatsApp não é a Heloísa.
        isNull(interacoes.autorId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

type LeadRow = typeof leads.$inferSelect;

function recebeSimulacao(lead: LeadRow): boolean {
  return ehCgi(lead) && aceitaContatoAutomatizado(lead) && lead.status !== "desqualificado";
}

/** Valores na política, nunca abaixo do crédito mínimo, e ao menos um prazo que caiba na idade. */
async function podeTerSimulacao(lead: LeadRow): Promise<boolean> {
  return (
    recebeSimulacao(lead) &&
    elegivelSimulacaoIndicativa(lead) &&
    !abaixoDoMinimo(lead.valorCreditoCentavos) &&
    (await configDoLead(lead)).prazos.length > 0
  );
}

/**
 * Estado da simulação pra Heloísa: já foi; vai sair quando o cliente confirmar
 * os valores; ou não vai (faltam dados ou fora da política).
 */
export async function estadoSimulacao(lead: LeadRow): Promise<"enviada" | "prevista" | "nao_prevista"> {
  if (await simulacaoJaEnviada(lead.id)) return "enviada";
  return (await podeTerSimulacao(lead)) ? "prevista" : "nao_prevista";
}

/**
 * O mesmo estado, visto do roteiro (onde o cliente confirma os valores): com
 * imóvel ou crédito que parece digitado errado, a simulação fica prevista à
 * espera da correção. Se ele não corrigir, `talvezEnviarSimulacao` não manda e
 * a conversa segue com a próxima pergunta.
 */
export function estadoNoRoteiro(
  lead: LeadRow,
  estado: Awaited<ReturnType<typeof estadoSimulacao>>,
): Awaited<ReturnType<typeof estadoSimulacao>> {
  return estado === "nao_prevista" && recebeSimulacao(lead) && simulacaoEsperaCorrecao(lead)
    ? "prevista"
    : estado;
}

const valoresDoLead = (lead: LeadRow) => ({
  credito: Math.round(lead.valorCreditoCentavos! / 100),
  imovel: Math.round(lead.valorImovelCentavos! / 100),
});

/** Sem PDF ainda, ou o valor mudou e não chegamos ao limite de versões. */
function cabeOutraVersao(
  anteriores: Awaited<ReturnType<typeof simulacoesEnviadas>>,
  atual: ReturnType<typeof valoresDoLead>,
): boolean {
  const ultima = anteriores[anteriores.length - 1];
  return !ultima || (valoresMudaram(ultima, atual) && anteriores.length < MAX_SIMULACOES_POR_LEAD);
}

/** Há PDF para sair agora? (A primeira simulação, ou uma com o valor novo.) */
export async function temSimulacaoParaMandar(leadId: string): Promise<boolean> {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead || !(await podeTerSimulacao(lead))) return false;
  return cabeOutraVersao(await simulacoesEnviadas(lead.id), valoresDoLead(lead));
}

/**
 * Envia a SIMULAÇÃO INDICATIVA em PDF a quem respondeu a Heloísa (decisão do
 * owner, 26/11/2026). Uma vez por lead — e de novo (até 3 no total) se o
 * cliente mudou o valor do crédito ou do imóvel. Lê o lead na hora (valores
 * corrigidos neste turno já valem). `comPergunta`: a legenda termina
 * perguntando se a simulação faz sentido (passo 3 do atendimento).
 * Best-effort: falha só loga. Devolve true se enviou.
 */
export async function talvezEnviarSimulacao(
  phone: string,
  leadId: string,
  opts: {
    comPergunta?: boolean;
    semConfirmacao?: boolean;
    somenteAtualizacao?: boolean;
    /** Atendimento por IA: a legenda já conta a parcela. */
    piloto?: boolean;
  } = {},
): Promise<boolean> {
  try {
    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!lead || !(await podeTerSimulacao(lead))) return false;
    const anteriores = await simulacoesEnviadas(lead.id);
    const atual = valoresDoLead(lead);
    const ultima = anteriores[anteriores.length - 1];
    const atualizada = !!ultima;
    if (!cabeOutraVersao(anteriores, atual)) return false;
    // Momento errado pra 1ª simulação (consultor atendendo, reunião na hora,
    // pedido de ajuda, caso já adiantado): só sai a versão atualizada.
    if (!ultima && opts.somenteAtualizacao) return false;
    // `semConfirmacao`: fora do roteiro (pós-qualificação) não há confirmação
    // de valores pra esperar — sem isso a 1ª mensagem não levava o PDF, mas a
    // Heloísa era informada de que estava enviando (casos de 26 e 27/11).
    if (
      !ultima &&
      ((await simulacaoJaEnviada(lead.id)) || (!opts.semConfirmacao && !(await heloisaJaFalou(lead.id))))
    ) {
      return false;
    }

    const config = await configDoLead(lead);
    const sim = buildProposta(
      {
        clientName: lead.nome,
        clientCPF: lead.cpf ?? "",
        creditAmount: atual.credito,
        propertyValue: atual.imovel,
        // Mesmo padrão do botão do consultor: pós-fixada (IPCA + taxa).
        indexation: "pos",
        tipoPessoa: lead.tipoPessoa,
      },
      config,
      { simulationId: generateSimulationId() },
    );
    const bytes = await renderSimulacaoIndicativaPdf(sim);
    const arquivo = nomeArquivoSimulacaoIndicativa(sim);
    const primeiro = lead.nome.trim().split(/\s+/)[0] ?? "";
    const legenda = opts.piloto
      ? legendaComParcela(sim, {
          primeiroNome: primeiro,
          atualizada,
          aposentado: lead.ocupacao === "Aposentado",
          comPergunta: opts.comPergunta,
          jaDito: (await textosEnviados(lead.id)).join("\n"),
        })
      : legendaSimulacao(primeiro, { comPergunta: opts.comPergunta, atualizada });

    const env = await enviarArquivoWhatsApp(phone, { bytes, mime: "application/pdf", nome: arquivo, legenda });
    if (!env.ok) {
      console.error("[simulacao] envio do PDF falhou:", env.error ?? env.status);
      return false;
    }

    await db.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      tipo: "whatsapp_enviado",
      conteudo: `${legenda}\n\n${resumoSimulacao(sim, arquivo)}`,
      metadata: {
        canal: "whatsapp_ia",
        automatico: true,
        simulacao_enviada: true,
        simulation_id: sim.simulationId,
        wamid: env.id ?? null,
      } as never,
    });
    // Mesmo evento do botão do consultor ("Proposta … gerada"), com origem.
    const faixa = config.pos;
    await db.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: [
        `Simulação indicativa ${sim.simulationId} enviada pela Heloísa no WhatsApp (faixa de taxas)`,
        `${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 }).format(sim.creditAmount)} · ${faixa.taxaMinAm.toFixed(2).replace(".", ",")}–${faixa.taxaMaxAm.toFixed(2).replace(".", ",")}% a.m. + IPCA · prazos até ${config.prazos[config.prazos.length - 1]} meses`,
      ].join("\n"),
      metadata: {
        kind: "proposta_faixa_gerada",
        origem: "heloisa",
        canal: "whatsapp_ia",
        simulation_id: sim.simulationId,
        credit_amount: sim.creditAmount,
        property_value: sim.propertyValue,
        ltv: Number(sim.ltv.toFixed(2)),
        indexation: sim.indexation,
        taxa_min_am: faixa.taxaMinAm,
        taxa_max_am: faixa.taxaMaxAm,
        prazos: config.prazos,
        prazo_destaque: config.prazoDestaque,
        validade_dias: config.validadeDias,
        renda_pct: config.comprometimentoRendaPct,
        seguros: config.seguros,
        despesas_pct: config.despesasPct,
      } as never,
    });
    console.log(`[simulacao] ${sim.simulationId} enviada ao lead ${lead.id}`);
    return true;
  } catch (e) {
    console.error("[simulacao] falhou:", e);
    return false;
  }
}
