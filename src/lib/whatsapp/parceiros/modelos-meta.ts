// Os modelos de WhatsApp desta conversa, com o texto exato para cadastrar
// no Meta (pt_BR, categoria em cada um). Mudou uma palavra aqui: cadastre um
// modelo novo com outro nome.
//
// Só é usado o que tem `aprovadoEm` (a data em que o Meta aprovou). Sem ela, o
// aviso sai por e-mail ou não sai. Se o Meta pausar um modelo,
// HELOISA_PARCEIROS_MODELOS na Vercel manda no lugar das datas: os nomes que
// podem sair, separados por vírgula, ou "off" para nenhum.

export type ModeloParceiros = {
  nome: string;
  aprovadoEm: string | null;
  categoria: "UTILITY" | "MARKETING";
  idioma: "pt_BR";
  corpo: string;
  /** O que entra em cada {{n}}, com o exemplo que o Meta pede. */
  variaveis: { descricao: string; exemplo: string }[];
  /** O botão de link vem primeiro: o envio completa o sufixo pelo índice 0. */
  botoes: ({ tipo: "URL"; texto: string; url: string; exemplo?: string } | { tipo: "QUICK_REPLY"; texto: string })[];
};

/** A resposta do botão chega como texto: a conversa a reconhece sem a IA. */
export const BOTAO_NOVO_LINK = "Preciso de um novo link";

const PORTAL = "https://parceiros.credios.com.br/portal-parceiro";

export const MODELOS_PARCEIROS = {
  continuarCadastro: {
    nome: "parceiro_continuar_cadastro",
    aprovadoEm: "2026-12-28",
    // O Meta recusa como utilidade: retomar algo não concluído conta como marketing.
    categoria: "MARKETING",
    idioma: "pt_BR",
    corpo:
      "Oi! Aqui é a Heloísa, assistente virtual da Credios. O seu pedido de cadastro como parceiro está incompleto: ainda faltam alguns dados para emitirmos o contrato.\n\nO que você já enviou está guardado. Para concluir, use o link abaixo ou responda esta mensagem. Para não receber mais avisos sobre este pedido, responda PARE.",
    variaveis: [],
    botoes: [
      {
        tipo: "URL",
        texto: "Terminar o cadastro",
        url: `${PORTAL}/cadastro/{{1}}`,
        exemplo: `${PORTAL}/cadastro/codigo-de-exemplo`,
      },
      { tipo: "QUICK_REPLY", texto: "Continuar por aqui" },
    ],
  },
  // Quem se cadastrou pelo portal, não criou a senha e não chamou em um dia útil.
  cadastroRecebido: {
    nome: "parceiro_cadastro_recebido",
    aprovadoEm: "2026-12-28",
    categoria: "UTILITY",
    idioma: "pt_BR",
    corpo:
      "Oi, {{1}}! Aqui é a Heloísa, assistente virtual da Credios. Recebemos o seu cadastro de parceiro, e o contrato já está pronto para você ler e assinar. Antes, crie a sua senha do portal pelo link que enviamos ao seu e-mail.\n\nSe o e-mail não chegou, toque no botão abaixo que eu envio de novo. Se tiver dúvida sobre a parceria, pode responder aqui. Para não receber mais avisos, responda PARE.",
    variaveis: [{ descricao: "Primeiro nome do parceiro", exemplo: "Marina" }],
    botoes: [{ tipo: "QUICK_REPLY", texto: BOTAO_NOVO_LINK }],
  },
  assinarContrato: {
    nome: "parceiro_contrato_assinar",
    aprovadoEm: "2026-12-28",
    categoria: "UTILITY",
    idioma: "pt_BR",
    corpo:
      "Oi, {{1}}! O seu contrato de parceria com a Credios está pronto e falta só a sua assinatura. Você lê e assina pelo portal, com um código que chega no seu e-mail.\n\nSe precisar de um novo link de acesso, é só responder aqui. Para não receber mais lembretes, responda PARE.",
    variaveis: [{ descricao: "Primeiro nome do parceiro", exemplo: "Marina" }],
    botoes: [{ tipo: "URL", texto: "Ler e assinar", url: `${PORTAL}/contrato` }],
  },
  boasVindas: {
    nome: "parceiro_boas_vindas",
    aprovadoEm: "2026-12-28",
    categoria: "UTILITY",
    idioma: "pt_BR",
    corpo:
      "Oi, {{1}}! O seu contrato de parceria com a Credios foi assinado e o seu acesso ao portal está liberado. Por lá você indica clientes, faz simulações e acompanha cada etapa.\n\nQuem cuida do relacionamento com os parceiros é {{2}}. Se tiver dúvida, pode responder aqui.",
    variaveis: [
      { descricao: "Primeiro nome do parceiro", exemplo: "Marina" },
      { descricao: "Nome de quem cuida do relacionamento", exemplo: "Carlos Souza" },
    ],
    botoes: [{ tipo: "URL", texto: "Abrir o portal", url: PORTAL }],
  },
} as const satisfies Record<string, ModeloParceiros>;

export type ChaveModelo = keyof typeof MODELOS_PARCEIROS;

export function modeloAprovado(m: ChaveModelo, lista = process.env.HELOISA_PARCEIROS_MODELOS): boolean {
  const modelo: ModeloParceiros = MODELOS_PARCEIROS[m];
  if (!lista?.trim()) return modelo.aprovadoEm !== null;
  return lista
    .split(",")
    .map((x) => x.trim())
    .includes(modelo.nome);
}

/** O texto como a pessoa recebe, para ficar registrado na caixa de entrada. */
export function textoDoModelo(m: ChaveModelo, variaveis: string[]): string {
  return MODELOS_PARCEIROS[m].corpo.replace(/\{\{(\d+)\}\}/g, (_, n: string) => variaveis[Number(n) - 1] ?? "");
}
