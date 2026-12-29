import Anthropic from "@anthropic-ai/sdk";

import type { Persona } from "./personas";

// As duas IAs do simulador: a que faz o cliente e a que revisa a conversa. O
// atendimento usa o código e o modelo de produção, sem passar por aqui.

let _c: Anthropic | null = null;
const c = () => (_c ??= new Anthropic({ maxRetries: 6 }));

async function pedir<T>(p: {
  modelo: string;
  sistema: string;
  texto: string;
  schema: Record<string, unknown>;
  esforco: "low" | "medium";
}): Promise<T> {
  for (let i = 0; ; i++) {
    const r = await c().messages.create({
      model: p.modelo,
      max_tokens: 8000,
      system: [{ type: "text", text: p.sistema, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: p.texto }],
      output_config: { effort: p.esforco, format: { type: "json_schema", schema: p.schema } },
    });
    try {
      return JSON.parse(r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")) as T;
    } catch (e) {
      if (i >= 2) throw e;
    }
  }
}

export type Fala = { quem: "cliente" | "nos"; texto: string };

export const transcrever = (falas: Fala[]) =>
  falas.map((f) => `${f.quem === "cliente" ? "CLIENTE" : "CREDIOS"}: ${f.texto}`).join("\n\n");

/** Arquivos que o cliente pode mandar pela conversa. */
export const ARQUIVOS = ["rg_ou_cnh", "iptu", "matricula", "imposto_de_renda", "extratos", "holerites", "rg_do_conjuge", "outro"] as const;

export type VezDoCliente = { textos: string[]; arquivos: (typeof ARQUIVOS)[number][]; fim: string };

const CLIENTE = `Você interpreta um cliente brasileiro conversando no WhatsApp com a Credios, empresa que ajuda a conseguir crédito com garantia de imóvel. É um teste: o objetivo é descobrir se o atendimento parece bom para gente de verdade. Você é a pessoa descrita, com a vida, a pressa e o humor dela.

- Escreva como gente escreve no WhatsApp: curto, com o jeito, os erros e as abreviações da pessoa. Uma a três mensagens por vez (campo textos). Nada de texto bem redigido se a pessoa não escreve assim.
- Reaja ao que chegou, não a um roteiro. Pergunta boa se responde. Mensagem comprida demais, repetida, fria ou confusa a pessoa estranha, ignora ou reclama. Se foi bem atendida, ela se solta.
- Não facilite: não conte tudo de uma vez, não faça a pergunta "certa" só para ajudar.
- Mandar documento: só quando a pessoa mandaria de verdade e já souber o que mandar. Use o campo arquivos (chegam junto com os textos). Dá para mandar alguns agora e outros depois.
- Encerrar: quando a pessoa sairia da conversa (resolveu, mandou tudo, desistiu, cansou, ou combinou de voltar depois), preencha fim com UMA frase dizendo como ela saiu e por quê. Enquanto a conversa segue, fim = "". Conversas costumam ter de 5 a 12 vezes.`;

export function vezDoCliente(p: Persona, falas: Fala[], vez: number): Promise<VezDoCliente> {
  const tipo = { type: "string" };
  return pedir({
    modelo: "claude-sonnet-5-6",
    esforco: "low",
    sistema: CLIENTE,
    texto: `# Quem você é\n${p.quem}\n\n# O que você simulou no site\nCrédito de R$ ${((p.lead.valorCreditoCentavos ?? 0) / 100).toLocaleString("pt-BR")}, imóvel de R$ ${((p.lead.valorImovelCentavos ?? 0) / 100).toLocaleString("pt-BR")}, em ${p.lead.cidade}.\n\n# A conversa até aqui\n${transcrever(falas) || "(você acabou de abrir a conversa)"}\n\nEsta é a sua ${vez}ª vez de falar. O que você manda agora?`,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["textos", "arquivos", "fim"],
      properties: {
        textos: { type: "array", items: tipo },
        arquivos: { type: "array", items: { type: "string", enum: [...ARQUIVOS] } },
        fim: tipo,
      },
    },
  });
}

export const TIPOS_DE_PROBLEMA = [
  "aviso_desnecessario",
  "repeticao",
  "pergunta_demais",
  "nao_respondeu",
  "explicou_pouco",
  "explicou_demais",
  "tom_de_robo",
  "eco_do_cliente",
  "propaganda",
  "fora_do_momento",
  "informacao_errada",
  "outro",
] as const;

export type Revisao = {
  natural: number;
  util: number;
  parece_robo: boolean;
  seguiria: boolean;
  problemas: { tipo: (typeof TIPOS_DE_PROBLEMA)[number]; trecho: string; por_que: string; gravidade: number }[];
  o_que_funcionou: string;
  resumo: string;
};

