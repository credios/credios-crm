// Catálogo das mensagens prontas (plano de 25/12/2026): em que SITUAÇÃO cada
// uma entra, quando usar e a dica de uso. O TEXTO mora no banco
// (`mensagens_template`, editável em Configurações → Mensagens prontas); o elo é
// o id fixo. Mensagem criada pelo admin fora desta lista continua valendo: é
// agrupada pela etapa em que aparece. Puro — pode ir para o navegador.

import type { Produto } from "@/lib/produtos";

export const SITUACOES = [
  { id: "primeiro_contato", nome: "Primeiro contato" },
  { id: "ligacao_reuniao", nome: "Ligação e reunião" },
  { id: "documentos", nome: "Documentos" },
  { id: "noticia", nome: "Dar notícia" },
  { id: "proposta", nome: "Proposta e resposta" },
  { id: "retomar", nome: "Retomar ou encerrar" },
  { id: "liberacao", nome: "Depois da liberação" },
  { id: "duvidas", nome: "Dúvidas do cliente" },
] as const;

export type SituacaoId = (typeof SITUACOES)[number]["id"];

export const SITUACAO_NOME = Object.fromEntries(SITUACOES.map((s) => [s.id, s.nome])) as Record<
  SituacaoId,
  string
>;

export type CodigoMensagem =
  | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "11" | "12"
  | "13" | "14" | "15" | "16" | "17" | "18" | "19" | "20" | "21" | "22" | "23"
  | "C1" | "C2" | "C3" | "C4" | "C5" | "C6" | "C7"
  | "R1" | "R2" | "R3" | "R4" | "R5" | "R6";

export type ItemCatalogo = {
  codigo: CodigoMensagem;
  /** Id da linha em `mensagens_template`. Nunca mudar: é o elo com o banco. */
  id: string;
  nome: string;
  produto: Extract<Produto, "CGI" | "CONDOMINIO">;
  situacao: SituacaoId;
  /** Etapas em que aparece em "Desta etapa". Vazio = só em "Outras situações". */
  etapas: string[];
  quandoUsar: string;
  /** Orientação para o consultor. Nunca vai para o cliente. */
  dica?: string;
};

const PRIMEIRAS = ["novo", "aguardando_resposta", "conversa_inicial"];
const RETOMADA = ["aguardando_resposta", "conversa_inicial", "aguardando_documentacao"];
const ANALISE = ["aguardando_cadastro", "em_negociacao"];

