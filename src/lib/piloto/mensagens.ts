// O que a Heloísa (o sistema) escreve no piloto de atendimento por IA. Os
// textos com data e link são daqui, nunca da IA. Puro: tests/piloto-ia.test.ts.
//
// Os modelos `documentos_lembrete_*` e `andamento_pedido` estão cadastrados na
// Meta com o MESMO texto: mudou aqui, cadastre um modelo novo lá.

import { avisoDoContato, type StatusItem } from "@/lib/documentos/essenciais";
import type { Novidade } from "@/lib/piloto/andamento";
import { doMaisFacil } from "@/lib/portal/ajuda";
import type { PontoDaCredios } from "@/lib/whatsapp/base-credios";

const ola = (nome: string) => `Oi${nome ? `, ${nome}` : ""}!`;

/** "a, b e c" */
export function juntar(itens: string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/** Nome do documento no meio da frase ("Seu RG ou CNH" → "seu RG ou CNH"). */
const noMeio = (rotulo: string) =>
  /^(RG|CNH|IPTU|INSS)\b/.test(rotulo) ? rotulo : rotulo.charAt(0).toLowerCase() + rotulo.slice(1);

/** "a matrícula do imóvel", "os seus extratos", "o seu RG ou CNH" */
const comArtigoDoDoc = (rotulo: string) =>
  `${
    /^fotos/i.test(rotulo) ? "as" : /^(seus|extratos|\d)/i.test(rotulo) ? "os" : /^(matr|capa|declara|quita|certid|carteira)/i.test(rotulo) ? "a" : "o"
  } ${noMeio(rotulo)}`;

/**
 * Os que faltam, numa linha só (a Meta não aceita quebra de linha na variável).
 * Lista cortada ainda cita a matrícula: é a que mais demora, e ele precisa saber.
 */
export function resumoFaltando(itens: Pick<StatusItem, "rotulo" | "dado">[], max = 3): string {
  const nomes = itens.map((i) => `${noMeio(i.rotulo)}${i.dado ? " (só para o cadastro, ninguém entra em contato)" : ""}`);
  if (nomes.length <= max) return juntar(nomes);
  const mais = (n: number) => `mais ${n} ${n === 1 ? "item" : "itens"}`;
  const escondida = nomes.slice(max).find((n) => /^matr[ií]cula/i.test(n));
  if (!escondida || max < 2) return `${nomes.slice(0, max).join(", ")} e ${mais(nomes.length - max)}`;
  return `${nomes.slice(0, max - 1).join(", ")}, ${mais(nomes.length - max)} e ${escondida}`;
}

// ── Explicação da operação ───────────────────────────────────────────────────

/**
 * Em que pé está o envio quando a explicação sai: `comecar` = ainda não falamos
 * disso; `junto` = o link ou a lista vai nesta mesma mensagem; `pedido` = já
 * tem o link ou a lista, e nada chegou; `andamento` = já mandou algum;
 * `completo` = chegou tudo.
 */
export type EnvioNaExplicacao = "comecar" | "junto" | "pedido" | "andamento" | "completo";

/**
 * Depois da qualificação: o que muda daqui para a frente. Quem escreve é a IA,
 * com o que ele acabou de dizer (heloisa.ts, `seguir`); este texto é a reserva,
 * para quando ela falhar. Era um resumo com títulos em negrito, igual para
 * todos, e era a parte da conversa que mais parecia robô (simulações de
 * 29/12/2026).
 */
export function msgExplicacao(p: {
  envio: EnvioNaExplicacao;
  /** Quem confere e envia ("o Rodrigo"). */
  quem?: string | null;
  /** Resposta da Heloísa ao que ele perguntou por último: vem antes. */
  resposta?: string;
  /** O que ele já ouviu da Credios nesta conversa. */
  jaOuviu?: Set<PontoDaCredios>;
}): string {
  const ouviu = p.jaOuviu ?? new Set<PontoDaCredios>();
  const quem = p.quem ? `${p.quem}, da nossa equipe,` : "um consultor da nossa equipe";
  const porQue = [
    !ouviu.has("parceiros") &&
      "A gente leva o seu caso às instituições que combinam com ele, entre mais de 30, e você escolhe entre as propostas.",
    !ouviu.has("sem_custo") && "Você não paga nada à Credios: quem nos remunera é a instituição que fecha a operação.",
    !ouviu.has("sem_compromisso") && "E pode continuar procurando por conta própria, sem contrato com a gente.",
  ]
    .filter(Boolean)
    .join(" ");
  const caminho = `${
    p.envio === "completo" ? "Agora" : "O próximo passo são os documentos. Com eles aqui,"
  } ${quem} confere tudo e leva a sua solicitação às instituições${
    ouviu.has("caminho") ? "" : ", e a aprovação sai em uns 7 dias corridos, em média"
  }.${p.envio === "completo" ? " Eu te aviso por aqui a cada passo." : ""}`;
  return [p.resposta || null, porQue || null, caminho, p.envio === "comecar" ? "Posso te mandar o link?" : null]
    .filter(Boolean)
    .join("\n\n");
}

/** Pediu uma pessoa: horários para conversar com o consultor. */
export function msgPessoaComHorarios(p: { nome: string; quem: string; horarios: string[]; hoje?: boolean; resposta?: string }): string {
  const Quem = p.quem.charAt(0).toUpperCase() + p.quem.slice(1);
  return [
    p.resposta || null,
    `${p.resposta ? "" : `Claro${p.nome ? `, ${p.nome}` : ""}! `}${Quem} pode conversar com você por vídeo ou telefone, uns 15 minutos. ${p.hoje === false ? "Hoje ele não tem horário livre; os próximos são:" : "Tem estes horários:"}`,
    p.horarios.map((h) => `• ${h}`).join("\n"),
    "Qual fica melhor? Se preferir por mensagem, é só me dizer.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ── Conferência dos documentos ───────────────────────────────────────────────

/** O problema de um arquivo, dito ao cliente. */
export function problemaEmPalavras(pendencia: string): string {
  if (/tem senha/.test(pendencia)) return "o arquivo tem senha. Pode mandar sem a senha, ou uma foto de cada página?";
  if (/ler o arquivo/.test(pendencia)) return "não deu para ler. Pode mandar de novo, com boa luz e a folha inteira?";
  const outro = /^parece ser outro documento: (.+)$/.exec(pendencia)?.[1];
  if (outro === "a escritura do imóvel") {
    return "o que chegou foi a escritura, que é outro documento. A matrícula é emitida pelo Cartório de Registro de Imóveis, em geral pela internet, e pode ficar por último.";
  }
  if (outro) return `o que chegou parece ser ${outro}.`;
  const pessoa = /^parece estar em nome de (.+)$/.exec(pendencia)?.[1];
  if (pessoa) return `o que chegou está em nome de ${pessoa}. Se foi engano, pode mandar o certo?`;
  return `${pendencia}.`;
}

const SEM_LUGAR = {
  senha: problemaEmPalavras("tem senha"),
  ilegivel: problemaEmPalavras("não consegui ler o arquivo"),
  nao_reconhecido: "não reconheci como um documento da lista. Ficou guardado para o consultor ver.",
};

/**
 * Retorno da conferência: o que chegou, o que precisa vir de novo e o que
 * falta. Uma mensagem só, depois que o cliente para de enviar.
 */
export function msgConferencia(p: {
  nome: string;
  itens: Pick<StatusItem, "key" | "rotulo" | "ok" | "pendencia" | "dispensado" | "dado" | "sossego">[];
  /** Ele já recebeu ou usou o link? Quem só mandou pela conversa não conhece link nenhum. */
  temLink: boolean;
  /** Mandados de uma vez pela página, e a leitura não achou o documento deles. */
  semLugar?: { nome: string; motivo: "senha" | "ilegivel" | "nao_reconhecido" }[];
}): string {
  // O contato pode ter vindo da simulação: "recebi" é para o que ele mandou.
  const ok = p.itens.filter((i) => i.ok && !i.dispensado && !i.dado);
  const refazer = p.itens.filter((i) => !i.ok && i.pendencia);
  // Na mesma ordem da página: do mais fácil de achar ao mais demorado.
  const faltam = doMaisFacil(p.itens.filter((i) => !i.ok && !i.pendencia));
  const partes = [
    ok.length
      ? `Recebi ${juntar(ok.map((i) => comArtigoDoDoc(i.rotulo)))}. Obrigada${p.nome ? `, ${p.nome}` : ""}!`
      : `Recebi o que você mandou${p.nome ? `, ${p.nome}` : ""}. Obrigada!`,
  ];
  const detalhes = [
    ...refazer.map((i) => `${i.rotulo}: ${problemaEmPalavras(i.pendencia!)}`),
    ...(p.semLugar ?? []).slice(0, 5).map((a) => `Arquivo “${a.nome.slice(0, 60)}”: ${SEM_LUGAR[a.motivo]}`),
  ];
  if (detalhes.length === 1) partes.push(detalhes[0]!);
  else if (detalhes.length) partes.push(["Preciso de uma ajuda com estes:", ...detalhes.map((d) => `• ${d}`)].join("\n"));
  if (faltam.length && faltam.length <= 2) {
    partes.push(`Agora ${faltam.length === 1 ? "falta" : "faltam"} só ${juntar(faltam.map((i) => comArtigoDoDoc(i.rotulo)))}.`);
  } else if (faltam.length) {
    partes.push(["Ainda falta:", ...faltam.map((i) => `• ${i.rotulo}`)].join("\n"));
    // Quem só mandou pela conversa não conhece link nenhum.
    partes.push(`Pode mandar ${p.temLink ? "pelo link ou por aqui" : "por aqui mesmo"}, quando der. Se algum for difícil de achar, me diz qual.`);
  }
  const aviso = avisoDoContato(p.itens);
  if (aviso) partes.push(aviso);
  return partes.join("\n\n");
}

/** "o telefone e o e-mail do cônjuge", ou só o que ainda não veio. */
export function contatoEmPalavras(i: Pick<StatusItem, "rotulo" | "pendencia">): string {
  const deQuem = i.rotulo.replace(/^Telefone e e-mail /, "").replace(/^do cônjuge$/, "do seu cônjuge");
  if (i.pendencia === "falta o e-mail") return `o e-mail ${deQuem}`;
  if (i.pendencia === "falta o telefone") return `o telefone ${deQuem}`;
  return `o telefone e o e-mail ${deQuem}`;
}

/** Documentação completa: o que acontece agora e onde acompanhar. */
export function msgDocumentosCompletos(p: {
  nome: string;
  quem: string | null;
  url: string | null;
  dentroDoHorario: boolean;
  /** Ainda no meio das perguntas: dizer "é com o consultor" e perguntar de novo confundia. */
  faltaConversa?: boolean;
  /** O telefone ou o e-mail do cônjuge ainda não veio. */
  contatoFalta?: Pick<StatusItem, "rotulo" | "pendencia" | "sossego"> | null;
}): string {
  const quem = p.quem ? p.quem.charAt(0).toUpperCase() + p.quem.slice(1) : "O consultor";
  const chegou = `${p.contatoFalta ? "Chegaram os seus documentos" : "Chegou tudo"}${p.nome ? `, ${p.nome}` : ""}! 🙂`;
  if (p.faltaConversa) return `${chegou} Para a sua solicitação ir aos bancos, falta só a gente terminar a conversa por aqui.`;
  if (p.contatoFalta) {
    return [
      `${chegou} ${quem} confere${p.dentroDoHorario ? "" : " no próximo dia útil"} e leva a sua solicitação aos bancos.`,
      `Para o cadastro lá, falta só ${contatoEmPalavras(p.contatoFalta)}. Pode escrever aqui mesmo. É só para isso: ${p.contatoFalta.sossego}.`,
      p.url ? `Dá para acompanhar por este link:\n${p.url}` : null,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  return [
    `${chegou} ${quem} confere${p.dentroDoHorario ? "" : " no próximo dia útil"} e leva a sua solicitação aos bancos. Te aviso aqui quando ela for enviada e quando chegar uma proposta.`,
    p.url ? `Dá para acompanhar por este link:\n${p.url}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ── Lembretes ────────────────────────────────────────────────────────────────

export const MODELO_LEMBRETE = {
  1: "documentos_lembrete_1",
  2: "documentos_lembrete_2",
  3: "documentos_lembrete_3",
} as const;

export function textoLembreteDocumentos(modelo: 1 | 2 | 3, vars: { nome: string; faltando: string }): string {
  switch (modelo) {
    case 1:
      return `${ola(vars.nome)} Aqui é a Heloísa, assistente virtual da Credios. O seu link para enviar os documentos continua aberto, com a lista pronta para o seu caso. Dá para começar só com o RG ou a CNH, pelo celular mesmo. Se precisar de ajuda com algum documento, é só responder por aqui.`;
    case 2:
      return `${ola(vars.nome)} Aqui é a Heloísa, da Credios. Para a análise do seu pedido começar, ainda falta: ${vars.faltando}. Você reúne os documentos uma vez só, e eles servem para todos os bancos parceiros. Se algum estiver difícil de encontrar, me diga qual que eu explico.`;
    case 3:
      return `${ola(vars.nome)} Aqui é a Heloísa, da Credios. Esta é a minha última mensagem sobre os documentos do seu pedido, para não incomodar. O seu link continua aberto se quiser retomar. E, se preferir falar com uma pessoa da equipe, é só responder por aqui.`;
  }
}

/** Variáveis do modelo na ordem cadastrada na Meta. */
export function variaveisLembreteDocumentos(modelo: 1 | 2 | 3, vars: { nome: string; faltando: string }): string[] {
  const nome = vars.nome || "tudo bem";
  return modelo === 2 ? [nome, vars.faltando] : [nome];
}

// ── Andamento nos bancos ─────────────────────────────────────────────────────

export const MODELO_ANDAMENTO = "andamento_pedido";

const NO_FEMININO = /^(creditas|cashme|galleria|pontte|caixa)\b/i;
const comArtigoDoBanco = (prep: "d" | "n") => (banco: string) => `${prep}${NO_FEMININO.test(banco) ? "a" : "o"} ${banco}`;

/** "a sua solicitação foi enviada para análise no Inter e na Creditas" */
export function fraseNovidade(novidades: Novidade[], quem: string | null): string {
  const dos = (fato: Novidade["fato"]) => [...new Set(novidades.filter((n) => n.fato === fato).map((n) => n.banco))];
  const enviados = dos("enviado");
  const propostas = dos("proposta");
  const partes: string[] = [];
  if (propostas.length) {
    partes.push(
      `${propostas.length === 1 ? "chegou uma proposta" : "chegaram propostas"} ${juntar(propostas.map(comArtigoDoBanco("d")))}, e ${quem ?? "o consultor"} vai te apresentar as condições`,
    );
  }
  if (enviados.length) partes.push(`a sua solicitação foi enviada para análise ${juntar(enviados.map(comArtigoDoBanco("n")))}`);
  return partes.join(". Além disso, ");
}

export function textoAndamento(vars: { nome: string; novidade: string }): string {
  return `${ola(vars.nome)} Aqui é a Heloísa, da Credios, com uma novidade do seu pedido de crédito: ${vars.novidade}. Você acompanha cada etapa pelo seu link.`;
}
