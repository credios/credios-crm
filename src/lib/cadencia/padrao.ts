// As cadências aprovadas em 25/12/2026, na forma em que entram no banco
// (scripts/mensagens-2027.ts). Depois disso a fonte de verdade é o banco: o
// admin edita em Configurações → Cadências. No máximo 3 tarefas por etapa, a
// última mais longe. Lead novo, reunião marcada, análise e negociação não têm
// tarefas de propósito: outra parte do CRM cuida deles. Puro.

import { porCodigo } from "@/lib/mensagens/catalogo";

import type { CadenciaStatus } from "./tipos";

export const CADENCIAS_PADRAO: Pick<CadenciaStatus, "statusKey" | "produto" | "passos">[] = [
  {
    statusKey: "aguardando_resposta",
    produto: "CGI",
    passos: [
      {
        titulo: "Ligar para o cliente",
        deltaDias: 1,
        tipo: "ligacao",
        templateId: porCodigo("4").id,
        energia: "Uma ligação curta resolve o que três mensagens não resolvem.",
      },
      {
        titulo: "Retomar a conversa",
        deltaDias: 3,
        tipo: "mensagem",
        templateId: porCodigo("19").id,
        energia: "Cite o assunto em que vocês pararam.",
      },
      {
        titulo: "Seguir com o cliente ou encerrar",
        deltaDias: 7,
        tipo: "decisao",
        templateId: porCodigo("20").id,
        energia: null,
      },
    ],
  },
  {
    statusKey: "conversa_inicial",
    produto: "CGI",
    passos: [
      {
        titulo: "Retomar a conversa",
        deltaDias: 2,
        tipo: "mensagem",
        templateId: porCodigo("19").id,
        energia: "Cite o assunto em que vocês pararam.",
      },
      {
        titulo: "Ligar para o cliente",
        deltaDias: 4,
        tipo: "ligacao",
        templateId: porCodigo("4").id,
        energia: "Uma ligação curta resolve o que três mensagens não resolvem.",
      },
      {
        titulo: "Seguir com o cliente ou encerrar",
        deltaDias: 7,
        tipo: "decisao",
        templateId: porCodigo("20").id,
        energia: null,
      },
    ],
  },
  {
    statusKey: "aguardando_documentacao",
    produto: "CGI",
    passos: [
      {
        titulo: "Enviar o link dos documentos",
        deltaDias: 1,
        tipo: "mensagem",
        templateId: porCodigo("9").id,
        energia: null,
      },
      {
        titulo: "Oferecer ajuda com os documentos",
        deltaDias: 3,
        tipo: "mensagem",
        templateId: porCodigo("12").id,
        energia: "Pergunte qual documento está mais difícil.",
      },
      {
        titulo: "Ligar e decidir se segue",
        deltaDias: 7,
        tipo: "decisao",
        templateId: porCodigo("20").id,
        energia: null,
      },
    ],
  },
  {
    statusKey: "novo",
    produto: "CONDOMINIO",
    passos: [
      {
        titulo: "Apresentar-se ao síndico",
        deltaDias: 0,
        tipo: "mensagem",
        templateId: porCodigo("C1").id,
        energia: null,
      },
      {
        titulo: "Ligar para o síndico",
        deltaDias: 2,
        tipo: "ligacao",
        templateId: porCodigo("C2").id,
        energia: "Pergunte se o assunto já passou por alguma assembleia.",
      },
      {
        titulo: "Seguir com o condomínio ou encerrar",
        deltaDias: 5,
        tipo: "decisao",
        templateId: null,
        energia: null,
      },
    ],
  },
];