export const CATALOGO: readonly ItemCatalogo[] = [
  /* ── Primeiro contato ── */
  {
    codigo: "1",
    id: "5b7e4bff-0be9-49d0-a32d-cce181635a09",
    nome: "Primeiro contato, depois da Heloísa",
    produto: "CGI",
    situacao: "primeiro_contato",
    etapas: PRIMEIRAS,
    quandoUsar: "O cliente já conversou com a Heloísa e você ainda não falou com ele.",
    dica: "Não peça os valores de novo nem diga que já está buscando proposta.",
  },
  {
    codigo: "2",
    id: "8eb1e207-686b-43be-ab8d-f51694770e1e",
    nome: "Primeiro contato direto",
    produto: "CGI",
    situacao: "primeiro_contato",
    etapas: ["novo", "aguardando_resposta"],
    quandoUsar: "Ele não respondeu à Heloísa, veio de um parceiro ou foi cadastrado à mão.",
    dica: "Se veio de parceiro, comece com “[Nome do parceiro] me passou o seu contato”.",
  },
  {
    codigo: "C1",
    id: "26a57938-6662-4652-9f3c-65994a0dd5bf",
    nome: "Primeiro contato com o síndico",
    produto: "CONDOMINIO",
    situacao: "primeiro_contato",
    etapas: ["novo"],
    quandoUsar: "A solicitação do condomínio acabou de chegar.",
  },
  /* ── Ligação e reunião ── */
  {
    codigo: "3",
    id: "05298343-22e9-477c-99f2-fd12865d0efa",
    nome: "Combinar a ligação",
    produto: "CGI",
    situacao: "ligacao_reuniao",
    etapas: PRIMEIRAS,
    quandoUsar: "O cliente topou falar por telefone. Ofereça dois horários reais.",
    dica: "Ele disse que pode ser agora? Ligue, não escreva. Já deu o horário? “Combinado, te ligo [dia] às [hora].” Prefere escrever? “Sem problema, seguimos por aqui.”",
  },
  {
    codigo: "4",
    id: "eafb1360-a613-4d77-8549-fc740ba73f54",
    nome: "Tentei te ligar",
    produto: "CGI",
    situacao: "ligacao_reuniao",
    etapas: ["aguardando_resposta", "conversa_inicial"],
    quandoUsar: "Você ligou e ninguém atendeu.",
  },
  {
    codigo: "5",
    id: "043acd0f-6500-4dd0-b5fb-87a47dab5eb6",
    nome: "Reunião marcada",
    produto: "CGI",
    situacao: "ligacao_reuniao",
    etapas: ["reuniao_agendada"],
    quandoUsar: "No dia em que a reunião foi marcada, para se apresentar antes.",
    dica: "Evite oferecer para antecipar: o cliente já escolheu o horário.",
  },
  {
    codigo: "6",
    id: "82e42c52-ecde-43d6-ae85-213ab5ac4277",
    nome: "Reunião hoje",
    produto: "CGI",
    situacao: "ligacao_reuniao",
    etapas: ["reuniao_agendada"],
    quandoUsar: "Na manhã do dia da reunião. O lembrete automático sai 1 hora antes.",
  },
  {
    codigo: "7",
    id: "4ca57d3d-4625-44af-b60a-c09758a8e1d4",
    nome: "Não nos encontramos",
    produto: "CGI",
    situacao: "ligacao_reuniao",
    etapas: ["aguardando_resposta", "reuniao_agendada", "conversa_inicial"],
    quandoUsar: "O cliente faltou à reunião. Mande no mesmo dia.",
    dica: "Se o atraso foi nosso, não use texto pronto: ligue na hora e diga “Você entrou no horário e eu não estava lá, a falha foi minha. Peço desculpas. Você ainda tem uns minutos agora ou prefere que eu te ligue mais tarde?”",
  },
  /* ── Documentos ── */
  {
    codigo: "8",
    id: "4e8510a1-3983-444a-a148-d1d1a3fd0aa3",
    nome: "Resumo da conversa",
    produto: "CGI",
    situacao: "documentos",
    etapas: ["conversa_inicial", "aguardando_documentacao"],
    quandoUsar: "Logo depois da ligação ou da reunião, para deixar combinado por escrito.",
    dica: "Se não há saldo devedor, tire a frase da quitação.",
  },
  {
    codigo: "9",
    id: "1235d92a-37c0-457f-b91a-4d0e34afcd51",
    nome: "Link dos documentos",
    produto: "CGI",
    situacao: "documentos",
    etapas: ["conversa_inicial", "aguardando_documentacao"],
    quandoUsar: "O cliente quer avançar e falta enviar a documentação.",
  },
  {
    codigo: "10",
    id: "d91a5729-074d-48a7-a06d-1c901f512c40",
    nome: "Lista para mandar por aqui",
    produto: "CGI",
    situacao: "documentos",
    etapas: ["aguardando_documentacao"],
    quandoUsar: "Ele prefere mandar pelo WhatsApp ou pediu a lista.",
    dica: "Tire o cônjuge se não houver.",
  },
  {
    codigo: "11",
    id: "646882bf-e784-40cf-9da3-a34b39f1eb91",
    nome: "Falta um documento",
    produto: "CGI",
    situacao: "documentos",
    etapas: ["aguardando_documentacao", ...ANALISE],
    quandoUsar: "A análise pediu mais um item. Diga sempre para que ele serve.",
  },
  {
    codigo: "12",
    id: "6a345948-340e-41dc-90f6-25a241ed9d2b",
    nome: "Ajuda com os documentos",
    produto: "CGI",
    situacao: "documentos",
    etapas: ["aguardando_documentacao"],
    quandoUsar: "Você já mandou o link e nada chegou.",
  },
  {
    codigo: "C3",
    id: "c34191bd-8f8d-4d04-95eb-7b0e074cf2c1",
    nome: "Documentos do condomínio",
    produto: "CONDOMINIO",
    situacao: "documentos",
    etapas: ["aguardando_documentacao"],
    quandoUsar: "O síndico quer avançar e falta enviar a documentação.",
  },
  /* ── Dar notícia ── */
  {
    codigo: "13",
    id: "4c4d9468-a741-40a3-b3bf-2b9a3ea030f6",
    nome: "Documentos conferidos, caso em análise",
    produto: "CGI",
    situacao: "noticia",
    etapas: ["aguardando_documentacao", "aguardando_cadastro"],
    quandoUsar: "A documentação ficou completa e o caso seguiu para análise.",
    dica: "Use a quantidade real de instituições e o dia em que você vai voltar a falar.",
  },
  {
    codigo: "14",
    id: "19545184-1698-4958-878b-e5f6aac65612",
    nome: "Ainda sem resposta",
    produto: "CGI",
    situacao: "noticia",
    etapas: ANALISE,
    quandoUsar: "Chegou o dia combinado e o banco ainda não respondeu.",
    dica: "Em áudio, 20 segundos: “Oi, [nome], tudo bem? Só para não te deixar sem notícia: falei com o banco hoje, ainda não saiu a resposta, está na parte de [etapa]. Da sua parte está tudo certo. Segunda eu volto a te falar.”",
  },
  {
    codigo: "15",
    id: "faeb2d2c-fd24-4cd8-a4d1-58145c8f4280",
    nome: "Avançou uma etapa",
    produto: "CGI",
    situacao: "noticia",
    etapas: ANALISE,
    quandoUsar: "Documentação aprovada, vistoria marcada ou contrato pronto.",
    dica: "Se a etapa tiver custo para o cliente, diga o valor antes.",
  },
  {
    codigo: "C4",
    id: "61358162-ba68-4952-b825-0893f70f9a31",
    nome: "Notícia da análise",
    produto: "CONDOMINIO",
    situacao: "noticia",
    etapas: ANALISE,
    quandoUsar: "O condomínio está em análise e faz alguns dias que ninguém fala com o síndico.",
  },
  /* ── Proposta e resposta ── */
  {
    codigo: "16",
    id: "0b4053e8-7aa3-46f1-812f-14ae40e055a2",
    nome: "Chegou uma proposta",
    produto: "CGI",
    situacao: "proposta",
    etapas: ANALISE,
    quandoUsar: "Uma instituição mandou a proposta. Copie os números dela.",
    dica: "Áudio para explicar SAC e Price, 35 segundos: “Essa proposta pode sair de dois jeitos. Na Price, a parcela começa mais baixa e fica parecida até o fim. Na SAC, ela começa mais alta e vai caindo, e no total você paga menos juros. Com os seus números, a primeira parcela fica em [valor] na Price e [valor] na SAC. O que pesa mais pra você hoje, o mês a mês ou o total?” Se tiver IPCA, acrescente: “e nas duas existe a correção pela inflação.”",
  },
  {
    codigo: "17",
    id: "47089114-d1b9-4388-9584-c950ff4ffc24",
    nome: "Valor menor, posso seguir?",
    produto: "CGI",
    situacao: "proposta",
    etapas: ANALISE,
    quandoUsar: "O banco aceita analisar um valor menor do que o solicitado.",
    dica: "Leve a parcela e quanto sobra para o cliente depois da quitação.",
  },
  {
    codigo: "18",
    id: "1ff084ac-aa85-41c7-a9b1-dddcdb2a631d",
    nome: "Não foi aprovado",
    produto: "CGI",
    situacao: "proposta",
    etapas: [...ANALISE, "perdido", "desqualificado"],
    quandoUsar: "A negativa é definitiva. Prefira o áudio, com este texto de apoio.",
    dica: "Só quando o motivo é objetivo, acrescente: “O motivo foi [a localização do imóvel / o tipo de imóvel / o saldo devedor, que ficou muito alto].”",
  },
  {
    codigo: "C5",
    id: "a2ed8e96-e295-4b91-9a87-5cc6c848f947",
    nome: "Proposta e assembleia",
    produto: "CONDOMINIO",
    situacao: "proposta",
    etapas: ANALISE,
    quandoUsar: "A proposta do condomínio está pronta e o próximo passo é a assembleia.",
  },
  /* ── Retomar ou encerrar ── */
  {
    codigo: "19",
    id: "db4e3538-09fb-4c1a-9976-c28d0438487e",
    nome: "Retomar de onde paramos",
    produto: "CGI",
    situacao: "retomar",
    etapas: RETOMADA,
    quandoUsar: "A conversa esfriou. Leia o que foi dito antes de enviar.",
    dica: "Exemplo: “o habite-se, que ainda ia sair”. Não sabe onde parou? Use “o crédito de [valor] que você pediu”.",
  },
  {
    codigo: "20",
    id: "4f9d8988-08c1-4854-8ee4-200b5671fab1",
    nome: "Despedida com porta aberta",
    produto: "CGI",
    situacao: "retomar",
    etapas: RETOMADA,
    quandoUsar: "Ninguém respondeu até o fim e você vai encerrar. É opcional.",
    dica: "Não tem pergunta de propósito: o cliente não precisa responder.",
  },
  {
    codigo: "C6",
    id: "9308c3e6-f569-4eca-a2ac-1d2c15ac5ed4",
    nome: "Retomar com o síndico",
    produto: "CONDOMINIO",
    situacao: "retomar",
    etapas: ["aguardando_resposta", "conversa_inicial"],
    quandoUsar: "A conversa com o síndico esfriou.",
  },
  /* ── Depois da liberação ── */
  {
    codigo: "21",
    id: "1d83beb1-e0f5-4b0c-9afc-c7fc80280d80",
    nome: "Crédito liberado",
    produto: "CGI",
    situacao: "liberacao",
    etapas: ["fechado"],
    quandoUsar: "No dia em que o dinheiro caiu.",
  },
  {
    codigo: "22",
    id: "5bf9f0eb-3499-4f64-b983-da5c820e3991",
    nome: "Avaliação no Google",
    produto: "CGI",
    situacao: "liberacao",
    etapas: ["fechado"],
    quandoUsar: "Uns 5 dias depois da liberação, para todos.",
  },
  {
    codigo: "23",
    id: "fd108863-cce9-45e6-b82c-b430988042b8",
    nome: "Um mês depois",
    produto: "CGI",
    situacao: "liberacao",
    etapas: ["fechado"],
    quandoUsar: "Uns 30 dias depois da liberação.",
  },
  {
    codigo: "C7",
    id: "723d68e6-7821-4c07-b261-3880cf01a1ca",
    nome: "Crédito do condomínio liberado",
    produto: "CONDOMINIO",
    situacao: "liberacao",
    etapas: ["fechado"],
    quandoUsar: "No dia em que o crédito do condomínio foi liberado.",
  },
  /* ── Dúvidas do cliente ── */
  {
    codigo: "R1",
    id: "1a4bc8ef-d25a-49f1-884b-83d0fadc1501",
    nome: "Quem é a Credios?",
    produto: "CGI",
    situacao: "duvidas",
    etapas: [],
    quandoUsar: "O cliente quer saber quem somos ou se cobramos alguma coisa.",
  },
  {
    codigo: "R2",
    id: "a03333e4-d96e-44bd-87c5-5357be2afa2a",
    nome: "Quem vê meus documentos?",
    produto: "CGI",
    situacao: "duvidas",
    etapas: [],
    quandoUsar: "O cliente está inseguro de mandar os documentos.",
  },
  {
    codigo: "R3",
    id: "b23cd1bd-234f-4f03-90f3-fde3660c6f62",
    nome: "Tenho restrição no nome",
    produto: "CGI",
    situacao: "duvidas",
    etapas: [],
    quandoUsar: "Ele contou que está com o nome restrito.",
  },
  {
    codigo: "R4",
    id: "8db1307b-ed61-40c9-bfb7-6acdc3831467",
    nome: "Meu imóvel ainda está financiado",
    produto: "CGI",
    situacao: "duvidas",
    etapas: [],
    quandoUsar: "O imóvel tem saldo devedor.",
    dica: "Faça a conta antes de responder: um imóvel de R$ 1 milhão permite até R$ 600 mil no total. Se faltam R$ 350 mil, sobram até R$ 250 mil.",
  },
  {
    codigo: "R5",
    id: "432c777e-986f-4ce6-843a-85830e17eb81",
    nome: "A taxa ficou cara",
    produto: "CGI",
    situacao: "duvidas",
    etapas: [],
    quandoUsar: "Ele recebeu a primeira proposta e achou a taxa alta.",
    dica: "Pergunte uma vez só e não peça a proposta do concorrente. Se não há outra instituição pendente, diga isso.",
  },
  {
    codigo: "C2",
    id: "e4c5b1ca-7a2b-48cf-b825-57b11c40cea9",
    nome: "Como funciona",
    produto: "CONDOMINIO",
    situacao: "duvidas",
    etapas: ["novo", "conversa_inicial"],
    quandoUsar: "O síndico quer entender o caminho até o dinheiro sair.",
  },
  {
    codigo: "R6",
    id: "b63453fd-c87b-43d7-b379-ae128812c900",
    nome: "Precisa mesmo de assembleia?",
    produto: "CONDOMINIO",
    situacao: "duvidas",
    etapas: [],
    quandoUsar: "O síndico tem receio de levar o assunto para a assembleia.",
  },
];

