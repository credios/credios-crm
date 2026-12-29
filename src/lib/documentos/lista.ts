// Lista de documentos de cada cliente — FONTE ÚNICA (owner, 25/12/2026).
// A página do cliente (src/lib/portal/checklist.ts), o pedido pelo WhatsApp e a
// conferência da Heloísa (essenciais.ts) saem todos daqui.
//
// Três fases:
//  - "inicial": com estes a análise começa. É a lista que a Heloísa manda quando
//    o cliente prefere o WhatsApp, e é ela que define "documentação completa";
//  - "depois": necessários, mas podem ficar para quando o cliente já estiver
//    falando com o consultor (certidão, comprovante de residência, faturamento);
//  - "ajuda": opcionais que facilitam a análise e às vezes são exigidos.
//
// Nada é obrigatório na página: o cliente manda o que tem, aos poucos.
// As CHAVES não podem mudar: são o `tipo` do que já está em lead_documentos.
// Puro (sem banco): tests/documentos-lista.test.ts.

export type CategoriaDoc = "titular" | "renda" | "estado_civil" | "conjuge" | "imovel";
export type FaseDoc = "inicial" | "depois" | "ajuda";

export type ItemLista = {
  key: string;
  categoria: CategoriaDoc;
  fase: FaseDoc;
  /** Nome curto (página, status, timeline). */
  rotulo: string;
  /** Explicação de uma linha na página. */
  descricao: string;
  /** Como aparece no pedido por WhatsApp. */
  pedido: string;
  /** Outras chaves que valem como este item (documento antigo ou parecido). */
  aceita?: string[];
  maxArquivos?: number;
  /** Não é arquivo: o cliente escreve (telefone e e-mail do cônjuge). */
  dado?: boolean;
  /** Com que o contato NÃO será usado, dito sempre que ele é solicitado. */
  sossego?: string;
};

export type PerfilDocs = {
  estadoCivil: string | null;
  conjugeCompoeRenda: boolean | null;
  ocupacao?: string | null;
  tipoPessoa?: string | null;
  situacaoImovel?: string | null;
  saldoDevedorCentavos?: number | null;
  tipoImovel?: string | null;
  /** leads.imovel_titular: "proprio" | "empresa_holding" | "familiar". */
  imovelTitular?: string | null;
  /** O que ele contou no WhatsApp (leads.qualif_titularidade): só o cônjuge como dono muda a lista. */
  titularidadeNaConversa?: string | null;
  conjugeOcupacao?: string | null;
  conjugeWhatsapp?: string | null;
  conjugeEmail?: string | null;
};

export type EstadoCivil = "solteiro" | "casado" | "uniao" | "divorciado" | "viuvo" | "desconhecido";
export type Ocupacao = "empresario" | "clt" | "servidor" | "aposentado" | "autonomo" | "desconhecida";

export const MAX_FOTOS_IMOVEL = 10;
/** Teto por item, para o cliente não mandar o mesmo arquivo dezenas de vezes. */
export const MAX_ARQUIVOS_POR_ITEM = 20;
/** Quem manda tudo junto: cabe um dossiê inteiro fotografado, página por página. */
export const MAX_ARQUIVOS_DE_UMA_VEZ = 40;

export function normEstadoCivil(v: string | null | undefined): EstadoCivil {
  switch ((v ?? "").trim()) {
    case "Solteiro(a)":
      return "solteiro";
    case "Casado(a)":
      return "casado";
    case "União Estável":
      return "uniao";
    case "Divorciado(a)":
      return "divorciado";
    case "Viúvo(a)":
      return "viuvo";
    default:
      return "desconhecido";
  }
}

export function normOcupacao(v: string | null | undefined): Ocupacao {
  switch ((v ?? "").trim()) {
    case "Empresário":
      return "empresario";
    case "CLT":
      return "clt";
    // O site grava "Funcionário Público"; o CRM usa "Servidor Público".
    case "Servidor Público":
    case "Funcionário Público":
      return "servidor";
    case "Aposentado":
      return "aposentado";
    case "Autônomo":
      return "autonomo";
    default:
      return "desconhecida";
  }
}

const ehPj = (p: PerfilDocs) => p.tipoPessoa === "Pessoa Jurídica";
const financiado = (p: PerfilDocs) =>
  /financ/i.test(p.situacaoImovel ?? "") || (p.saldoDevedorCentavos ?? 0) > 0;
const ehTerreno = (p: PerfilDocs) => /terreno|lote/i.test(p.tipoImovel ?? "");

