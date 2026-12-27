// O andamento do pedido como o CLIENTE vê, na página dele (/portal/[token]).
// Só para quem escolheu o atendimento por IA. Puro: tests/piloto-ia.test.ts.
//
// Nunca sai daqui: comissão, score, pré-análise, motivo de recusa, anotação
// interna ou nome de status do funil.

/** Aparece junto do envio, na página do cliente. */
export const TEXTO_AUTORIZACAO =
  "Ao enviar, você autoriza a Credios a compartilhar os documentos com as instituições que vão analisar o seu pedido.";

export type SituacaoBanco =
  | "enviado"
  | "em_analise"
  | "pendencia"
  | "aprovado"
  | "proposta_emitida"
  | "recusado";

export type EtapaId = "pedido" | "conversa" | "documentos" | "envio" | "analise" | "proposta";
export type EstadoEtapa = "feita" | "atual" | "depois";

export type EtapaAndamento = {
  id: EtapaId;
  titulo: string;
  detalhe: string;
  estado: EstadoEtapa;
  /** ISO, quando sabemos. */
  em: string | null;
};

export type BancoAndamento = {
  nome: string;
  situacao: string;
  detalhe: string | null;
  tom: "andamento" | "atencao" | "proposta" | "concluida";
  em: string;
};

export type Andamento = {
  /** O pedido não está mais em andamento: sem etapas, só o recado. */
  encerrado: boolean;
  /** O momento, em uma frase. */
  titulo: string;
  detalhe: string;
  /** O próximo passo é do cliente (mandar documento ou complemento)? */
  vezDoCliente: boolean;
  etapas: EtapaAndamento[];
  bancos: BancoAndamento[];
};

export type DadosAndamento = {
  status: string;
  criadoEm: Date;
  /** Quando a Heloísa explicou a operação. */
  conversaEm: Date | null;
  documentos: { recebidos: number; total: number; completo: boolean; completoEm: Date | null };
  bancos: { banco: string; status: SituacaoBanco; enviadoEm: Date; atualizadoEm: Date }[];
  consultor: string | null;
};

const BANCO: Record<SituacaoBanco, Pick<BancoAndamento, "situacao" | "detalhe" | "tom">> = {
  enviado: { situacao: "Enviado para análise", detalhe: null, tom: "andamento" },
  em_analise: { situacao: "Em análise", detalhe: null, tom: "andamento" },
  pendencia: {
    situacao: "Pediu um complemento",
    detalhe: "O consultor explica o que falta. Dá para mandar por aqui, em “Outros documentos”.",
    tom: "atencao",
  },
  aprovado: { situacao: "Proposta disponível", detalhe: "O consultor apresenta as condições para você.", tom: "proposta" },
  proposta_emitida: {
    situacao: "Proposta disponível",
    detalhe: "O consultor apresenta as condições para você.",
    tom: "proposta",
  },
  recusado: { situacao: "Análise concluída", detalhe: "O consultor fala com você sobre o resultado.", tom: "concluida" },
};

const temProposta = (s: SituacaoBanco) => s === "aprovado" || s === "proposta_emitida";
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

