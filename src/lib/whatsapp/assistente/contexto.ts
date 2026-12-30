import "server-only";

import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";

import { interacoes, reunioes, whatsappAvulsas, whatsappConversas, type leads } from "../../../../db/schema";
import { db } from "@/lib/db";
import type { StatusItem } from "@/lib/documentos/essenciais";
import type { situacaoDocumentos } from "@/lib/documentos/leitura";
import type { Mensagem } from "@/lib/ia/conversa";
import { contatoEmPalavras } from "@/lib/piloto/mensagens";
import { buildProposta, parcelasComSeguros } from "@/lib/simulador/faixa";
import { textoTaxaAPartirDe, type SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";
import { despesasNaConta, oQueOCetInclui } from "@/lib/simulador/faixa-texto";
import { elegivelSimulacaoIndicativa } from "@/lib/simulador/indicativa";
import { LTV_MAX } from "@/lib/simulador/validator";
import {
  ANTES_DE_ASSINAR,
  AVALIACAO_MEDIA,
  pontosJaDitos,
  pontosPorDizer,
  prazoEmDatas,
  TAXA_FIXA_AM,
  VALORES_DO_EXEMPLO,
  VOLUME_CREDIOS,
} from "@/lib/whatsapp/base-credios";
import { audioParaIA, blocoAudio, type DecisaoAudio } from "@/lib/whatsapp/audios/regras";
import { blocoMomento, type Momento } from "@/lib/whatsapp/momento";
import { configDaConversa } from "@/lib/whatsapp/simulacao";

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
  /** Escrita pelo consultor, no celular ou na caixa de entrada. */
  aMao: boolean;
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
      autorId: whatsappAvulsas.autorId,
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
          ? audioParaIA(r.conteudo?.trim() ?? "")
          : [
              r.midia ? `[arquivo enviado${r.midia.nome ? `: ${r.midia.nome}` : ""}]` : "",
              r.conteudo?.trim() ?? "",
            ]
              .filter(Boolean)
              .join(" "),
        ecoada: r.ecoada,
        aMao: r.direcao === "enviada" && (r.ecoada || !!r.autorId),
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

/** Momentos em que alguém pensa em quitar, em meses. */
const QUITAR_EM = [12, 18, 24, 36, 60, 120];
/** Inflação do exemplo da correção. É ilustração, não previsão. */
const IPCA_DO_EXEMPLO = 4;
/** Anos do exemplo da correção: quem tem um teto por mês precisa ver além do primeiro. */
const CORRIGIR_EM = [1, 5];
/** Os percentuais do IOF escritos em base-credios.ts (adicional, diário e o total). */
const IOF_CITAVEL = [0.38, 0.0082, 3.4, 3.38];

const anos = (meses: number) => (meses === 12 ? "1 ano" : meses % 12 ? `${meses} meses` : `${meses / 12} anos`);

/** O que falta pagar (sem juros futuros) depois de `pagas` parcelas pela Price. */
export function saldoParaQuitar(principal: number, taxaAmPct: number, prazo: number, pagas: number): number {
  const r = taxaAmPct / 100;
  if (r === 0) return principal * (1 - pagas / prazo);
  const c = Math.pow(1 + r, pagas);
  const total = Math.pow(1 + r, prazo);
  return (principal * (total - c)) / (total - 1);
}

/** Parcelas por prazo, na mesma conta da proposta em faixa. Null = não simula. */
export function tabelaDeParcelas(
  creditoReais: number,
  imovelReais: number,
  cfg: SimulacaoFaixaConfig,
): { texto: string; curta: string; numeros: NumerosPermitidos } | null {
  if (creditoReais <= 0 || imovelReais <= 0 || creditoReais / imovelReais > LTV_MAX) return null;
  const p = buildProposta(
    { clientName: "", clientCPF: "", creditAmount: creditoReais, propertyValue: imovelReais, indexation: "pos" },
    cfg,
    { simulationId: "ASSISTENTE" },
  );
  const fixas = buildProposta(
    { clientName: "", clientCPF: "", creditAmount: creditoReais, propertyValue: imovelReais, indexation: "pre" },
    { ...cfg, pre: { taxaMinAm: TAXA_FIXA_AM.min, taxaMaxAm: TAXA_FIXA_AM.media } },
    { simulationId: "ASSISTENTE" },
  ).linhas.sort((a, b) => b.prazo - a.prazo);
  /** Renda em que a parcela cabe na régua da proposta (hoje, 30%). */
  const renda = (parcela: number) => parcela / (cfg.comprometimentoRendaPct / 100);
  const primeira = (taxaAmPct: number, prazo: number, principal: number) =>
    parcelasComSeguros({
      sistema: "price",
      principal,
      taxaAmPct,
      prazo,
      valorImovel: imovelReais,
      seguros: cfg.seguros,
    })[0]!;
  const noPrazo = (prazo: number, taxas: { min: number; max: number }, conta: (taxa: number, prazo: number) => number) => ({
    min: conta(taxas.min, prazo),
    max: conta(taxas.max, prazo),
  });
  /** Primeira parcela em 90 dias, e não em 30: dois meses de juros a mais na dívida. */
  const comCarencia = (taxa: number, prazo: number) => primeira(taxa, prazo, p.totalTomado * (1 + taxa / 100) ** 2);
  /** Quanto a parcela sobe a cada R$ 1.000 que entram no contrato (a avaliação, por exemplo). */
  const porMil = (taxa: number, prazo: number) =>
    primeira(taxa, prazo, p.totalTomado + 1000) - primeira(taxa, prazo, p.totalTomado);
  const taxasFixas = { min: TAXA_FIXA_AM.min, max: TAXA_FIXA_AM.media };
  const extras = p.linhas
    .map((l) => ({
      prazo: l.prazo,
      carencia: noPrazo(l.prazo, p.taxaAm, comCarencia),
      carenciaFixa: noPrazo(l.prazo, taxasFixas, comCarencia),
      mil: { min: porMil(p.taxaAm.min, l.prazo), max: porMil(taxasFixas.max, l.prazo) },
    }))
    .sort((a, b) => b.prazo - a.prazo);
  /** Soma das primeiras `ate` parcelas (todas, sem `ate`). */
  const soma = (taxaAmPct: number, prazo: number, sistema: "price" | "sac" = "price", ate = prazo) =>
    parcelasComSeguros({
      sistema,
      principal: p.totalTomado,
      taxaAmPct,
      prazo,
      valorImovel: imovelReais,
      seguros: cfg.seguros,
    })
      .slice(0, ate)
      .reduce((a, b) => a + b, 0);
  /** Tudo o que sai do bolso de quem quita depois de `m` parcelas. */
  const totalQuitando = (taxaAmPct: number, prazo: number, m: number, sistema: "price" | "sac" = "price") =>
    soma(taxaAmPct, prazo, sistema, m) +
    (sistema === "sac" ? p.totalTomado * (1 - m / prazo) : saldoParaQuitar(p.totalTomado, taxaAmPct, prazo, m));
  const linhas = [...p.linhas]
    .sort((a, b) => b.prazo - a.prazo)
    .map((l) => ({
      ...l,
      soma: { min: soma(p.taxaAm.min, l.prazo), max: soma(p.taxaAm.max, l.prazo) },
      quitar: QUITAR_EM.filter((m) => m < l.prazo).map((m) => ({
        meses: m,
        min: saldoParaQuitar(p.totalTomado, p.taxaAm.min, l.prazo, m),
        max: saldoParaQuitar(p.totalTomado, p.taxaAm.max, l.prazo, m),
        total: { min: totalQuitando(p.taxaAm.min, l.prazo, m), max: totalQuitando(p.taxaAm.max, l.prazo, m) },
      })),
      sac: {
        soma: { min: soma(p.taxaAm.min, l.prazo, "sac"), max: soma(p.taxaAm.max, l.prazo, "sac") },
        em5: {
          min: totalQuitando(p.taxaAm.min, l.prazo, Math.min(60, l.prazo), "sac"),
          max: totalQuitando(p.taxaAm.max, l.prazo, Math.min(60, l.prazo), "sac"),
        },
      },
      corrigida: CORRIGIR_EM.map((n) => ({
        anos: n,
        min: l.price.min * (1 + IPCA_DO_EXEMPLO / 100) ** n,
        max: l.price.max * (1 + IPCA_DO_EXEMPLO / 100) ** n,
      })),
    }));
  const faixa = (r: { min: number; max: number }) => `de ${reais(r.min)} a ${reais(r.max)}`;
  const despesas = p.despesas ?? 0;
  const somadas = despesasNaConta(p);
  return {
    /** Só a primeira parcela em cada prazo, do maior ao menor. */
    curta: linhas.map((l) => `${l.prazo} meses, ${faixa(l.price)}`).join("; "),
    texto: [
      `Parcelas de ${reais(creditoReais)} com imóvel de ${reais(imovelReais)}, já com IOF${somadas ? `, seguros e ${somadas} (${reais(despesas)})` : " e seguros"}, antes da correção pelo IPCA (na menor e na maior taxa):`,
      ...(somadas
        ? [
            `Avaliação e cartório são uma estimativa: o valor exato vem por escrito na proposta da instituição.${
              despesas < AVALIACAO_MEDIA
                ? ` Só a avaliação custa em média ${reais(AVALIACAO_MEDIA)}, mais do que os ${reais(despesas)} somados aqui: se ele perguntar quanto ela custa, conte que a parcela pode subir um pouco por isso.`
                : ""
            }`,
          ]
        : ["Avaliação do imóvel e cartório ainda não estão nestas parcelas."]),
      ...linhas.map((l) => `- ${l.prazo} meses: ${faixa(l.price)}`),
      `Para quitar tudo antes do fim, falta pagar cerca de (sem os juros dos meses seguintes, em valores de hoje: o IPCA também corrige o que falta, então ao dizer um destes conte que é em valores de hoje; o total soma as parcelas já pagas com essa quitação; no começo passa do valor do crédito porque ${somadas ? `o IOF, a avaliação e o cartório, ${reais(p.totalTomado - creditoReais)}, entram financiados` : `o IOF, ${reais(p.iof)}, entra financiado`}: se o número que você disser passar, conte isso junto, senão parece erro):`,
      ...linhas
        .filter((l) => l.quitar.length)
        .map((l) => `- em ${l.prazo} meses: ${l.quitar.map((q) => `depois de ${anos(q.meses)}, ${faixa(q)} (total ${faixa(q.total)})`).join("; ")}`),
      `O que a correção faz com a parcela, num exemplo com inflação de ${IPCA_DO_EXEMPLO}% ao ano (essa conta aparece uma vez só na conversa: já mostrou, não volte a ela; se ele tem um teto por mês, conte também os 5 anos):`,
      ...linhas
        .slice(0, 3)
        .flatMap((l) =>
          (["min", "max"] as const).map(
            (ponta) =>
              `- ${l.prazo} meses, na ${ponta === "min" ? "menor" : "maior"} taxa: começa em ${reais(l.price[ponta])}; ${l.corrigida
                .map((c) => `depois de ${anos(c.anos * 12)}, ${reais(c[ponta])}`)
                .join("; ")}`,
          ),
        ),
      "  (escolha uma dessas linhas só; em 20 anos nesse ritmo o valor dobra, e os salários e preços também sobem)",
      "Soma de todas as parcelas, antes da correção (só se ele falar do total ou dos juros; arredonde e ponha a unidade nos dois valores):",
      ...linhas.map((l) => `- ${l.prazo} meses: ${faixa(l.soma)}`),
      "Pela SAC, só se ele perguntar (a parcela começa maior e diminui; antes da correção):",
      ...linhas.map(
        (l) =>
          `- ${l.prazo} meses: a primeira ${faixa(l.sacPrimeira)}; soma de todas ${faixa(l.sac.soma)}${l.prazo > 60 ? `; total de quem quita depois de 5 anos ${faixa(l.sac.em5)}` : ""}`,
      ),
      `Parcela fixa, sem IPCA, só se ele perguntar ou se o incômodo for a correção (com os mesmos custos somados; o primeiro valor é a ${pct(TAXA_FIXA_AM.min)} ao mês, o segundo a ${pct(TAXA_FIXA_AM.media)}; o CET, só se ele perguntar):`,
      ...fixas.map(
        (l) => `- ${l.prazo} meses: ${reais(l.price.min)} e ${reais(l.price.max)}; CET de ${pct(l.cetAm.min)} e ${pct(l.cetAm.max)} ao mês`,
      ),
      `Renda para a parcela, só se ele perguntar (a referência é a parcela em até ${cfg.comprometimentoRendaPct}% da renda somada de quem participa; quem decide é a instituição):`,
      ...linhas.map((l) => {
        const fixa = fixas.find((f) => f.prazo === l.prazo)!.price;
        return `- ${l.prazo} meses: com IPCA, ${faixa({ min: renda(l.price.min), max: renda(l.price.max) })}; parcela fixa, ${faixa({ min: renda(fixa.min), max: renda(fixa.max) })}`;
      }),
      "Com 90 dias para começar a pagar, só se ele perguntar (dois meses de juros a mais entram na dívida):",
      ...extras.map((e) => `- ${e.prazo} meses: com IPCA, ${faixa(e.carencia)}; parcela fixa, ${faixa(e.carenciaFixa)}`),
      `Cada R$ 1.000 a mais no contrato (${somadas ? "avaliação e cartório acima da estimativa" : "a avaliação"}, por exemplo) aumenta a parcela em cerca de: ${extras.map((e) => `${faixa(e.mil).replace(/^de /, "")} em ${e.prazo} meses`).join("; ")}.`,
      `CET, só se ele perguntar (soma ${oQueOCetInclui(p)}${somadas ? ", que são avaliação e cartório" : "; falta avaliação e cartório"}): ${linhas.map((l) => `${l.prazo} meses, de ${pct(l.cetAm.min)} a ${pct(l.cetAm.max)} ao mês + IPCA`).join("; ")}.`,
      `Taxas usadas: de ${pct(p.taxaAm.min)} a ${pct(p.taxaAm.max)} ao mês + IPCA.`,
    ].join("\n"),
    numeros: {
      reais: [
        creditoReais,
        imovelReais,
        p.totalTomado - creditoReais,
        p.iof,
        despesas,
        ...fixas.flatMap((l) => [l.price.min, l.price.max, renda(l.price.min), renda(l.price.max)]),
        ...linhas.flatMap((l) => [renda(l.price.min), renda(l.price.max)]),
        1000,
        ...extras.flatMap((e) => [e.carencia, e.carenciaFixa, e.mil].flatMap((r) => [r.min, r.max])),
        ...linhas.flatMap((l) =>
          [l.price, l.soma, ...l.corrigida, ...l.quitar, ...l.quitar.map((q) => q.total), l.sacPrimeira, l.sac.soma, l.sac.em5].flatMap(
            (r) => [r.min, r.max],
          ),
        ),
      ],
      percentuais: [
        p.taxaAm.min,
        p.taxaAm.max,
        IPCA_DO_EXEMPLO,
        cfg.comprometimentoRendaPct,
        cfg.despesasPct,
        ...[...linhas, ...fixas].flatMap((l) => [l.cetAm.min, l.cetAm.max].map((v) => Math.round(v * 100) / 100)),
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
  // O contato do cônjuge pode ter vindo da simulação: não é documento recebido.
  const ok = d.itens.filter((i) => i.ok && !i.dispensado && !i.dado);
  const comPendencia = d.itens.filter((i) => !i.ok && i.pendencia && !i.dado);
  const contato = d.contatoFalta;
  return [
    "# Documentos",
    `- Link para enviar: ${linkEnviado ? "JÁ ENVIADO nesta conversa ou antes" : "ainda não enviado"}`,
    `- Já recebidos: ${ok.length ? nomes(ok) : "nenhum"}`,
    `- Faltam: ${d.faltando.length ? nomes(d.faltando) : "nada, a documentação para começar está completa"}`,
    ...comPendencia.map((i) => `- ${i.rotulo}: chegou, mas ${i.pendencia}`),
    ...(contato
      ? [`- ${contato.rotulo}: ${contato.pendencia ?? "falta"}. Ele escreve aqui mesmo. Ao solicitar, diga que é só para o cadastro: ${contato.sossego}.`]
      : []),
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
  /** O áudio que explica a Credios entra nesta resposta? */
  audio: DecisaoAudio;
  /** Com o que chegou nesta mensagem, a documentação ficou completa. */
  completou: boolean;
  /** Perguntas que esperam o consultor. */
  emAberto: string[];
}): Promise<Contexto> {
  const { lead } = p;
  const [cfg, heloisa, reuniao] = await Promise.all([
    configDaConversa(lead.id),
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
    "# Cliente e solicitação",
    ...[
      dado("Nome", lead.nome),
      dado("Cidade", [lead.cidade, lead.estado].filter(Boolean).join("/")),
      dado("Estado civil", lead.estadoCivil),
      dado("Ocupação", lead.ocupacao),
      dado("Quem pede", lead.tipoPessoa),
      dado("Crédito desejado", credito ? reais(credito) : null),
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
      ? "# O que ele ainda não sabe (conte quando responder ao que ele disser; não é uma lista para cumprir)"
      : "# Ele ainda não ouviu isto. Conte só se o assunto aparecer",
    ...(porDizer.length ? porDizer.map((x) => `- ${x}`) : ["- nada: já ouviu tudo. Não repita."]),
    "",
    blocoDocumentos(p.documentos, p.linkEnviado, p.chegaram),
    ...(p.completou
      ? [
          "- A documentação ficou completa AGORA, com o que ele acabou de mandar. Diga que chegou tudo e agradeça, e conte em uma ou duas frases o que vem depois: você confere, leva a solicitação às instituições que combinam com ele, a resposta costuma vir em uns 7 dias e você avisa por aqui. Se ele perguntou algo, responda também.",
          ...(p.documentos.contatoFalta
            ? [`- Dos documentos não falta nada. Para o cadastro nos bancos, peça ${contatoEmPalavras(p.documentos.contatoFalta)}, e diga que é só para isso.`]
            : []),
        ]
      : []),
    "",
    ...(p.emAberto.length
      ? [
          "# Em aberto: você já disse que ia confirmar, e o consultor ainda não respondeu",
          ...p.emAberto.map((x) => `- ${x}`),
          "Não prometa de novo. Se ele cobrar, diga que ainda está vendo.",
          "",
        ]
      : []),
    ...(p.audio === "nao" ? [] : [blocoAudio(p.audio), ""]),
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
        AVALIACAO_MEDIA,
        VOLUME_CREDIOS, // "mais de R$ 150 milhões em crédito", dito a quem pergunta quem é a Credios
        ...(tabela?.numeros.reais ?? []),
        ...valoresEmReais(daConversa),
      ],
      percentuais: [
        LTV_MAX * 100,
        100,
        cfg.pos.taxaMinAm,
        cfg.pos.taxaMaxAm,
        ...IOF_CITAVEL,
        TAXA_FIXA_AM.min,
        TAXA_FIXA_AM.media,
        ...(tabela?.numeros.percentuais ?? []),
        ...percentuais(nossa),
      ],
      percentuaisDeFora: percentuais(daConversa),
      nossos: [nossa],
    },
  };
}