const EXTRATO_DESCRICAO = "Da conta que você mais usa. Dá para baixar em PDF no aplicativo do banco.";

/** Como a conversa registra o imóvel que é do marido ou da esposa. */
export const DONO_CONJUGE = "no nome do cônjuge";

function pedeConjuge(p: Pick<PerfilDocs, "estadoCivil" | "conjugeCompoeRenda">): boolean {
  const civil = normEstadoCivil(p.estadoCivil);
  return civil === "casado" || civil === "uniao" || p.conjugeCompoeRenda === true;
}

/** Telefone e e-mail do cônjuge: guardados no cadastro (leads.conjuge_whatsapp e conjuge_email). */
export const CHAVE_CONTATO = "conjuge_contato";

/** "nem a Credios nem os bancos ligam ou escrevem para o seu cônjuge" */
export const ninguemProcura = (quem: string) => `nem a Credios nem os bancos ligam ou escrevem para ${quem}`;

/**
 * Os bancos pedem telefone e e-mail de cada pessoa no cadastro (Inter e
 * Creditas não deixam seguir sem os do cônjuge), por isso entram sempre na
 * lista de quem tem cônjuge (owner, 29/12/2026). Não seguram a análise:
 * "documentação completa" continua sendo só sobre os documentos. Todo lugar que
 * solicita o contato diz junto o `sossego`: ninguém procura o cônjuge (owner,
 * 29/12/2026).
 */
function contatoDoConjuge(p: PerfilDocs): ItemLista {
  const civil = normEstadoCivil(p.estadoCivil);
  // Solteiro que soma a renda de outra pessoa: ela não é cônjuge de ninguém.
  const outraPessoa = civil === "solteiro" || civil === "divorciado" || civil === "viuvo";
  const nome = ehPj(p)
    ? { rotulo: "do cônjuge do sócio", pedido: "do cônjuge do sócio", para: "o cônjuge do sócio" }
    : outraPessoa
      ? { rotulo: "de quem soma a renda com você", pedido: "de quem soma a renda com você", para: "essa pessoa" }
      : { rotulo: "do cônjuge", pedido: "do seu cônjuge", para: "o seu cônjuge" };
  return {
    key: CHAVE_CONTATO,
    categoria: "conjuge",
    fase: "inicial",
    rotulo: `Telefone e e-mail ${nome.rotulo}`,
    descricao: "Os bancos pedem um contato de cada pessoa no cadastro.",
    sossego: ninguemProcura(nome.para),
    pedido: `Telefone e e-mail ${nome.pedido}`,
    dado: true,
  };
}

/** O imóvel é do marido ou da esposa, e o documento dessa pessoa já está na lista. */
export function conjugeEhODono(p: Pick<PerfilDocs, "estadoCivil" | "conjugeCompoeRenda" | "titularidadeNaConversa">): boolean {
  return p.titularidadeNaConversa === DONO_CONJUGE && pedeConjuge(p);
}

function identidade(p: PerfilDocs): ItemLista[] {
  const pj = ehPj(p);
  const itens: ItemLista[] = [
    {
      key: "identidade",
      categoria: "titular",
      fase: "inicial",
      rotulo: pj ? "RG ou CNH dos sócios" : "Seu RG ou CNH",
      descricao: pj ? "De cada sócio da empresa, frente e verso." : "Foto da frente e do verso, ou o PDF da CNH digital.",
      pedido: pj ? "RG ou CNH dos sócios" : "Seu RG ou CNH",
    },
  ];
  if (pedeConjuge(p)) {
    itens.push({
      key: "conjuge_identidade",
      categoria: "conjuge",
      fase: "inicial",
      rotulo: pj ? "RG ou CNH do cônjuge do sócio" : "RG ou CNH do cônjuge",
      descricao: "O cônjuge participa da operação, por isso precisamos identificar os dois.",
      pedido: pj ? "RG ou CNH do cônjuge do sócio" : "RG ou CNH do seu cônjuge",
      // Já tinha mandado como "dono do imóvel" antes de contar que é o cônjuge.
      ...(conjugeEhODono(p) ? { aceita: ["proprietario_identidade"] } : {}),
    });
    itens.push(contatoDoConjuge(p));
  }
  return itens;
}

