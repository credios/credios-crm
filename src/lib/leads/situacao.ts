// Seção "Situação" do painel de dados da ficha (plano de design, 3.2): os sinais
// que dizem em que pé o lead está, só as linhas que têm dado, cada uma levando à
// aba onde o assunto vive. Puro: a página entrega o que já carregou.

export type AbaFicha = "atividade" | "dados" | "conversa" | "credito" | "documentos";

export type LinhaSituacao = {
  chave: string;
  rotulo: string;
  valor: string;
  /** Aba a abrir ao clicar. Sem `aba`, a linha é só texto. */
  aba?: AbaFicha;
  /** "atencao" (âmbar) para o que trava um passo; "erro" (vermelho) para impeditivo. */
  tom?: "atencao" | "erro";
};

export type DadosSituacao = {
  cgi: boolean;
  isMarketing: boolean;
  isAdmin: boolean;
  encerrado: boolean;
  statusRotulo: string;
  motivoEncerramento: string | null;
  atendimento: {
    heloisaConduzindo: boolean;
    consultorNome: string | null;
    /** "dd/mm" de quando o consultor recebeu o lead. */
    desde: string | null;
  };
  /** Piloto de atendimento por IA: o cliente escolheu a Heloísa na simulação. */
  pilotoIa?: { ativo: boolean; desde: string; motivoSaida: string | null } | null;
  /** O cliente pediu para não receber mensagens automáticas. */
  mensagensParadas?: boolean;
  /** `qualif_whatsapp_status` do lead (null = a Heloísa ainda não abordou). */
  qualificacao: string | null;
  /** "terça, 10:00" da reunião marcada (ou "… · sem desfecho"). */
  reuniao: string | null;
  score: { valor: number | null; faixa: string | null } | null;
  temCpf: boolean;
  documentos: { recebidos: number; essenciais: number; algumRecebido: boolean } | null;
  preAnalise: "vermelho" | "amarelo" | "verde" | null;
  /** Contagem de bancos por status interno. */
  bancos: Record<string, number>;
  fechamento: {
    banco: string | null;
    valorLiberado: string | null;
    comissao: string | null;
    data: string | null;
  } | null;
};

const ROTULO_SEMAFORO = {
  vermelho: "Impeditivo",
  amarelo: "Com alertas",
  verde: "Sem pontos",
} as const;

const ROTULO_BANCO: Record<string, string> = {
  enviado: "enviado",
  em_analise: "em análise",
  aprovado: "aprovado",
  recusado: "recusado",
  pendencia: "com pendência",
  proposta_emitida: "proposta emitida",
};

const ORDEM_BANCO = ["aprovado", "proposta_emitida", "em_analise", "enviado", "pendencia", "recusado"];

/** "2 enviados · 1 em análise" a partir da contagem por status. */
export function resumoBancos(contagem: Record<string, number>): string | null {
  const total = Object.values(contagem).reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const partes = ORDEM_BANCO.filter((s) => (contagem[s] ?? 0) > 0).map((s) => {
    const n = contagem[s]!;
    const base = ROTULO_BANCO[s] ?? s;
    return `${n} ${n > 1 && !base.includes(" ") ? `${base}s` : base}`;
  });
  const banco = total === 1 ? "1 banco" : `${total} bancos`;
  return partes.length > 0 ? `${banco} · ${partes.join(" · ")}` : banco;
}

