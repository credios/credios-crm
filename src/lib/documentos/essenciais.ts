// Documentação ESSENCIAL que a Heloísa pede (decisão do owner, 26/11/2026).
// É o mínimo pra uma análise de crédito preliminar — vale pra todos:
//
//  - matrícula atualizada do imóvel (certidão de ônus reais, até 30 dias)
//  - capa do IPTU (metragem, área construída)
//  - RG ou CNH do titular — e do cônjuge, se casado/união estável
//  - Imposto de Renda do titular: declaração completa + recibo de entrega
//  - extratos bancários dos últimos 3 meses
//  - quem compõe renda (o cônjuge, no CRM): também IR e extratos
//
// Chaves iguais às do portal de documentos (src/lib/portal/checklist.ts)
// sempre que existem lá — o que chega pelo WhatsApp aparece no portal e
// vice-versa. Puro (sem banco): testado em tests/documentos-essenciais.test.ts.

export type PessoaDoc = "titular" | "conjuge" | "imovel";

export type ItemEssencial = {
  key: string;
  categoria: "titular" | "conjuge" | "imovel";
  /** Como o item aparece no pedido ao cliente. */
  pedido: string;
  /** Nome curto (status, timeline). */
  rotulo: string;
};

export type PerfilDocs = {
  estadoCivil: string | null;
  conjugeCompoeRenda: boolean | null;
};

/** Documento já no lead (lead_documentos), com o que a leitura da IA achou. */
export type DocRecebido = {
  tipo: string;
  rotulo: string;
  /** Só pra docs lidos pela IA: dá pra ler? */
  legivel?: boolean | null;
  /** Só pra docs lidos pela IA: data de emissão (YYYY-MM-DD). */
  emissao?: string | null;
  /** Matrícula lida pela IA: o arquivo traz o fecho da certidão? */
  fecho?: boolean | null;
};

const CASADO = new Set(["Casado(a)", "União Estável"]);

/** Matrícula vale por 30 dias (exigência dos bancos). */
export const MATRICULA_VALIDADE_DIAS = 30;

/** Itens essenciais deste cliente, na ordem do pedido. */
export function itensEssenciais(p: PerfilDocs): ItemEssencial[] {
  const casado = CASADO.has((p.estadoCivil ?? "").trim());
  const compoe = p.conjugeCompoeRenda === true;
  const itens: ItemEssencial[] = [
    {
      key: "matricula",
      categoria: "imovel",
      rotulo: "Matrícula do imóvel",
      pedido: "Matrícula atualizada do imóvel (certidão de ônus reais, emitida há no máximo 30 dias)",
    },
    {
      key: "iptu",
      categoria: "imovel",
      rotulo: "Capa do IPTU",
      pedido: "Capa do IPTU do imóvel (a parte com metragem e área construída)",
    },
    { key: "identidade", categoria: "titular", rotulo: "Seu RG ou CNH", pedido: "Seu RG ou CNH" },
  ];
  if (casado || compoe) {
    itens.push({
      key: "conjuge_identidade",
      categoria: "conjuge",
      rotulo: "RG ou CNH do cônjuge",
      pedido: "RG ou CNH do seu cônjuge",
    });
  }
  itens.push(
    {
      key: "irpf",
      categoria: "titular",
      rotulo: "Seu Imposto de Renda",
      pedido: "Sua última declaração de Imposto de Renda completa + o recibo de entrega",
    },
    {
      key: "extratos_bancarios",
      categoria: "titular",
      rotulo: "Seus extratos (3 meses)",
      pedido: "Seus extratos bancários dos últimos 3 meses",
    },
  );
  if (compoe) {
    itens.push(
      {
        key: "conjuge_irpf",
        categoria: "conjuge",
        rotulo: "Imposto de Renda do cônjuge",
        pedido: "Declaração de Imposto de Renda + recibo de quem vai compor a renda com você",
      },
      {
        key: "conjuge_extratos",
        categoria: "conjuge",
        rotulo: "Extratos do cônjuge (3 meses)",
        pedido: "Extratos bancários dos últimos 3 meses de quem vai compor a renda com você",
      },
    );
  }
  return itens;
}

export type StatusItem = ItemEssencial & {
  ok: boolean;
  /** Por que ainda não está ok (quando chegou algo, mas não serve). */
  pendencia: string | null;
};

