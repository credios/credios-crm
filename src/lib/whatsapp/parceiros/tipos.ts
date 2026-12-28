import type { DadosCadastro, ProdutoCadastro } from "@/lib/validators/cadastro-parceiro";
import type { ResultadoCadastro } from "@/lib/parceiros/cadastro";
import type { ContatoRelacionamento } from "@/lib/portal-parceiro/contato";
import type { MidiaRecebida } from "@/lib/whatsapp/responder";

import type { EtapaConversa, SituacaoConversa } from "./etapas";
import type { Leitura } from "./leitura";

export type Produto = ProdutoCadastro;

export type EntradaParceiro = {
  telefone: string;
  wamid?: string;
  texto: string;
  eraAudio: boolean;
  midia?: MidiaRecebida;
  nomePerfil?: string;
};

export type ResultadoEntradaParceiro =
  | { tipo: "nao_e_parceiro" }
  | { tipo: "ignorada" }
  | { tipo: "registrada"; conversaId: string; mensagemId: string };

/**
 * O que a pessoa já informou. Fica no primeiro nível de
 * `parceiro_conversas.dados`: é de lá que a página do link lê
 * (`lerLinkCadastro`). O WhatsApp é sempre o da conversa.
 */
export type DadosColetados = Partial<Omit<DadosCadastro, "whatsapp">>;

export type CampoColeta =
  | "documento"
  | "empresa"
  | "representante"
  | "atividade"
  | "nome"
  | "email"
  | "cidade"
  | "segmento";

/** Memória da conversa, em `dados._conversa`. */
export type Controle = {
  /** Mensagens recebidas até aqui já foram tratadas (carimbo do banco). */
  tratadaAte?: string;
  apresentou?: boolean;
  /** Já sabe com quem fala: a apresentação não repete a saudação. */
  saudou?: boolean;
  /** Produtos cuja remuneração já foi explicada. */
  explicou?: Produto[];
  /** Já ouviu que o CNPJ é o ideal e que o CPF serve para começar. */
  avisouDocumento?: boolean;
  /** Já recebeu a linha sobre o uso dos dados. */
  avisouDados?: boolean;
  /** Já ouviu os percentuais numa resposta: os benefícios saem sem repeti-los. */
  falouComissao?: boolean;
  canal?: "aqui" | "link";
  /** Quantas vezes cada pergunta já foi feita. */
  vezes?: Partial<Record<CampoColeta | "produto" | "canal" | "confirmacao" | "conversa", number>>;
  /** Campos opcionais que a pessoa não quis ou não soube informar. */
  pulou?: CampoColeta[];
  /** Dado inválido ou recusado em seguida: na 2ª oferecemos ajuda, na 3ª vai para a equipe. */
  errosSeguidos?: number;
  /** Perguntas que foram para a equipe nesta conversa. */
  duvidasFora?: number;
  /** Pedimos um dado de novo ou perguntamos o que mudar: a resposta pode trocar o que já temos. */
  corrigindo?: boolean;
  /** "O e-mail é ... mesmo?" ou "é para trocar por ...?": o valor à espera do sim. */
  emDuvida?: EmDuvida | null;
  /** Respostas seguidas que não mudaram nada: na 3ª, vai para a equipe. */
  semAvanco?: number;
  /** Impressão dos dados do último resumo mostrado. */
  resumoDe?: string;
  /** O WhatsApp recusou: o cron tenta mais uma vez, se a pessoa não escrever antes. */
  naoSaiu?: NaoSaiu | null;
  /** Já perguntamos se é crédito para a pessoa ou parceria. */
  perguntouAssunto?: boolean;
  /** Sem pedido de crédito em andamento quando a pergunta foi feita. */
  semPedido?: boolean;
  /** Primeira mensagem antes da pergunta: se for crédito, tudo desde ela volta ao atendimento de cliente. */
  perguntaDe?: string;
  assunto?: "credito" | "parceiro" | null;
  /** Disse que já se cadastrou, mas este número não é o de nenhum cadastro. */
  jaCadastrou?: boolean;
  /** Pediu para continuar depois: nada de lembrete até escrever de novo. */
  pausou?: boolean;
  /** O "pare" foi dito nesta conversa (e só por isso ela pode desfazer). */
  parouAqui?: boolean;
  /** Último e-mail de acesso pedido por aqui. */
  acessoEm?: string;
  /** Último aviso de que a pessoa voltou a escrever depois do "pare". */
  avisoParadaEm?: string;
};

