// Quando e como lembrar quem parou no meio. Pura. No máximo dois por etapa: o
// primeiro em texto livre, perto das 20 horas (o WhatsApp só deixa escrever até
// 24 horas depois da última mensagem da pessoa); o segundo por modelo aprovado
// ou por e-mail. Nada para quem pediu para parar, está com a equipe, pediu para
// continuar depois ou é cliente em atendimento.

import { proximoCampo } from "./campos";
import { etapaDeCadastrado } from "./etapas";
import type { ChaveModelo } from "./modelos-meta";
import * as T from "./textos";
import type { EstadoConversa, SituacaoParceiro } from "./tipos";

const HORA = 60 * 60 * 1000;
export const MAX_LEMBRETES = 2;
export const PRIMEIRO_APOS_MS = 20 * HORA;
/** Meia hora de folga antes de a janela de 24 horas fechar. */
export const JANELA_ATE_MS = 23.5 * HORA;
export const SEGUNDO_APOS_MS = 72 * HORA;
/** Conversa mais antiga que isso não se desenterra. */
export const DESISTE_APOS_MS = 14 * 24 * HORA;

export type Lembrete =
  | { via: "texto"; texto: string }
  | { via: "modelo"; modelo: ChaveModelo }
  | { via: "email"; para: string };

/** A pergunta que ficou sem resposta, do jeito curto. */
export function perguntaPendente(e: EstadoConversa): string {
  switch (e.etapa) {
    case "canal":
      return T.perguntaCanal(1);
    case "link":
      return "O link que enviei continua valendo por 7 dias. Quer um link novo ou prefere fazer por aqui?";
    case "coleta": {
      const campo = proximoCampo(e.dados, e.controle);
      return campo
        ? T.perguntaCampo(campo, {
            vez: 1,
            faltaCpf: !!e.dados.representanteNome && !e.dados.representanteCpf,
            faltaNome: !e.dados.representanteNome && !!e.dados.representanteCpf,
            faltaUf: !!e.dados.cidade && !e.dados.estado,
          })
        : "Quer que eu mostre o resumo para você conferir?";
    }
    case "confirmacao":
      return T.PERGUNTA_CONFIRMACAO;
    default:
      return T.perguntaProduto(1);
  }
}

export function decidirLembrete(p: {
  conversa: EstadoConversa;
  /** Cadastro atual, quando a conversa já tem um. */
  parceiro: SituacaoParceiro | null;
  agora: Date;
  aprovado: (m: ChaveModelo) => boolean;
  urls: { portal: string; contrato: string };
}): Lembrete | null {
  const { conversa: e, parceiro, agora } = p;
  if (e.situacao !== "ativa" || e.controle.pausou || e.controle.assunto === "credito") return null;
  if (e.etapa === "identificacao" || e.etapa === "ativo" || e.lembretes >= MAX_LEMBRETES) return null;
  // Se a última palavra foi da pessoa, quem deve resposta somos nós.
  if (!e.ultimaRecebidaEm || !e.ultimaEnviadaEm || e.ultimaEnviadaEm < e.ultimaRecebidaEm) return null;

  const parada = agora.getTime() - e.ultimaRecebidaEm.getTime();
  if (parada < PRIMEIRO_APOS_MS || parada > DESISTE_APOS_MS) return null;
  const cadastrado = etapaDeCadastrado(e.etapa);
  if (cadastrado && (!parceiro || parceiro.bloqueio)) return null;

  if (e.lembretes === 0 && parada <= JANELA_ATE_MS) {
    return {
      via: "texto",
      texto: cadastrado
        ? T.lembreteCadastrado(T.situacaoDoCadastrado(parceiro!, p.urls))
        : T.lembrete(perguntaPendente(e)),
    };
  }
  const desdeOUltimo = agora.getTime() - (e.ultimoLembreteEm ?? e.ultimaRecebidaEm).getTime();
  if (desdeOUltimo < SEGUNDO_APOS_MS) return null;

  // Sem senha ou sem assinatura, o portal já lembra por e-mail no 3º e no 7º dia.
  if (cadastrado) return p.aprovado("assinarContrato") ? { via: "modelo", modelo: "assinarContrato" } : null;
  if (p.aprovado("continuarCadastro")) return { via: "modelo", modelo: "continuarCadastro" };
  return e.dados.email ? { via: "email", para: e.dados.email } : null;
}