function diasDesde(iso: string, hoje: Date): number {
  const d = new Date(`${iso}T12:00:00-03:00`);
  return Math.floor((hoje.getTime() - d.getTime()) / 86_400_000);
}

const RE_IR_DECLARACAO = /declara/i;
const RE_IR_RECIBO = /recibo/i;

/**
 * Situação de cada item essencial. Regras:
 *  - arquivo ilegível (lido pela IA) não conta;
 *  - matrícula com emissão conhecida há mais de 30 dias não conta;
 *  - IR lido pela IA precisa da declaração E do recibo (portal: um item só,
 *    o cliente sobe os dois juntos — conta como completo);
 *  - IR dispensado quando o cliente diz que não declara.
 */
export function statusEssenciais(
  perfil: PerfilDocs,
  docs: DocRecebido[],
  opts: { irDispensado?: { titular?: boolean; conjuge?: boolean }; hoje?: Date } = {},
): StatusItem[] {
  const hoje = opts.hoje ?? new Date();
  return itensEssenciais(perfil).map((item) => {
    const doTipo = docs.filter((d) => d.tipo === item.key);
    const legiveis = doTipo.filter((d) => d.legivel !== false);

    if (item.key === "irpf" || item.key === "conjuge_irpf") {
      const dispensado =
        item.key === "irpf" ? opts.irDispensado?.titular : opts.irDispensado?.conjuge;
      if (dispensado) return { ...item, ok: true, pendencia: null };
      const declaracao = legiveis.some((d) => RE_IR_DECLARACAO.test(d.rotulo) || !RE_IR_RECIBO.test(d.rotulo));
      const recibo = legiveis.some((d) => RE_IR_RECIBO.test(d.rotulo));
      if (declaracao && recibo) return { ...item, ok: true, pendencia: null };
      if (declaracao) return { ...item, ok: false, pendencia: "falta o recibo de entrega" };
      if (recibo) return { ...item, ok: false, pendencia: "falta a declaração completa" };
    } else if (item.key === "matricula") {
      // Matrícula costuma vir em várias fotos e só a página da certidão tem a
      // data: vale a data mais recente que aparecer; sem data nenhuma, conta.
      const datas = legiveis.map((d) => d.emissao).filter((e): e is string => !!e).sort();
      const maisRecente = datas[datas.length - 1];
      // Lidas pela IA e nenhuma com o fecho = faltam páginas (caso real: só a
      // primeira página, terminada em "segue no verso", passava como completa).
      // Arquivo do portal (não lido, fecho null) continua valendo.
      const faltamPaginas = legiveis.length > 0 && legiveis.every((d) => d.fecho === false);
      if (faltamPaginas) {
        return {
          ...item,
          ok: false,
          pendencia: "faltam páginas — mande todas, frente e verso, inclusive a última (com a certificação e a data)",
        };
      }
      if (legiveis.length && (!maisRecente || diasDesde(maisRecente, hoje) <= MATRICULA_VALIDADE_DIAS)) {
        return { ...item, ok: true, pendencia: null };
      }
      if (legiveis.length) {
        return { ...item, ok: false, pendencia: "a matrícula enviada tem mais de 30 dias — precisa de uma atualizada" };
      }
    } else if (legiveis.length) {
      return { ...item, ok: true, pendencia: null };
    }

    if (doTipo.length && !legiveis.length) {
      return { ...item, ok: false, pendencia: "o arquivo enviado não ficou legível" };
    }
    return { ...item, ok: false, pendencia: null };
  });
}

// Frases da IA que só anunciam a lista ou explicam como mandar — a mensagem
// anexada pelo sistema já diz isso (saía repetido; caso de 26/11/2026).
const RE_ANUNCIO_LISTA =
  /(j[áa] (te )?(mostro|passo|mando|envio|digo)|vou (te )?(mostrar|passar|mandar|enviar|dizer)|pode (me )?(mandar|enviar)[^?]*(por aqui|foto|pdf)|(segue|veja) (a lista|abaixo)|foto[^.!?]* ou [^.!?]*pdf)/i;

/** Tira da resposta da IA o que repetiria a mensagem da lista. Perguntas ficam. */
export function semAnuncioDaLista(texto: string): string {
  return texto
    .split(/\n{2,}/)
    .map((paragrafo) =>
      paragrafo
        .split(/(?<=[.!?…])\s+/)
        .filter((frase) => frase.includes("?") || !RE_ANUNCIO_LISTA.test(frase))
        .join(" ")
        .trim(),
    )
    .filter((p) => /\p{L}/u.test(p))
    .join("\n\n");
}

