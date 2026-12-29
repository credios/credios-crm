// Em que pé está o atendimento, e o que isso muda na conversa. Vale para o
// assistente do número do consultor e para a Heloísa do atendimento por IA.
// Puro, testado em tests/momento-atendimento.test.ts.
//
// Origem (owner, 28/12/2026): o assistente tratava como cliente novo quem já
// tinha mandado 43 arquivos e estava com o pedido em dois bancos. Ninguém dizia
// a ele a etapa, e o roteiro era um só: conhecer o caso e conquistar.

export type Momento = "conhecendo" | "documentos" | "analise";

const JA_FOI_AOS_BANCOS = new Set(["documentacao_enviada", "em_negociacao"]);

/** O pedido já saiu daqui: o que falta não é mais documento. */
export function jaFoiAosBancos(p: { status: string; bancos: number }): boolean {
  return p.bancos > 0 || JA_FOI_AOS_BANCOS.has(p.status);
}

/** Sai do que está no CRM, nunca da leitura da IA. */
export function momentoDoAtendimento(p: {
  status: string;
  /** Instituições na ficha do lead ("Bancos e propostas"). */
  bancos: number;
  algumDocumento: boolean;
  documentosCompletos: boolean;
}): Momento {
  if (p.documentosCompletos || jaFoiAosBancos(p)) return "analise";
  return p.algumDocumento ? "documentos" : "conhecendo";
}

/** O bloco do contexto que diz à IA qual é o trabalho dela agora. */
export function blocoMomento(momento: Momento, bancos: number): string {
  if (momento === "conhecendo") {
    return `# Em que pé está: CONHECENDO
- Ele ainda decide se confia e se quer seguir. O seu trabalho: responder bem, entender o que ele precisa e mostrar como a Credios ajuda no caso dele.`;
  }
  const comum = `- Ele já decidiu seguir. Não há mais o que descobrir sobre ele nem do que convencer: o que a instituição precisa saber do trabalho e da renda sai dos documentos.
- Não pergunte nada sobre ele, o trabalho, o negócio ou o uso do dinheiro. Só cabe pergunta sobre um documento ou sobre o que este contexto mandar perguntar.`;
  if (momento === "documentos") {
    return `# Em que pé está: ELE ESTÁ MANDANDO OS DOCUMENTOS
${comum}
- O seu trabalho agora: receber o que falta. Responda o que ele perguntou ou diga o que chegou e o que falta, e pare aí.`;
  }
  return `# Em que pé está: ${
    bancos > 0
      ? `A SOLICITAÇÃO JÁ FOI ENVIADA a ${bancos === 1 ? "uma instituição" : `${bancos} instituições`}`
      : "OS DOCUMENTOS JÁ FORAM ENTREGUES e o consultor cuida do envio"
  }
${comum}
- O seu trabalho agora: pedir o que ainda falta, se faltar, e responder o que ele perguntar. Sem nada faltando, a resposta termina sem pergunta.
- Andamento, só se ele perguntar: conte em que pé está, em uma frase. Resultado, valor, taxa dele ou para quais instituições foi: é com o consultor.`;
}

const normalizar = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
const frases = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);

const RE_DETALHE =
  /\bnotas? fiscal|\bnotas? fiscais|\bemite nota|\bclientes? (fixos?|certos?|diferentes?)|\bredes? socia|\binstagram\b|\bfacebook\b|\bfatura(mento|r|s)?\b(?! do cartao)|\bquanto (voce |vc )?(ganha|tira) (por|ao|no|com)\b|\bha quanto tempo (voce |vc )?(ja )?(trabalha|atua|atende|faz isso|esta n[oa] (ramo|area))|\bcomo (voce |vc )?(divulga|consegue (os )?clientes)\b|\bsua rotina\b/;
const RE_AVISO =
  /\b(toma|tome|tenha|tem que ter) (so )?(um )?(pouco de )?cuidado\b|\bnao (conte|conta) com (ess[ea]|o|a) (dinheiro|valor|credito|quantia)|\b(ainda|continua|segue) (esta |ta )?em analise\b|\bainda nao (esta|ta|foi|e|ha) (nada )?(aprovad|garantid|liberad|certo)/;
/** Lembrar da garantia, do risco ou de a parcela caber no mês (owner, 28/12/2026). */
const RE_LEMBRA_GARANTIA =
  /\b(retoma|retomar|retomado|retomada|retoma-l[oa]|leilao)\b|\b(perder?|tomar?|ficar com) (o |a |seu |sua )*(imovel|casa|apartamento|bem)\b|\b(parcelas?|prestac(ao|oes)) (deixar(em)? de|nao for(em)?|atrasar)|\bdeixar de pagar\b|\b(imovel|casa|apartamento)\b[^.!?]{0,20}\bfica(ra)? (em|como) garantia\b[^.!?]{0,40}\bcontinua\b/;
const RE_CONSELHO = /\bcom folga\b|\b(parcela|prestacao)\b[^.!?]{0,30}\b(cabe|caiba|caber)\b[^.!?]{0,25}\b(mes|orcamento|bolso|renda)\b/;
const RE_PREAMBULO =
  /\b(um|outro) (ponto|detalhe) importante\b|\be (importante|bom) (lembrar|saber|destacar|ressaltar|frisar)\b|\bvale (lembrar|ressaltar|destacar|reforcar)\b|\bso (para|pra) (lembrar|reforcar)\b/;
/** Narrar a conversa: "já anotei", "obrigada por confirmar", "fica registrado" (29/12/2026). */
const RE_NARRA =
  /\b(ja )?(anotei|registrei)\b|\b(esta|ta|fica|ficou|deixei) (tudo |isso |aqui )*(anotad|registrad)[oa]\b|(^|[.!,] )anotad[oa]\b|\bobrigad[oa] (por (confirmar|compartilhar|me contar|informar|responder|explicar)|pel[ao]s? (confirmac|informac|respost))/;