export function montarSituacao(d: DadosSituacao): LinhaSituacao[] {
  const linhas: LinhaSituacao[] = [];

  // Atendimento (quem atende). Marketing não vê telas operacionais.
  if (!d.isMarketing) {
    if (d.atendimento.heloisaConduzindo) {
      linhas.push({ chave: "atendimento", rotulo: "Atendimento", valor: "Heloísa", aba: "conversa" });
    } else if (d.atendimento.consultorNome) {
      linhas.push({
        chave: "atendimento",
        rotulo: "Atendimento",
        valor: `${d.atendimento.consultorNome}${d.atendimento.desde ? ` desde ${d.atendimento.desde}` : ""}`,
      });
    } else if (!d.encerrado) {
      linhas.push({ chave: "atendimento", rotulo: "Atendimento", valor: "Sem dono", tom: "atencao" });
    }
  }

  if (d.cgi && !d.isMarketing && d.pilotoIa && (d.pilotoIa.ativo || d.pilotoIa.motivoSaida)) {
    linhas.push({
      chave: "piloto-ia",
      rotulo: "Atendimento por IA",
      valor: d.pilotoIa.ativo
        ? `Escolha do cliente em ${d.pilotoIa.desde}`
        : `Encerrado em ${d.pilotoIa.desde}: ${d.pilotoIa.motivoSaida}`,
      aba: "conversa",
    });
  }

  if (!d.isMarketing && d.mensagensParadas) {
    linhas.push({
      chave: "mensagens",
      rotulo: "Mensagens automáticas",
      valor: "Paradas porque o cliente pediu",
      tom: "atencao",
    });
  }

  if (d.cgi && !d.isMarketing && d.qualificacao) {
    linhas.push({
      chave: "qualificacao",
      rotulo: "Qualificação",
      valor:
        d.qualificacao === "concluida"
          ? "Concluída"
          : d.qualificacao === "agenda"
            ? "Antes da reunião"
            : "Em andamento",
      aba: "conversa",
    });
  }

  if (d.reuniao) {
    linhas.push({ chave: "reuniao", rotulo: "Reunião", valor: d.reuniao });
  }

  if (d.cgi) {
    if (d.score && (d.score.valor != null || d.score.faixa)) {
      const partes = [d.score.valor != null ? String(d.score.valor) : null, d.score.faixa].filter(Boolean);
      linhas.push({ chave: "score", rotulo: "Score", valor: partes.join(" · "), aba: "credito" });
    } else if (!d.temCpf && !d.encerrado) {
      // Campo que trava um passo aparece aqui (decisão D9 do plano).
      linhas.push({ chave: "score", rotulo: "Score", valor: "Falta o CPF", tom: "atencao" });
    }
  }

  if (d.cgi && !d.isMarketing) {
    if (d.documentos && d.documentos.algumRecebido) {
      linhas.push({
        chave: "documentos",
        rotulo: "Documentos",
        valor: `${d.documentos.recebidos} de ${d.documentos.essenciais}`,
        aba: "documentos",
      });
    }
    if (d.preAnalise) {
      linhas.push({
        chave: "pre-analise",
        rotulo: "Pré-análise",
        valor: ROTULO_SEMAFORO[d.preAnalise],
        aba: "credito",
        tom: d.preAnalise === "vermelho" ? "erro" : d.preAnalise === "amarelo" ? "atencao" : undefined,
      });
    }
  }

  if (d.cgi && !d.isMarketing) {
    const bancos = resumoBancos(d.bancos);
    if (bancos) linhas.push({ chave: "bancos", rotulo: "Bancos", valor: bancos, aba: "credito" });
  }

  // Fechamento: o que cada perfil pode ver já vem filtrado pelo mascaramento
  // (comissão só admin; banco e valor liberado, admin e marketing).
  if (d.fechamento) {
    const f = d.fechamento;
    const partes = [f.banco, f.valorLiberado, f.data].filter(Boolean);
    if (partes.length > 0) {
      linhas.push({ chave: "fechamento", rotulo: "Fechamento", valor: partes.join(" · ") });
    }
    if (d.isAdmin && f.comissao) {
      linhas.push({ chave: "comissao", rotulo: "Comissão", valor: f.comissao });
    }
  }

  if (d.encerrado) {
    linhas.push({
      chave: "encerramento",
      rotulo: "Encerramento",
      valor: d.motivoEncerramento ? `${d.statusRotulo} · ${d.motivoEncerramento}` : d.statusRotulo,
    });
  }

  return linhas;
}