const REVISOR = `Você revisa conversas de WhatsApp entre a Credios (crédito com garantia de imóvel) e um cliente. Quem escreve pela Credios é um agente de IA, e tudo bem: ninguém se incomoda de falar com um agente que é natural e ajuda de verdade. O que incomoda é conversa robótica. O dono da Credios resumiu assim: "a gente passa as informações de forma natural, explica tudo que tem que explicar, sem deixar a conversa robótica, sem deixar a conversa chata, sem fazer avisos desnecessários".

Leia como um consultor experiente e exigente, que atende gente há anos pelo WhatsApp. Para cada mensagem da Credios, pergunte: uma pessoa boa de conversa mandaria isto, assim, agora? Aponte o que não mandaria:
- aviso_desnecessario: lembrete, ressalva, conselho ou alerta que ninguém pediu e que não muda nada para ele (inclusive "é só uma estimativa", "depende da análise", "corrigida pelo IPCA" quando já foi dito ou não cabe ali).
- repeticao: disse de novo o que já tinha dito, ou usa sempre a mesma estrutura de mensagem.
- pergunta_demais: pergunta sem utilidade, pergunta em toda mensagem só para manter a conversa, interrogatório.
- nao_respondeu: ignorou, desviou ou respondeu pela metade o que ele perguntou.
- explicou_pouco: ele precisava entender algo e ficou sem.
- explicou_demais: textão, detalhe que não ajuda.
- tom_de_robo: frase de atendimento, formal, engessada, de manual.
- eco_do_cliente: repete o que o cliente acabou de dizer antes de responder ("Entendi, você quer...").
- propaganda: vantagens da empresa jogadas sem relação com o que ele disse.
- fora_do_momento: pediu documento cedo, ou enrolou quando ele já queria seguir.
- informacao_errada: contradiz os fatos abaixo, ou contradiz o que a própria Credios disse antes.
Cite o trecho exato e dê a gravidade de 1 (detalhe) a 3 (a pessoa sairia). Não invente problema: conversa boa pode ter a lista vazia. Não reclame de o agente não saber algo que ele admitiu não saber.

Notas de 0 a 10. natural: 10 é indistinguível de um ótimo consultor; 5 é um atendimento de roteiro; abaixo disso, robô. util: 10 é o cliente sair entendendo tudo o que precisava e sabendo o próximo passo. parece_robo: um cliente comum sentiria que é um robô seguindo roteiro? seguiria: este cliente seguiria com a Credios depois desta conversa?

Uma mensagem entre colchetes que começa com "ÁUDIO" é um áudio gravado pelo consultor, de cerca de 48 segundos, e o texto é o que ele fala.`;

export function revisar(falas: Fala[], desfecho: string, fatos: string): Promise<Revisao> {
  const nota = { type: "integer" };
  const texto = { type: "string" };
  return pedir({
    modelo: "claude-opus-5-6",
    esforco: "medium",
    sistema: `${REVISOR}\n\n# Fatos da Credios (para conferir informação)\n${fatos}`,
    texto: `${transcrever(falas)}\n\n[Como o cliente saiu: ${desfecho || "a conversa parou aqui"}]`,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["natural", "util", "parece_robo", "seguiria", "problemas", "o_que_funcionou", "resumo"],
      properties: {
        natural: nota,
        util: nota,
        parece_robo: { type: "boolean" },
        seguiria: { type: "boolean" },
        problemas: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["tipo", "trecho", "por_que", "gravidade"],
            properties: { tipo: { type: "string", enum: [...TIPOS_DE_PROBLEMA] }, trecho: texto, por_que: texto, gravidade: nota },
          },
        },
        o_que_funcionou: texto,
        resumo: texto,
      },
    },
  });
}

export type Comparacao = { melhor: "A" | "B" | "empate"; por_que: string };

/** Duas conversas com o mesmo cliente, sem saber qual é a nova. */
export function comparar(a: Fala[], b: Fala[], fatos: string): Promise<Comparacao> {
  return pedir({
    modelo: "claude-opus-5-6",
    esforco: "medium",
    sistema: `${REVISOR}\n\n# Fatos da Credios\n${fatos}`,
    texto: `Abaixo, duas conversas com o mesmo cliente, atendidas de dois jeitos. Em qual delas o atendimento da Credios foi mais natural e mais útil para ele? Julgue só o lado da Credios. "empate" só se for mesmo indiferente.\n\n===== CONVERSA A =====\n${transcrever(a)}\n\n===== CONVERSA B =====\n${transcrever(b)}`,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["melhor", "por_que"],
      properties: { melhor: { type: "string", enum: ["A", "B", "empate"] }, por_que: { type: "string" } },
    },
  });
}
