// O andamento do pedido como o CLIENTE vê, na página dele (/portal/[token]).
// Só para quem escolheu o atendimento por IA. Puro: tests/piloto-ia.test.ts.
//
// Nunca sai daqui: comissão, score, pré-análise, motivo de recusa, anotação
// interna ou nome de status do funil.

/** Aparece junto do envio, na página do cliente. */
export const TEXTO_AUTORIZACAO =
  "Ao enviar, você autoriza a Credios a compartilhar os documentos com as instituições que vão analisar a sua solicitação.";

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
  /** De quem é a vez, em poucas palavras. Null = não se aplica. */
  vez: string | null;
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
  documentos: {
    recebidos: number;
    total: number;
    completo: boolean;
    completoEm: Date | null;
    /** Falta o telefone ou o e-mail do cônjuge (está na conta, mas não segura a análise). */
    faltaContato?: boolean;
    /** Chegou algum arquivo (o contato pode ter vindo da simulação). */
    algumArquivo?: boolean;
  };
  bancos: { banco: string; status: SituacaoBanco; enviadoEm: Date; atualizadoEm: Date }[];
  consultor: string | null;
  /** "o" | "a" quando sabemos, para "Agora é com o Gabriel". */
  artigo?: string;
};

const BANCO: Record<SituacaoBanco, Pick<BancoAndamento, "situacao" | "detalhe" | "tom">> = {
  enviado: { situacao: "Enviado para análise", detalhe: null, tom: "andamento" },
  em_analise: { situacao: "Em análise", detalhe: null, tom: "andamento" },
  pendencia: {
    situacao: "Pediu um complemento",
    detalhe: "O consultor explica o que falta.",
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

type Momento = Pick<Andamento, "titulo" | "detalhe" | "vez" | "vezDoCliente">;

/** Os documentos chegaram, e falta o telefone ou o e-mail do cônjuge. */
const MOMENTO_CONTATO: Momento = {
  titulo: "Falta só um contato para o cadastro",
  detalhe: "Os seus documentos chegaram. Os bancos pedem também o telefone e o e-mail de cada pessoa.",
  vez: "Agora é com você",
  vezDoCliente: true,
};

/**
 * O momento enquanto os documentos chegam. A página refaz a conta a cada
 * arquivo enviado, sem esperar o servidor.
 */
export function momentoDocumentos(recebidos: number, total: number, separando = false, faltaContato = false): Momento {
  const faltam = total - recebidos;
  if (faltaContato && faltam === 1 && !separando) return MOMENTO_CONTATO;
  if (separando && faltam > 0) {
    return {
      titulo: "Estamos separando os seus arquivos",
      detalhe: "Cada um vai para o documento certo. Leva cerca de 1 minuto, e a lista abaixo se atualiza sozinha.",
      vez: "Agora é com a gente",
      vezDoCliente: false,
    };
  }
  if (faltam <= 0) {
    return {
      titulo: "Chegou tudo, e agora vamos conferir",
      detalhe: "Vemos se dá para ler cada arquivo. Se algum precisar vir de novo, ele aparece nesta página.",
      vez: "Agora é com a gente",
      vezDoCliente: false,
    };
  }
  return {
    titulo: !recebidos
      ? "Agora faltam os seus documentos"
      : faltam === 1
        ? "Falta 1 documento para a análise começar"
        : `Faltam ${faltam} ${faltaContato ? "itens" : "documentos"} para a análise começar`,
    detalhe: recebidos
      ? "O que você já mandou está guardado. O resto pode vir junto ou aos poucos, por este mesmo link."
      : "Mande tudo de uma vez, ou comece só pelo RG ou pela CNH e volte depois, por este mesmo link.",
    vez: "Agora é com você",
    vezDoCliente: true,
  };
}

export function montarAndamento(d: DadosAndamento): Andamento {
  const quem = d.consultor ?? "O consultor";
  // Quem só conversou com a Heloísa ainda não sabe quem é a pessoa citada.
  const quemEh = d.consultor ? `${d.consultor}, consultor da Credios,` : "O consultor";
  const comQuem = `Agora é com ${d.consultor ? `${d.artigo ? `${d.artigo} ` : ""}${d.consultor}` : "o consultor"}`;
  const bancos: BancoAndamento[] = d.bancos.map((b) => ({
    nome: b.banco,
    ...BANCO[b.status],
    em: b.atualizadoEm.toISOString(),
  }));

  if (d.status === "desqualificado" || d.status === "perdido") {
    return {
      encerrado: true,
      titulo: "Esta solicitação não está em andamento agora",
      detalhe: "Se quiser retomar ou tirar uma dúvida, fale com a gente pelo WhatsApp.",
      vez: null,
      vezDoCliente: false,
      etapas: [],
      bancos: [],
    };
  }

  const fechado = d.status === "fechado";
  const enviado = d.bancos.length > 0 || fechado;
  const proposta = d.bancos.filter((b) => temProposta(b.status));
  const pedindo = d.bancos.filter((b) => b.status === "pendencia");
  const pendencia = pedindo.length > 0;
  const soRecusas = d.bancos.length > 0 && d.bancos.every((b) => b.status === "recusado");
  const docsProntos = d.documentos.completo || enviado;
  const conversou = !!d.conversaEm || (d.documentos.algumArquivo ?? d.documentos.recebidos > 0) || docsProntos;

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
    { id: "pedido", titulo: "Solicitação recebida", detalhe: "Os dados da sua simulação chegaram.", em: iso(d.criadoEm) },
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
      detalhe: "Cada banco avalia a solicitação e responde.",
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

  const momento = ((): Momento => {
    if (fechado) {
      return {
        titulo: "Contrato assinado",
        detalhe: "O seu crédito foi concluído. Parabéns!",
        vez: null,
        vezDoCliente: false,
      };
    }
    if (pendencia) {
      return {
        titulo: pedindo.length === 1 ? `${pedindo[0]!.banco} pediu um complemento` : "Os bancos pediram um complemento",
        detalhe: `${quem} explica o que falta, e você manda por esta página.`,
        vez: "Agora é com você",
        vezDoCliente: true,
      };
    }
    if (proposta.length) {
      return {
        titulo: proposta.length === 1 ? "Chegou uma proposta para você" : `Chegaram ${proposta.length} propostas para você`,
        detalhe: `${quemEh} apresenta as condições. Você decide sem compromisso.`,
        vez: comQuem,
        vezDoCliente: false,
      };
    }
    if (soRecusas) {
      return {
        titulo: "As análises foram concluídas",
        detalhe: `${quemEh} fala com você sobre o resultado e os próximos passos.`,
        vez: comQuem,
        vezDoCliente: false,
      };
    }
    if (d.bancos.length) {
      const emAnalise = d.bancos.filter((b) => b.status === "enviado" || b.status === "em_analise").length;
      return {
        titulo: emAnalise === 1 ? "A sua solicitação está em análise" : `A sua solicitação está em análise em ${emAnalise} bancos`,
        detalhe: "Você não precisa fazer nada agora. Avisamos pelo WhatsApp quando houver novidade.",
        vez: emAnalise === 1 ? "Agora é com o banco" : "Agora é com os bancos",
        vezDoCliente: false,
      };
    }
    if (d.documentos.completo && d.documentos.faltaContato) return MOMENTO_CONTATO;
    if (d.documentos.completo) {
      return {
        titulo: "Recebemos tudo para começar",
        detalhe: `${quemEh} confere o seu caso e envia aos bancos parceiros, de segunda a sexta, das 8h às 18h.`,
        vez: comQuem,
        vezDoCliente: false,
      };
    }
    return momentoDocumentos(recebidos, total, false, d.documentos.faltaContato);
  })();

  // O que o título já explica não se repete na linha do banco.
  const dito = pendencia ? "atencao" : proposta.length ? "proposta" : soRecusas ? "concluida" : null;
  return {
    encerrado: false,
    ...momento,
    etapas,
    // Contrato assinado: a situação antiga de cada banco só confundiria.
    bancos: fechado ? [] : bancos.map((b) => (b.tom === dito ? { ...b, detalhe: null } : b)),
  };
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