/** Mensagens que não chegaram e o que a conversa passa a dar como dito se chegarem. */
export type NaoSaiu = { mensagens: string[]; dito: Partial<Controle> };

/** Um dado escrito pela pessoa que só entra se ela disser que sim. */
export type EmDuvida = { campo: CampoColeta; valor: string; troca: boolean };

export type EstadoConversa = {
  id: string;
  /** DDD + 8 dígitos. */
  fone: string;
  /** Como o Meta mandou: é para ele que a resposta vai. */
  telefone: string;
  parceiroId: string | null;
  etapa: EtapaConversa;
  situacao: SituacaoConversa;
  dados: DadosColetados;
  controle: Controle;
  humanoDesde: Date | null;
  humanoMotivo: string | null;
  falhas: number;
  lembretes: number;
  ultimoLembreteEm: Date | null;
  ultimaRecebidaEm: Date | null;
  ultimaEnviadaEm: Date | null;
  /** Validade do último link do cadastro; null = nenhum, ou já usado. */
  linkExpiraEm: Date | null;
};

/** Mensagem recebida, como ficou na caixa de entrada. */
export type MensagemRecebida = {
  id: string;
  /** Carimbo do banco com toda a precisão: ordena e marca o que já foi tratado. */
  em: string;
  texto: string;
  /** O que veio no lugar de texto (com legenda, `texto` leva a legenda). */
  anexo: "audio" | "figurinha" | "arquivo" | null;
  wamid?: string | null;
};

export type FalaHistorico = { de: "pessoa" | "credios"; texto: string };

/** O cadastro de quem escreve, já sem nada que não possa sair na conversa. */
export type SituacaoParceiro = {
  id: string;
  /** Interessado que ainda não tem contrato, login nem parceria: segue o cadastro. */
  candidato: boolean;
  bloqueio: "suspenso" | "encerrado" | null;
  temSenha: boolean;
  contratoAssinado: boolean;
  /** Percentual de contrato assinado ou combinado à parte: quem mostra é o portal. */
  percentualProprio: boolean;
  /** "ma***@gmail.com" */
  emailMascarado: string | null;
  fone: string | null;
};

export type AvisoEquipe = {
  tipo: "passou" | "pergunta" | "voltou" | "cliente" | "nao_saiu" | "parada";
  motivo: string;
  /** Última mensagem da pessoa. O documento sai mascarado. */
  trecho: string;
  /** A equipe já foi avisada por outro caminho: fica só o histórico. */
  semEmail?: boolean;
};

/** O que o turno pede ao mundo de fora. Tudo injetado: os testes simulam. */
export type DepsTurno = {
  agora(): Date;
  /** Lança se a IA falhar (as repetições ficam por conta de quem implementa). */
  interpretar(p: PedidoLeitura): Promise<Leitura>;
  /** Os prazos do crédito para condomínio que o admin configurou, em meses. */
  prazosCondominio(): Promise<readonly number[]>;
  /** `limite`: cadastros demais em pouco tempo; nada foi gravado. */
  cadastrar(d: DadosCadastro): Promise<ResultadoCadastro | { tipo: "limite" }>;
  concluir(parceiroId: string): Promise<{ ok: true } | { ok: false; erro: string }>;
  criarLink(conversaId: string): Promise<string>;
  /** `via` diz o que saiu: convite para criar a senha ou link para redefini-la. */
  reenviarAcesso(parceiroId: string): Promise<{ ok: true; via: "convite" | "senha" } | { ok: false }>;
  /** Log de falha. Recebe o erro inteiro e grava só o código, sem dado de ninguém. */
  registrarFalha(onde: string, erro: unknown): void;
  situacaoParceiro(parceiroId: string): Promise<SituacaoParceiro | null>;
  contato(): Promise<ContatoRelacionamento | null>;
  urlPortal(caminho?: string): string;
  /** false = o pedido de parada não ficou gravado. */
  bloquear(telefone: string, mensagem: string): Promise<boolean>;
  /** Grava na hora o cadastro que acabou de nascer (antes do e-mail). */
  ligarParceiro(conversaId: string, parceiroId: string): Promise<void>;
  /**
   * Entrega ao atendimento de cliente as mensagens recebidas desde `desde`
   * (carimbo do banco). false = não há pedido em andamento.
   */
  passarParaCliente(e: Pick<EstadoConversa, "fone" | "telefone">, desde: string): Promise<boolean>;
};

export type PedidoLeitura = {
  /** Situação da conversa, para a IA saber o que foi perguntado. */
  contexto: string;
  historico: FalaHistorico[];
  /** As mensagens novas, juntas. */
  mensagem: string;
};