function renda(p: PerfilDocs): ItemLista[] {
  const pj = ehPj(p);
  const itens: ItemLista[] = [
    {
      key: "irpf",
      categoria: "renda",
      fase: "inicial",
      rotulo: pj ? "Imposto de Renda dos sócios" : "Seu Imposto de Renda",
      descricao: "A última declaração completa e o recibo de entrega.",
      pedido: pj
        ? "Última declaração de Imposto de Renda dos sócios, completa, com o recibo de entrega"
        : "Sua última declaração de Imposto de Renda, completa, com o recibo de entrega",
    },
  ];
  if (!pj) {
    itens.push({
      key: "extratos_bancarios",
      categoria: "renda",
      fase: "inicial",
      rotulo: "Seus extratos bancários (3 meses)",
      descricao: EXTRATO_DESCRICAO,
      pedido: "Seus extratos bancários dos últimos 3 meses",
    });
  }

  const ocup = normOcupacao(p.ocupacao);
  if (!pj && (ocup === "clt" || ocup === "servidor" || ocup === "aposentado")) {
    const nome = {
      clt: { rotulo: "Seus 3 últimos holerites", descricao: "Os três mais recentes." },
      servidor: { rotulo: "Seus 3 últimos contracheques", descricao: "Os três mais recentes." },
      aposentado: {
        rotulo: "Seus 3 últimos comprovantes do benefício",
        descricao: "Do INSS ou da previdência. No Meu INSS, é o “Extrato de pagamento”.",
      },
    }[ocup];
    itens.push({ key: "holerites", categoria: "renda", fase: "inicial", ...nome, pedido: nome.rotulo });
  }

  if (pj || ocup === "empresario") {
    itens.push(
      {
        key: "contrato_social",
        categoria: "renda",
        fase: "inicial",
        rotulo: "Contrato social da empresa",
        descricao: "A última alteração consolidada.",
        pedido: "Contrato social da empresa (última alteração consolidada)",
      },
      {
        key: "extrato_pj",
        categoria: "renda",
        fase: "inicial",
        rotulo: "Extratos da empresa (3 meses)",
        descricao: "Da conta com mais movimento.",
        pedido: "Extratos bancários da empresa dos últimos 3 meses",
      },
      {
        key: "declaracao_faturamento",
        categoria: "renda",
        // Empresa que pede o crédito: o faturamento é a renda da operação.
        fase: pj ? "inicial" : "depois",
        rotulo: "Declaração de faturamento (12 meses)",
        descricao: "Dos últimos 12 meses, assinada pelo contador.",
        pedido: "Declaração de faturamento dos últimos 12 meses, assinada pelo contador",
      },
      {
        key: "balanco_dre",
        categoria: "renda",
        fase: "ajuda",
        rotulo: "Balanço e DRE do último ano",
        descricao: "O contador da empresa costuma ter os dois prontos.",
        pedido: "Balanço e DRE do último ano",
      },
      {
        key: "balancete",
        categoria: "renda",
        fase: "ajuda",
        rotulo: "Balancete atualizado",
        descricao: "Do ano em andamento.",
        pedido: "Balancete atualizado",
      },
    );
  }

  if (p.conjugeCompoeRenda === true) itens.push(...rendaConjuge(p.conjugeOcupacao));
  return itens;
}

