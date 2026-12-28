import "server-only";

import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";

import { interacoes, reunioes, whatsappAvulsas, whatsappConversas, type leads } from "../../../../db/schema";
import { db } from "@/lib/db";
import type { StatusItem } from "@/lib/documentos/essenciais";
import type { situacaoDocumentos } from "@/lib/documentos/leitura";
import type { Mensagem } from "@/lib/ia/conversa";
import { getSimulacaoConfig } from "@/lib/simulador/config";
import { buildProposta, parcelasComSeguros } from "@/lib/simulador/faixa";
import { textoTaxaAPartirDe, type SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";
import { elegivelSimulacaoIndicativa } from "@/lib/simulador/indicativa";
import { LTV_MAX } from "@/lib/simulador/validator";
import {
  ANTES_DE_ASSINAR,
  pontosJaDitos,
  pontosPorDizer,
  prazoEmDatas,
  VALORES_DO_EXEMPLO,
  VOLUME_CREDIOS,
} from "@/lib/whatsapp/base-credios";
import { audioParaIA, blocoAudios } from "@/lib/whatsapp/audios/regras";
import type { AudioId } from "@/lib/whatsapp/audios/roteiros";
import { blocoMomento, type Momento } from "@/lib/whatsapp/momento";

import { percentuais, valoresEmReais, type NumerosPermitidos } from "./regras";

// O que o assistente sabe do caso: cadastro (sem renda e sem score), parcelas
// calculadas, documentos e as duas conversas.

type Lead = typeof leads.$inferSelect;
type Documentos = Awaited<ReturnType<typeof situacaoDocumentos>>;

const reais = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const quando = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

export type MensagemDaConversa = {
  id: string;
  entrada: boolean;
  conteudo: string;
  ecoada: boolean;
  /** Caminho do arquivo guardado com a conversa. */
  arquivo: string | null;
  /** O id do envio (o do assistente vem da mensagem que ele respondeu). */
  clientId: string | null;
  /** O cliente não recebeu: o WhatsApp recusou, ou ficou presa no envio. */
  naoSaiu: boolean;
  /** Áudio nosso com a voz do consultor. */
  audio: boolean;
  /** Áudio registrado que ainda vai sair (o tempo de "gravar"). */
  saindo: boolean;
  em: Date;
};

/** "Enviando" há mais que isto: o processo caiu no meio do envio. */
const PRESA_MS = 2 * 60_000;

/** As últimas mensagens da conversa neste número, da mais antiga para a mais nova. */
export async function mensagensDaConversa(numero: string, chave: string): Promise<MensagemDaConversa[]> {
  const [estado] = await db
    .select({ excluidaEm: whatsappConversas.excluidaEm })
    .from(whatsappConversas)
    .where(and(eq(whatsappConversas.numero, numero), eq(whatsappConversas.chave, chave)))
    .limit(1);
  const rows = await db
    .select({
      id: whatsappAvulsas.id,
      direcao: whatsappAvulsas.direcao,
      conteudo: whatsappAvulsas.conteudo,
      ecoada: whatsappAvulsas.ecoada,
      entrega: whatsappAvulsas.entrega,
      midia: whatsappAvulsas.midia,
      clientId: whatsappAvulsas.clientId,
      em: whatsappAvulsas.criadoEm,
    })
    .from(whatsappAvulsas)
    .where(
      and(
        eq(whatsappAvulsas.numero, numero),
        eq(whatsappAvulsas.chave, chave),
        estado?.excluidaEm ? gte(whatsappAvulsas.criadoEm, estado.excluidaEm) : undefined,
      ),
    )
    .orderBy(desc(whatsappAvulsas.criadoEm))
    .limit(60);
  return rows
    .reverse()
    .map((r) => {
      const naoSaiu = r.entrega === "failed" || (r.entrega === "enviando" && Date.now() - r.em.getTime() > PRESA_MS);
      const audio = !!r.midia?.audio;
      return {
        id: r.id,
        entrada: r.direcao === "recebida",
        conteudo: audio
          ? audioParaIA(r.midia!.audio, r.conteudo?.trim() ?? "")
          : [
              r.midia ? `[arquivo enviado${r.midia.nome ? `: ${r.midia.nome}` : ""}]` : "",
              r.conteudo?.trim() ?? "",
            ]
              .filter(Boolean)
              .join(" "),
        ecoada: r.ecoada,
        arquivo: r.midia?.storagePath ?? null,
        clientId: r.clientId,
        naoSaiu,
        audio,
        saindo: audio && r.entrega === "enviando" && !naoSaiu,
        em: r.em,
      };
    });
}

/**
 * A conversa no formato da API: começa e termina no cliente. O que ele escreveu
 * enquanto a resposta anterior saía vai para o fim, que é onde está sem resposta.
 */
export function paraIA(msgs: MensagemDaConversa[], abertas: MensagemDaConversa[] = []): Mensagem[] {
  const saida: Mensagem[] = [];
  for (const m of [...msgs.filter((m) => !abertas.includes(m)), ...abertas]) {
    if (!m.conteudo || m.naoSaiu) continue;
    const role = m.entrada ? ("user" as const) : ("assistant" as const);
    const ultima = saida[saida.length - 1];
    if (ultima?.role === role) ultima.content = `${ultima.content as string}\n${m.conteudo}`;
    else saida.push({ role, content: m.conteudo });
  }
  // O consultor abriu a conversa: um marcador no lugar da mensagem do cliente.
  if (saida[0]?.role === "assistant") {
    saida.unshift({ role: "user", content: "[O cliente pediu crédito no site da Credios. O consultor abriu a conversa.]" });
  }
  return saida;
}

/** A conversa que o cliente já teve com a Heloísa, para não repetir pergunta. */
async function conversaComHeloisa(leadId: string): Promise<string> {
  const rows = await db
    .select({ tipo: interacoes.tipo, conteudo: interacoes.conteudo })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        inArray(interacoes.tipo, ["whatsapp_recebido", "whatsapp_enviado"]),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(40);
  return rows
    .reverse()
    .filter((r) => r.conteudo?.trim())
    .map((r) => {
      const texto = r.conteudo!.replace(/\s+/g, " ").trim();
      return `${r.tipo === "whatsapp_recebido" ? "Cliente" : "Assistente virtual"}: ${texto.length > 400 ? `${texto.slice(0, 400)}…` : texto}`;
    })
    .join("\n");
}

async function reuniaoMarcada(leadId: string): Promise<string | null> {
  const [r] = await db
    .select({ inicio: reunioes.inicio })
    .from(reunioes)
    .where(and(eq(reunioes.leadId, leadId), eq(reunioes.status, "agendada"), gte(reunioes.inicio, new Date())))
    .orderBy(reunioes.inicio)
    .limit(1);
  return r ? quando(r.inicio) : null;
}

/** Parcelas por prazo, na mesma conta da proposta em faixa. Null = não simula. */
export function tabelaDeParcelas(
  creditoReais: number,
  imovelReais: number,
  cfg: SimulacaoFaixaConfig,
): { texto: string; numeros: NumerosPermitidos } | null {
  if (creditoReais <= 0 || imovelReais <= 0 || creditoReais / imovelReais > LTV_MAX) return null;
  const p = buildProposta(
    { clientName: "", clientCPF: "", creditAmount: creditoReais, propertyValue: imovelReais, indexation: "pos" },
    cfg,
    { simulationId: "ASSISTENTE" },
  );
  const soma = (taxaAmPct: number, prazo: number) =>
    parcelasComSeguros({
      sistema: "price",
      principal: p.totalTomado,
      taxaAmPct,
      prazo,
      valorImovel: imovelReais,
      seguros: cfg.seguros,
    }).reduce((a, b) => a + b, 0);
  const linhas = [...p.linhas]
    .sort((a, b) => b.prazo - a.prazo)
    .map((l) => ({ ...l, soma: { min: soma(p.taxaAm.min, l.prazo), max: soma(p.taxaAm.max, l.prazo) } }));
  return {
    texto: [
      `Parcelas estimadas para ${reais(creditoReais)} com imóvel de ${reais(imovelReais)}, já com os seguros, parcela fixa antes da correção pelo IPCA:`,
      ...linhas.map(
        (l) =>
          `- ${l.prazo} meses: de ${reais(l.price.min)} a ${reais(l.price.max)}; CET de ${pct(l.cetAm.min)} a ${pct(l.cetAm.max)} ao mês + IPCA; soma de todas as parcelas, antes da correção, de ${reais(l.soma.min)} a ${reais(l.soma.max)}`,
      ),
      "O CET, diga só se ele perguntar. A soma, só se ele falar do total, dos juros ou de quanto paga no fim, arredondada e com a unidade nos dois valores (\"de R$ 1,2 milhão a R$ 1,4 milhão\").",
      `Taxas usadas: de ${pct(p.taxaAm.min)} a ${pct(p.taxaAm.max)} ao mês + IPCA. A taxa final sai depois da análise.`,
    ].join("\n"),
    numeros: {
      reais: [creditoReais, imovelReais, ...linhas.flatMap((l) => [l.price.min, l.price.max, l.soma.min, l.soma.max])],
      percentuais: [
        p.taxaAm.min,
        p.taxaAm.max,
        ...linhas.flatMap((l) => [l.cetAm.min, l.cetAm.max].map((v) => Math.round(v * 100) / 100)),
      ],
    },
  };
}

/** Imóvel ou crédito com cara de digitado errado, que ninguém conferiu ainda. */
export function valoresPorConferir(lead: Pick<Lead, "valoresSuspeitos" | "valoresRevisadoEm">): boolean {
  return !!lead.valoresSuspeitos && !lead.valoresRevisadoEm;
}

const nomes = (itens: StatusItem[]) => itens.map((i) => i.rotulo).join("; ");

function blocoDocumentos(d: Documentos, linkEnviado: boolean, chegaram: string[]): string {
  const ok = d.itens.filter((i) => i.ok && !i.dispensado);
  const comPendencia = d.itens.filter((i) => !i.ok && i.pendencia);
  return [
    "# Documentos",
    `- Link para enviar: ${linkEnviado ? "JÁ ENVIADO nesta conversa ou antes" : "ainda não enviado"}`,
    `- Já recebidos: ${ok.length ? nomes(ok) : "nenhum"}`,
    `- Faltam: ${d.faltando.length ? nomes(d.faltando) : "nada, a documentação para começar está completa"}`,
    ...comPendencia.map((i) => `- ${i.rotulo}: chegou, mas ${i.pendencia}`),
    ...(chegaram.length ? [`- Chegou agora, junto da última mensagem: ${chegaram.join("; ")}`] : []),
  ].join("\n");
}

const DONO: Record<string, string> = {
  proprio: "no nome do cliente",
  familiar: "no nome de um familiar",
  empresa_holding: "no nome de empresa",
};

export type Contexto = { texto: string; permitidos: NumerosPermitidos; cfg: SimulacaoFaixaConfig };

export async function montarContexto(p: {
  lead: Lead;
  consultor: string;
  orientacao: string;
  msgs: MensagemDaConversa[];
  documentos: Documentos;
  linkEnviado: boolean;
  chegaram: string[];
  momento: Momento;
  bancos: number;
  /** Áudios que cabem agora. */
  audios: AudioId[];
  /** Com os arquivos desta mensagem a documentação ficou completa e o áudio "chegou tudo" vai sair. */
  avisaQueChegouTudo: boolean;
}): Promise<Contexto> {
  const { lead } = p;
  const [cfg, heloisa, reuniao] = await Promise.all([
    getSimulacaoConfig(),
    conversaComHeloisa(lead.id),
    reuniaoMarcada(lead.id),
  ]);
  const credito = (lead.valorCreditoCentavos ?? 0) / 100;
  const imovel = (lead.valorImovelCentavos ?? 0) / 100;
  const saldo = (lead.saldoDevedorCentavos ?? 0) / 100;
  const conferir = valoresPorConferir(lead);
  const maximo = conferir ? 0 : imovel * LTV_MAX;
  const tabela = elegivelSimulacaoIndicativa(lead) ? tabelaDeParcelas(credito, imovel, cfg) : null;

  const conhecendo = p.momento === "conhecendo";
  const porDizer = pontosPorDizer(
    pontosJaDitos(p.msgs.filter((m) => !m.entrada && !m.naoSaiu).map((m) => m.conteudo)),
    // Quem já decidiu seguir não precisa ser convencido: fica só o que ele tem de saber antes de assinar.
    conhecendo ? undefined : ANTES_DE_ASSINAR,
  );

  const dado = (rotulo: string, v: string | null | undefined) => (v?.trim() ? `- ${rotulo}: ${v.trim()}` : null);
  const texto = [
    `Agora: ${quando(new Date())} (horário de Brasília)`,
    `Prazo: ${prazoEmDatas()}`,
    `Consultor em nome de quem você escreve: ${p.consultor}`,
    "",
    "# Orientação do consultor para esta conversa",
    p.orientacao || "(nenhuma: siga o roteiro)",
    "",
    blocoMomento(p.momento, p.bancos),
    "",
    "# Cliente e pedido",
    ...[
      dado("Nome", lead.nome),
      dado("Cidade", [lead.cidade, lead.estado].filter(Boolean).join("/")),
      dado("Estado civil", lead.estadoCivil),
      dado("Ocupação", lead.ocupacao),
      dado("Quem pede", lead.tipoPessoa),
      dado("Crédito pedido", credito ? reais(credito) : null),
      dado("Para quê", lead.qualifObjetivo || lead.objetivoCredito),
      dado("Imóvel em garantia", [lead.tipoImovel, lead.situacaoImovel?.toLowerCase()].filter(Boolean).join(", ")),
      dado("Valor do imóvel", imovel ? reais(imovel) : null),
      dado("De quem é o imóvel", lead.imovelTitular ? (DONO[lead.imovelTitular] ?? null) : lead.qualifTitularidade),
      dado("Documentação do imóvel", lead.qualifImovelRegularizado),
      dado("Saldo devedor", saldo ? reais(saldo) : null),
      dado("Reunião marcada", reuniao),
    ].filter((l): l is string => !!l),
    "",
    "# Taxa e parcelas",
    `- Taxa de partida: ${textoTaxaAPartirDe(cfg)}`,
    ...(maximo ? [`- Máximo de crédito para este imóvel (60% do valor): ${reais(maximo)}`] : []),
    ...(conferir ? ["- Os valores do cadastro ainda vão ser conferidos pelo consultor: não fale deles nem de parcela."] : []),
    tabela?.texto ?? "- Sem tabela de parcelas para os valores do cadastro. Não estime parcela.",
    "",
    conhecendo
      ? "# O que ele ainda não ouviu de você sobre a Credios"
      : "# Ele ainda não ouviu isto. Conte só se o assunto aparecer",
    ...(porDizer.length ? porDizer.map((x) => `- ${x}`) : ["- nada: já ouviu o essencial. Não repita."]),
    "",
    blocoDocumentos(p.documentos, p.linkEnviado, p.chegaram),
    ...(p.avisaQueChegouTudo
      ? [
          "- A documentação ficou completa AGORA. Logo depois da sua resposta, o sistema manda um áudio com a sua voz dizendo que chegou tudo, agradecendo e contando os próximos passos. Não escreva nada disso: responda só o que ele perguntou. Se ele não perguntou nada, deixe a resposta vazia (silenciar = false).",
        ]
      : []),
    "",
    blocoAudios(p.audios, "consultor"),
    "",
    "# Conversa anterior do cliente com a assistente virtual da Credios (outro número)",
    heloisa || "(não houve)",
  ].join("\n");

  // Também vale repetir o que o cliente disse e o que o consultor já escreveu.
  // Taxa, só a nossa: a que o cliente trouxe de outro lugar não vira promessa.
  const daConversa = [...p.msgs.map((m) => m.conteudo), p.orientacao, heloisa].join("\n");
  const nossa = [
    ...p.msgs.filter((m) => !m.entrada).map((m) => m.conteudo),
    p.orientacao,
    ...heloisa.split("\n").filter((l) => !l.startsWith("Cliente:")),
  ].join("\n");
  return {
    texto,
    cfg,
    permitidos: {
      reais: [
        ...[credito, imovel, saldo, maximo].filter((v) => v > 0),
        ...VALORES_DO_EXEMPLO,
        VOLUME_CREDIOS, // "mais de R$ 150 milhões em crédito", dito a quem pergunta quem é a Credios
        ...(tabela?.numeros.reais ?? []),
        ...valoresEmReais(daConversa),
      ],
      percentuais: [
        LTV_MAX * 100,
        100,
        cfg.pos.taxaMinAm,
        cfg.pos.taxaMaxAm,
        ...(tabela?.numeros.percentuais ?? []),
        ...percentuais(nossa),
      ],
      percentuaisDeFora: percentuais(daConversa),
      nossos: [nossa],
    },
  };
}
