import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { aceitaContatoAutomatizado, ehCgi } from "@/lib/produtos";
import { getSimulacaoConfig } from "@/lib/simulador/config";
import { buildProposta } from "@/lib/simulador/faixa";
import { nomeArquivoSimulacaoIndicativa, renderSimulacaoIndicativaPdf } from "@/lib/simulador/faixa-pdf";
import {
  elegivelSimulacaoIndicativa,
  legendaSimulacao,
  resumoSimulacao,
} from "@/lib/simulador/indicativa";
import { generateSimulationId } from "@/lib/simulador/simulation-id";
import { enviarDocumentoWhatsApp } from "@/lib/whatsapp/meta";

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
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * A Heloísa já mandou alguma mensagem dela (fora o template de abertura)?
 * É o sinal de que o cliente já viu e respondeu à confirmação dos valores —
 * só então a simulação sai, com os valores que ele confirmou ou corrigiu.
 */
async function heloisaJaFalou(leadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_enviado"),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
        sql`coalesce(${interacoes.metadata} ->> 'proativo', '') <> 'true'`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Envia a SIMULAÇÃO INDICATIVA em PDF, uma vez por lead, a quem respondeu a
 * Heloísa (decisão do owner, 26/11/2026). Lê o lead na hora (valores que o
 * cliente corrigiu neste turno já valem). Best-effort: qualquer falha só loga
 * — a conversa segue. Devolve true se enviou.
 */
export async function talvezEnviarSimulacao(phone: string, leadId: string): Promise<boolean> {
  try {
    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!lead) return false;
    if (!ehCgi(lead) || !aceitaContatoAutomatizado(lead)) return false;
    if (lead.status === "desqualificado") return false;
    if (!elegivelSimulacaoIndicativa(lead)) return false;
    if (await simulacaoJaEnviada(lead.id)) return false;
    if (!(await heloisaJaFalou(lead.id))) return false;

    const config = await getSimulacaoConfig();
    const sim = buildProposta(
      {
        clientName: lead.nome,
        clientCPF: lead.cpf ?? "",
        creditAmount: Math.round(lead.valorCreditoCentavos! / 100),
        propertyValue: Math.round(lead.valorImovelCentavos! / 100),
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
    const legenda = legendaSimulacao(primeiro);

    const env = await enviarDocumentoWhatsApp(phone, bytes, arquivo, legenda);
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
        `${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0 }).format(sim.creditAmount)} · ${faixa.taxaMinAm.toFixed(2).replace(".", ",")}–${faixa.taxaMaxAm.toFixed(2).replace(".", ",")}% a.m. + IPCA · prazos até ${config.prazos[config.prazos.length - 1]} meses · Price/SAC`,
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
      } as never,
    });
    console.log(`[simulacao] ${sim.simulationId} enviada ao lead ${lead.id}`);
    return true;
  } catch (e) {
    console.error("[simulacao] falhou:", e);
    return false;
  }
}