/** Quem compõe renda: IR, extratos e o comprovante da ocupação. */
function rendaConjuge(ocupacao: string | null | undefined): ItemLista[] {
  const itens: ItemLista[] = [
    {
      key: "conjuge_irpf",
      categoria: "conjuge",
      fase: "inicial",
      rotulo: "Imposto de Renda do cônjuge",
      descricao: "A última declaração completa e o recibo de entrega.",
      pedido: "Declaração de Imposto de Renda com o recibo, de quem vai compor a renda com você",
    },
    {
      key: "conjuge_extratos",
      categoria: "conjuge",
      fase: "inicial",
      rotulo: "Extratos bancários do cônjuge (3 meses)",
      descricao: "Da conta com mais movimento.",
      pedido: "Extratos bancários dos últimos 3 meses, de quem vai compor a renda com você",
    },
  ];
  const ocup = normOcupacao(ocupacao);
  if (ocup === "clt" || ocup === "servidor") {
    const nome = ocup === "clt" ? "holerites" : "contracheques";
    itens.push({
      key: "conjuge_holerites",
      categoria: "conjuge",
      fase: "inicial",
      rotulo: `3 últimos ${nome} do cônjuge`,
      descricao: "Os três mais recentes.",
      pedido: `3 últimos ${nome} do cônjuge`,
      aceita: ["conjuge_proventos"],
    });
  } else if (ocup === "aposentado") {
    itens.push({
      key: "conjuge_proventos",
      categoria: "conjuge",
      fase: "inicial",
      rotulo: "3 últimos comprovantes do benefício do cônjuge",
      descricao: "Do INSS ou da previdência.",
      pedido: "3 últimos comprovantes do benefício do cônjuge",
      aceita: ["conjuge_holerites"],
    });
  } else if (ocup === "empresario") {
    itens.push(
      {
        key: "conjuge_contrato_social",
        categoria: "conjuge",
        fase: "inicial",
        rotulo: "Contrato social da empresa do cônjuge",
        descricao: "A última alteração consolidada.",
        pedido: "Contrato social da empresa do cônjuge (última alteração consolidada)",
      },
      {
        key: "conjuge_extrato_pj",
        categoria: "conjuge",
        fase: "inicial",
        rotulo: "Extratos da empresa do cônjuge (3 meses)",
        descricao: "Da conta com mais movimento.",
        pedido: "Extratos bancários da empresa do cônjuge dos últimos 3 meses",
      },
      {
        key: "conjuge_declaracao_faturamento",
        categoria: "conjuge",
        fase: "depois",
        rotulo: "Faturamento da empresa do cônjuge (12 meses)",
        descricao: "Declaração dos últimos 12 meses, assinada pelo contador.",
        pedido: "Declaração de faturamento da empresa do cônjuge (12 meses), assinada pelo contador",
      },
      {
        key: "conjuge_balanco_dre",
        categoria: "conjuge",
        fase: "ajuda",
        rotulo: "Balanço e DRE da empresa do cônjuge",
        descricao: "Do último ano.",
        pedido: "Balanço e DRE da empresa do cônjuge (último ano)",
      },
    );
  }
  return itens;
}

function imovel(p: PerfilDocs): ItemLista[] {
  const itens: ItemLista[] = [
    {
      key: "matricula",
      categoria: "imovel",
      fase: "inicial",
      rotulo: "Matrícula do imóvel",
      // Antiga ou de simples conferência serve para começar (owner, 24/12/2026).
      descricao: "Com todas as páginas. Pode ser a que você já tem, mesmo antiga.",
      pedido: "Matrícula do imóvel, com todas as páginas (pode ser a que você já tem)",
    },
    {
      key: "iptu",
      categoria: "imovel",
      fase: "inicial",
      rotulo: "Capa do IPTU",
      descricao: "A página com o endereço e a metragem do imóvel.",
      pedido: "Capa do IPTU, a página com o endereço e a metragem",
    },
  ];
  if (financiado(p)) {
    itens.push({
      key: "saldo_devedor",
      categoria: "imovel",
      fase: "inicial",
      rotulo: "Saldo devedor do financiamento",
      descricao: "O extrato ou uma tela do aplicativo do banco com o valor que falta pagar.",
      pedido: "Saldo devedor do financiamento do imóvel (extrato ou tela do aplicativo do banco)",
    });
  }
  if (ehTerreno(p)) {
    itens.push({
      key: "quitacao_loteadora",
      categoria: "imovel",
      fase: "inicial",
      rotulo: "Quitação com a loteadora",
      descricao: "O termo ou recibo que mostra que o lote está pago.",
      pedido: "Comprovante de quitação do lote com a loteadora",
    });
  }
  // O dono é o cônjuge, e o RG dele já está na lista: pedir "o do dono" era pedir
  // o mesmo papel duas vezes ("é 2 RG dela?", simulação de 29/12/2026).
  if (p.imovelTitular === "familiar" && !conjugeEhODono(p)) {
    itens.push({
      key: "proprietario_identidade",
      categoria: "imovel",
      fase: "inicial",
      rotulo: "RG ou CNH do dono do imóvel",
      descricao: "E do cônjuge do dono, se for casado. Quem é dono assina como garantidor.",
      pedido: "RG ou CNH do dono do imóvel (e do cônjuge do dono, se for casado)",
    });
  }
  if (p.imovelTitular === "empresa_holding") {
    itens.push({
      key: "proprietaria_contrato_social",
      categoria: "imovel",
      fase: "inicial",
      rotulo: `Contrato social da empresa dona do imóvel${ehPj(p) || normOcupacao(p.ocupacao) === "empresario" ? " (se for outra)" : ""}`,
      descricao: "A última alteração consolidada. Se for a mesma empresa de antes, pode pular.",
      pedido: "Contrato social da empresa dona do imóvel",
      aceita: ["contrato_social"],
    });
  }
  return itens;
}