const POR_ID = new Map(CATALOGO.map((m) => [m.id, m]));
const POR_CODIGO = new Map(CATALOGO.map((m) => [m.codigo, m]));

export const doCatalogo = (id: string | null | undefined): ItemCatalogo | null =>
  (id && POR_ID.get(id)) || null;

export function porCodigo(codigo: CodigoMensagem): ItemCatalogo {
  return POR_CODIGO.get(codigo)!;
}

/** Situação de cada etapa, para a mensagem criada pelo admin fora do catálogo. */
const SITUACAO_DA_ETAPA: Record<string, SituacaoId> = {
  novo: "primeiro_contato",
  aguardando_resposta: "retomar",
  conversa_inicial: "ligacao_reuniao",
  reuniao_agendada: "ligacao_reuniao",
  aguardando_documentacao: "documentos",
  documentacao_enviada: "noticia",
  aguardando_cadastro: "noticia",
  em_negociacao: "proposta",
  fechado: "liberacao",
  perdido: "retomar",
  desqualificado: "retomar",
};

export function situacaoDaMensagem(m: { id: string; statusAplicavel: string[] | null }): SituacaoId {
  const item = doCatalogo(m.id);
  if (item) return item.situacao;
  for (const etapa of m.statusAplicavel ?? []) {
    const s = SITUACAO_DA_ETAPA[etapa];
    if (s) return s;
  }
  return "duvidas";
}

/** Nome sem o "3. " que mensagens antigas trazem na frente. */
export const nomeDaMensagem = (nome: string): string => nome.replace(/^\d+\.\s*/, "");