/** Mensagem com a lista do que falta (o cliente aceitou adiantar). */
export function msgPedidoDocumentos(faltando: StatusItem[], portalUrl: string | null): string {
  const lista = faltando
    .map((i) => `• ${i.pedido}${i.pendencia ? ` — ${i.pendencia}` : ""}`)
    .join("\n");
  return [
    "Segue o que eu preciso — pode mandar por aqui mesmo, em foto ou PDF, aos poucos se preferir:",
    lista,
    "📸 Se for foto: documento inteiro no enquadramento, com boa luz e sem reflexo. Documento de várias páginas (matrícula, Imposto de Renda, extratos), mande todas as páginas — ou o PDF, se tiver.",
    "Conforme for chegando, eu organizo tudo e te aviso o que ainda falta 🙂",
    ...(portalUrl ? [`Se preferir enviar pelo computador, use este link:\n${portalUrl}`] : []),
  ].join("\n\n");
}

/** Pergunta de fim de etapa: quer adiantar a documentação? */
export function perguntaAdiantarDocumentos(antesDaReuniao: boolean): string {
  return antesDaReuniao
    ? "Pra adiantar: quer já me mandar os documentos essenciais por aqui? Assim eles chegam organizados e analisados pra conversa com o consultor."
    : "Enquanto isso, quer adiantar e me mandar os documentos essenciais por aqui? Assim eles já ficam organizados e analisados pro consultor.";
}

// ── Destino de um arquivo lido pela IA ───────────────────────────────────────

export const TIPOS_LIDOS = [
  "matricula",
  "iptu",
  "identidade",
  "irpf_declaracao",
  "irpf_recibo",
  "extrato_bancario",
  "comprovante_renda",
  "certidao_estado_civil",
  "outro",
] as const;
export type TipoLido = (typeof TIPOS_LIDOS)[number];

export const PESSOAS_LIDAS = ["titular", "conjuge", "outra", "nao_identificado"] as const;
export type PessoaLida = (typeof PESSOAS_LIDAS)[number];

/**
 * Onde o arquivo entra nos documentos do lead (tipo = chave do portal).
 * Documento de pessoa não identificada vai pro titular — o consultor confere.
 * `null` = não é documento essencial reconhecível; fica em "Recebidos pelo
 * WhatsApp".
 */
export function destinoDocumento(
  tipo: TipoLido,
  pessoa: PessoaLida,
): { tipo: string; categoria: string; rotulo: string } | null {
  const doConjuge = pessoa === "conjuge";
  switch (tipo) {
    case "matricula":
      return { tipo: "matricula", categoria: "imovel", rotulo: "Matrícula do imóvel" };
    case "iptu":
      return { tipo: "iptu", categoria: "imovel", rotulo: "IPTU" };
    case "identidade":
      return doConjuge
        ? { tipo: "conjuge_identidade", categoria: "conjuge", rotulo: "Documento de identificação do cônjuge" }
        : { tipo: "identidade", categoria: "titular", rotulo: "Documento de identificação" };
    case "irpf_declaracao":
      return doConjuge
        ? { tipo: "conjuge_irpf", categoria: "conjuge", rotulo: "Imposto de Renda do cônjuge — declaração" }
        : { tipo: "irpf", categoria: "titular", rotulo: "Imposto de Renda — declaração" };
    case "irpf_recibo":
      return doConjuge
        ? { tipo: "conjuge_irpf", categoria: "conjuge", rotulo: "Imposto de Renda do cônjuge — recibo de entrega" }
        : { tipo: "irpf", categoria: "titular", rotulo: "Imposto de Renda — recibo de entrega" };
    case "extrato_bancario":
      return doConjuge
        ? { tipo: "conjuge_extratos", categoria: "conjuge", rotulo: "Extratos bancários do cônjuge" }
        : { tipo: "extratos_bancarios", categoria: "titular", rotulo: "Extratos bancários" };
    case "comprovante_renda":
      return doConjuge
        ? { tipo: "conjuge_holerites", categoria: "conjuge", rotulo: "Comprovante de renda do cônjuge" }
        : { tipo: "holerites", categoria: "renda", rotulo: "Comprovante de renda" };
    case "certidao_estado_civil":
      return { tipo: "certidao_casamento", categoria: "conjuge", rotulo: "Certidão de estado civil" };
    default:
      return null;
  }
}