export function montarAndamento(d: DadosAndamento): Andamento {
  const quem = d.consultor ?? "O consultor";
  const bancos: BancoAndamento[] = d.bancos.map((b) => ({
    nome: b.banco,
    ...BANCO[b.status],
    em: b.atualizadoEm.toISOString(),
  }));

  if (d.status === "desqualificado" || d.status === "perdido") {
    return {
      encerrado: true,
      titulo: "Este pedido não está em andamento agora",
      detalhe: "Se quiser retomar ou tirar uma dúvida, fale com a gente pelo WhatsApp.",
      vezDoCliente: false,
      etapas: [],
      bancos: [],
    };
  }

  const fechado = d.status === "fechado";
  const enviado = d.bancos.length > 0 || fechado;
  const proposta = d.bancos.filter((b) => temProposta(b.status));
  const pendencia = d.bancos.some((b) => b.status === "pendencia");
  const soRecusas = d.bancos.length > 0 && d.bancos.every((b) => b.status === "recusado");
  const docsProntos = d.documentos.completo || enviado;
  const conversou = !!d.conversaEm || d.documentos.recebidos > 0 || docsProntos;

  const feitas: Record<EtapaId, boolean> = {
    pedido: true,
    conversa: conversou,
    documentos: docsProntos,
    envio: enviado,
    analise: proposta.length > 0 || fechado,
    proposta: fechado,
  };
  const menor = (datas: Date[]) => (datas.length ? new Date(Math.min(...datas.map((x) => x.getTime()))) : null);
  const { recebidos, total } = d.documentos;
  const base: Omit<EtapaAndamento, "estado">[] = [
    { id: "pedido", titulo: "Pedido recebido", detalhe: "Os dados da sua simulação chegaram.", em: iso(d.criadoEm) },
    {
      id: "conversa",
      titulo: "Conversa com a Heloísa",
      detalhe: "Ela confirma os seus dados e explica a operação.",
      em: iso(d.conversaEm),
    },
    {
      id: "documentos",
      titulo: "Documentos",
      detalhe: docsProntos ? "Tudo o que a análise precisa para começar." : `${recebidos} de ${total} recebidos.`,
      em: iso(d.documentos.completoEm),
    },
    {
      id: "envio",
      titulo: "Envio aos bancos parceiros",
      detalhe: `${quem} confere o seu caso e envia.`,
      em: iso(menor(d.bancos.map((b) => b.enviadoEm))),
    },
    {
      id: "analise",
      titulo: "Análise dos bancos",
      detalhe: "Cada banco avalia o pedido e responde.",
      em: iso(menor(proposta.map((b) => b.atualizadoEm))),
    },
    {
      id: "proposta",
      titulo: "Proposta e contrato",
      detalhe: "Você compara as condições por escrito e decide.",
      em: null,
    },
  ];
  const atual = base.find((e) => !feitas[e.id])?.id;
  const etapas = base.map((e) => ({
    ...e,
    estado: (feitas[e.id] ? "feita" : e.id === atual ? "atual" : "depois") as EstadoEtapa,
    em: feitas[e.id] ? e.em : null,
  }));

  const momento = ((): Pick<Andamento, "titulo" | "detalhe" | "vezDoCliente"> => {
    if (fechado) return { titulo: "Contrato assinado", detalhe: "O seu crédito foi concluído. Parabéns!", vezDoCliente: false };
    if (pendencia) {
      return {
        titulo: "Um banco pediu um complemento",
        detalhe: `${quem} explica o que falta. Você pode mandar por esta página, em “Outros documentos”.`,
        vezDoCliente: true,
      };
    }
    if (proposta.length) {
      return {
        titulo: proposta.length === 1 ? "Chegou uma proposta para você" : `Chegaram ${proposta.length} propostas para você`,
        detalhe: `${quem} apresenta as condições. Você decide sem compromisso.`,
        vezDoCliente: false,
      };
    }
    if (soRecusas) {
      return {
        titulo: "As análises foram concluídas",
        detalhe: `${quem} fala com você sobre o resultado e os próximos passos.`,
        vezDoCliente: false,
      };
    }
    if (d.bancos.length) {
      return {
        titulo: d.bancos.length === 1 ? "O seu pedido está em análise" : `O seu pedido está em análise em ${d.bancos.length} bancos`,
        detalhe: "A Heloísa avisa pelo WhatsApp quando houver novidade.",
        vezDoCliente: false,
      };
    }
    if (d.documentos.completo) {
      return {
        titulo: "Recebemos tudo para começar",
        detalhe: `${quem} confere o seu caso e envia aos bancos parceiros, de segunda a sexta, das 8h às 18h.`,
        vezDoCliente: false,
      };
    }
    const faltam = total - recebidos;
    return {
      titulo: recebidos
        ? faltam === 1
          ? "Falta 1 documento para a análise começar"
          : `Faltam ${faltam} documentos para a análise começar`
        : "Envie os documentos para a análise começar",
      detalhe: "Você manda uma vez só, e eles servem para todos os bancos parceiros.",
      vezDoCliente: true,
    };
  })();

  return { encerrado: false, ...momento, etapas, bancos };
}

// ── Aviso ao cliente ─────────────────────────────────────────────────────────

/** Fatos que o cliente ainda não ouviu, no formato "Banco:fato". */
export type Novidade = { banco: string; fato: "enviado" | "proposta" };

export function novidadesDosBancos(
  bancos: { banco: string; status: SituacaoBanco }[],
  jaDitos: ReadonlySet<string>,
): Novidade[] {
  return bancos.flatMap((b): Novidade[] => {
    // Recusa e complemento são conversa do consultor, não aviso automático.
    if (b.status === "recusado" || b.status === "pendencia") return [];
    const fato = temProposta(b.status) ? "proposta" : "enviado";
    return jaDitos.has(`${b.banco}:${fato}`) ? [] : [{ banco: b.banco, fato }];
  });
}