function depois(p: PerfilDocs): ItemLista[] {
  const itens: ItemLista[] = [
    {
      key: "comprovante_residencia",
      categoria: "titular",
      fase: "depois",
      rotulo: "Comprovante de residência",
      descricao: "Conta de luz, água, telefone ou internet dos últimos 3 meses.",
      pedido: "Comprovante de residência (conta dos últimos 3 meses)",
    },
  ];
  const civil = normEstadoCivil(p.estadoCivil);
  const certidao = (key: string, rotulo: string, descricao: string): ItemLista => ({
    key,
    categoria: "estado_civil",
    fase: "depois",
    rotulo,
    descricao,
    pedido: rotulo,
  });
  if (civil === "solteiro") {
    itens.push(certidao("certidao_nascimento", "Certidão de nascimento", "Confirma o seu estado civil no contrato."));
  } else if (civil === "casado") {
    itens.push(certidao("certidao_casamento", "Certidão de casamento", "Confirma o regime de bens no contrato."));
  } else if (civil === "uniao") {
    itens.push(
      certidao(
        "certidao_casamento",
        "Escritura ou declaração de união estável",
        "Se vocês não têm, o consultor orienta como fazer.",
      ),
    );
  } else if (civil === "divorciado") {
    itens.push(
      certidao(
        "certidao_averbada",
        "Certidão de casamento com o divórcio averbado",
        "O cartório onde foi o casamento emite com a averbação.",
      ),
    );
  } else if (civil === "viuvo") {
    // Lei 6.015/73, art. 107: o óbito é ANOTADO no assento de casamento.
    itens.push(
      certidao(
        "certidao_averbada",
        "Certidão de casamento com a anotação do óbito",
        "Se a sua ainda não tem a anotação, serve a certidão de casamento junto com a de óbito.",
      ),
    );
  }
  return itens;
}

const FOTOS: ItemLista = {
  key: "fotos_imovel",
  categoria: "imovel",
  fase: "ajuda",
  rotulo: "Fotos do imóvel",
  descricao: "Fachada, sala, quartos, cozinha e a rua. Até 10 fotos.",
  pedido: "Fotos do imóvel (até 10)",
  maxArquivos: MAX_FOTOS_IMOVEL,
};

/** Tudo que este cliente pode mandar, na ordem da página. */
export function listaDocumentos(p: PerfilDocs): ItemLista[] {
  const todos = [...identidade(p), ...renda(p), ...imovel(p), ...depois(p), FOTOS];
  const ordem: Record<FaseDoc, number> = { inicial: 0, depois: 1, ajuda: 2 };
  // `sort` é estável: dentro da fase vale a ordem em que foram montados.
  return todos.sort((a, b) => ordem[a.fase] - ordem[b.fase]);
}

/** Lista inicial: a do WhatsApp e a que define "documentação completa". */
export function listaInicial(p: PerfilDocs): ItemLista[] {
  return listaDocumentos(p).filter((i) => i.fase === "inicial");
}

/** O documento guardado com este `tipo` vale para o item? */
export function valePara(item: Pick<ItemLista, "key" | "aceita">, tipo: string): boolean {
  return tipo === item.key || !!item.aceita?.includes(tipo);
}

/**
 * Arquivo sem item escolhido: pedido avulso ou "mandar tudo de uma vez". A
 * leitura (leitura.ts) põe cada um no documento certo; o que ela não reconhece
 * fica aqui.
 */
export const CHAVE_OUTROS = "outros";

/** Todas as chaves de ARQUIVO que a página pode gravar (validação do envio). */
export const CHAVES_CONHECIDAS: ReadonlySet<string> = new Set([
  "identidade",
  "conjuge_identidade",
  "irpf",
  "extratos_bancarios",
  "holerites",
  "contrato_social",
  "extrato_pj",
  "declaracao_faturamento",
  "balanco_dre",
  "balancete",
  "conjuge_irpf",
  "conjuge_extratos",
  "conjuge_holerites",
  "conjuge_proventos",
  "conjuge_contrato_social",
  "conjuge_extrato_pj",
  "conjuge_declaracao_faturamento",
  "conjuge_balanco_dre",
  "matricula",
  "iptu",
  "saldo_devedor",
  "quitacao_loteadora",
  "proprietario_identidade",
  "proprietaria_contrato_social",
  "comprovante_residencia",
  "certidao_nascimento",
  "certidao_casamento",
  "certidao_averbada",
  "fotos_imovel",
  // Só em cadastros antigos.
  "doc_socio_adm",
  CHAVE_OUTROS,
]);