/** Acima disto é textão no WhatsApp (a tabela de parcelas não conta). */
const TEXTAO = 650;
const RE_PERGUNTOU_DA_GARANTIA =
  /\bgarantia\b|\bperd(er|e|o|ia|em)\b|\batras|\bretom|\bleil|\brisco|\b(tomar?|tomam|ficar? com) (o |a |meu |minha )*(imovel|casa|ape|apartamento)\b|\bnao (conseguir|consigo|puder|pagar)\b|\bdeixar de pagar\b|\binadimpl|\bmedo\b|\balienac|\bhipotec|\bcomo (e que )?(funciona|isso funciona)\b/;
/** Ele tocou no assunto: aí a resposta sobre a análise não é aviso. */
const RE_PERGUNTOU_DA_ANALISE =
  /\b(aprov|garanti|liber|libera|analise|andamento|novidade|retorno|resposta|resultado|proposta)|\b(ja )?(saiu|deu certo|caiu|cai|sai)\b|\bquando\b|\bquanto tempo\b|\bem que pe\b/;
const RE_SOBRE_DOCUMENTO =
  /\b(document|arquivo|foto|pdf|certid|matricula|iptu|extrato|declara|recibo|holerite|contracheque|comprovante|rg\b|cnh|imposto|autorizac|assin|conta gov|gov\.br|link|pagina|legivel|manda|envia|uniao estavel|casad|solteir|divorciad|viuv|conjuge|companheir|estado civil)/;

/**
 * Perguntou demais ou avisou o óbvio? Devolve a correção para a IA reescrever
 * uma vez (não barra: na segunda, vale o que ela escrever).
 */
export function excessoNaResposta(resposta: string, doCliente: string, momento?: Momento | null): string | null {
  const perguntas = frases(resposta).filter((f) => f.includes("?"));
  if (perguntas.some((f) => RE_DETALHE.test(normalizar(f)))) {
    return "Você pediu detalhe do trabalho ou do negócio dele. Isso sai dos documentos. Reescreva sem essa pergunta e sem trocar por outra parecida; se não faltar nada para o próximo passo, termine sem pergunta. (Só mantenha se a orientação do consultor pedir exatamente essa pergunta.)";
  }
  if (momento && momento !== "conhecendo" && perguntas.some((f) => !RE_SOBRE_DOCUMENTO.test(normalizar(f)))) {
    return "Nesta etapa não se pergunta mais nada sobre ele, o trabalho ou a solicitação. Reescreva sem a pergunta: responda o que ele disse e, se faltar documento, diga qual.";
  }
  if (RE_AVISO.test(normalizar(resposta)) && !RE_PERGUNTOU_DA_ANALISE.test(normalizar(doCliente))) {
    return "Você deu um aviso óbvio que ele não pediu (que está em análise, que não está garantido, para tomar cuidado). Reescreva sem o aviso.";
  }
  if (RE_NARRA.test(normalizar(resposta))) {
    return "Você narrou a conversa (disse que anotou ou registrou, ou agradeceu a resposta dele). Ninguém fala assim. Reescreva indo direto ao que interessa.";
  }
  if (resposta.split("\n").filter((l) => !/^\d+ meses: /.test(l)).join("\n").length > TEXTAO) {
    return "Ficou comprido demais para WhatsApp. Deixe só a resposta ao que ele perguntou, em até 450 letras.";
  }
  const afirma = normalizar(frases(resposta).filter((f) => !f.includes("?")).join(" "));
  if (
    RE_PREAMBULO.test(afirma) ||
    ((RE_LEMBRA_GARANTIA.test(afirma) || RE_CONSELHO.test(afirma)) && !RE_PERGUNTOU_DA_GARANTIA.test(normalizar(doCliente)))
  ) {
    return "Você deu um aviso ou conselho que ele não pediu (imóvel em garantia, risco de perder, parcela que caiba no mês, \"um ponto importante\"). Ele já sabe disso, e soa como robô. Reescreva só com a resposta ao que ele disse, sem o aviso e sem outro no lugar.";
  }
  return null;
}

const RE_ACHOU_CARO =
  /\bjuros?\b|\bipca\b|\btaxas?\b|\bcar(o|a|os|as|issim[oa])\b|\bsalgad|\babusiv|\bexorbitant|\babsurd|\bparcelas? (alta|pesad|puxad)|\bpagar (quase|mais de|o dobro|o triplo)\b/;
const RE_ENCERROU =
  /\b(fechei|fechamos|contratei|consegui|resolvi)\b[^.!?]{0,25}\b(com|em|no|na|pel[oa]|outr[oa])\b|\bnao (quero|tenho|preciso) mais\b|\bnao tenho (mais )?interesse\b|\b(pode )?(cancela|cancelar|desconsidera|desconsiderar|encerrar)\b|\bja resolvi\b|\bdesisti\b/;

/** Só achou caro? Reclamar do preço não encerra a conversa (caso de 28/12/2026). */
export function soAchouCaro(doCliente: string): boolean {
  const t = normalizar(doCliente);
  return RE_ACHOU_CARO.test(t) && !RE_ENCERROU.test(t);
}

export const CORRECAO_ACHOU_CARO =
  "Ele achou caro, e isso é objeção, não desistência nem reclamação do atendimento. Se você ainda não respondeu a essa objeção na conversa, responda agora, como em \"Achou os juros altos\", e siga. Só mantenha a parada se ele já ouviu essa resposta e recusou de novo.";
