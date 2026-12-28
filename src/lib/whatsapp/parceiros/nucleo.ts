// O turno da conversa: recebe o estado e as mensagens novas, devolve o que
// enviar e o estado seguinte. Quem decide é este código. A IA só diz o que a
// pessoa quis dizer e escreve a resposta às dúvidas, que passa por
// `verificacao.ts` antes de sair. Sem banco e sem rede: tudo vem em `deps`.

import type { DadosCadastro } from "@/lib/validators/cadastro-parceiro";
import { listaDeProdutos } from "@/lib/portal-parceiro/produtos-texto";
import { ehCortesia } from "@/lib/whatsapp/guardas";

import { assunto, textoComissao, type Assuntos, type ContextoResposta } from "./base";
import {
  aplicarLeitura,
  CAMPOS_OPCIONAIS,
  ehPj,
  esconderDocumentos,
  impressaoDosDados,
  linhasDoResumo,
  montarCadastro,
  proximoCampo,
  type Aplicacao,
} from "./campos";
import { etapaDeCadastrado, ETAPA_CONVERSA_LABEL } from "./etapas";
import { escolherAssunto, intencaoDeParceria, pediuExclusao, pediuParada, semAcento } from "./intencao";
import {
  completarLeitura,
  LEITURA_VAZIA,
  leituraVazia,
  lerPorRegra,
  type Leitura,
  type Pedido,
} from "./leitura";
import * as T from "./textos";
import type {
  AvisoEquipe,
  CampoColeta,
  Controle,
  DepsTurno,
  EstadoConversa,
  FalaHistorico,
  MensagemRecebida,
  SituacaoParceiro,
} from "./tipos";
import { apararResposta, falaDeCondominio, valoresEmReais, violacoes } from "./verificacao";

export type Turno = {
  estado: EstadoConversa;
  /** Uma mensagem de WhatsApp por item. Vazio = nada a dizer. */
  mensagens: string[];
  avisos: AvisoEquipe[];
};

const HORA = 60 * 60 * 1000;
/** Depois disso a pessoa "voltou": a conversa retoma de onde parou. */
const VOLTOU_APOS_MS = 12 * HORA;
/** Link de acesso repetido em seguida só confunde: vale o que acabou de sair. */
const ACESSO_INTERVALO_MS = 10 * 60 * 1000;
const MAX_ASSUNTOS = 3;
const MAX_DUVIDAS_FORA = 3;

const junta = (...partes: (string | null | undefined | false)[]) => partes.filter(Boolean).join("\n\n");

/** O que acabou de ser perguntado: dá sentido a um "sim" ou a um nome solto. */
type Pergunta = CampoColeta | "produto" | "canal" | "confirmacao";
export function perguntaAberta(e: EstadoConversa): Pergunta | null {
  switch (e.etapa) {
    case "produto":
      return "produto";
    case "canal":
    case "link":
      return "canal";
    case "coleta":
      return proximoCampo(e.dados, e.controle);
    case "confirmacao":
      return "confirmacao";
    default:
      return null;
  }
}

const MOTIVO: Record<T.MotivoPessoa, string> = {
  pedido: "Pediu para falar com uma pessoa",
  percentual: "Quer negociar o percentual",
  reclamacao: "Fez uma reclamação",
  juridico: "Dúvida jurídica ou de imposto",
  entendimento: "A Heloísa não entendeu duas mensagens seguidas",
  alterar_cadastro: "Quer mudar o cadastro",
  acesso: "O acesso ao portal não pôde ser reenviado",
  cadastro: "Precisa de ajuda com o cadastro",
  exclusao: "Pediu a exclusão dos dados (LGPD)",
  falha: "Falha ao concluir o cadastro",
};

const PEDIDO_PARA_PESSOA: Partial<Record<Pedido, T.MotivoPessoa>> = {
  reclamacao: "reclamacao",
  falar_com_pessoa: "pedido",
  negociar_percentual: "percentual",
  juridico_ou_imposto: "juridico",
};

export async function conduzirTurno(
  inicial: EstadoConversa,
  lote: MensagemRecebida[],
  historico: FalaHistorico[],
  deps: DepsTurno,
): Promise<Turno> {
  const e: EstadoConversa = {
    ...inicial,
    dados: { ...inicial.dados },
    controle: { ...inicial.controle, vezes: { ...inicial.controle.vezes } },
  };
  const c: Controle = e.controle;
  const agora = deps.agora();
  const prazosCondominio = await deps.prazosCondominio();
  const texto = lote.map((m) => m.texto.trim()).filter(Boolean).join("\n");
  const avisos: AvisoEquipe[] = [];
  const fim = (...mensagens: string[]): Turno => ({ estado: e, mensagens: mensagens.filter(Boolean), avisos });

  const avisar = (tipo: AvisoEquipe["tipo"], motivo: string, semEmail = false) =>
    avisos.push({ tipo, motivo, trecho: esconderDocumentos(texto).slice(0, 300), ...(semEmail ? { semEmail } : {}) });

  /** Uma pessoa assume. A conversa automática se cala até ela devolver ou o prazo passar. */
  const passar = async (m: T.MotivoPessoa, o: { motivo?: string; semEmail?: boolean; texto?: string } = {}) => {
    e.situacao = "humano";
    e.humanoDesde = agora;
    e.humanoMotivo = o.motivo ?? MOTIVO[m];
    e.falhas = 0;
    c.errosSeguidos = 0;
    c.apresentou = true;
    avisar("passou", e.humanoMotivo, o.semEmail);
    const contato = await deps.contato().catch(() => null);
    return fim(o.texto ?? T.passarParaPessoa(m, contato));
  };

  // ── 1. Apagar os dados é com a equipe; "pare" é uma confirmação e silêncio ─
  if (lote.some((m) => pediuExclusao(m.texto))) return passar("exclusao");
  if (lote.some((m) => pediuParada(m.texto))) {
    e.situacao = "parou";
    c.parouAqui = true;
    await deps.bloquear(e.telefone, texto);
    return fim(T.PAROU);
  }

  // ── 2. Crédito para si ou parceria? Uma pergunta, uma vez ─────────────────
  if (e.etapa === "identificacao") {
    // Sem pedido em andamento, as mensagens juntas podem já ter esclarecido.
    const esclareceu = !c.perguntouAssunto && !!c.semPedido && intencaoDeParceria(texto) === "claro";
    if (!c.perguntouAssunto && !esclareceu) {
      c.perguntouAssunto = true;
      c.perguntaDe = lote[0]!.em;
      c.saudou = true;
      return fim(c.semPedido ? `${T.SAUDACAO} ${T.PERGUNTA_ASSUNTO}` : T.PERGUNTA_ASSUNTO);
    }
    const escolha = esclareceu ? "parceiro" : escolherAssunto(texto, !c.semPedido);
    if (escolha !== "parceiro") {
      c.assunto = "credito";
      e.situacao = "concluida";
      if (escolha === "os_dois") avisar("cliente", "Também quer ser parceiro");
      return fim((await deps.passarParaCliente(e, c.perguntaDe ?? lote[0]!.em)) ? "" : T.QUER_CREDITO);
    }
    c.assunto = "parceiro";
    e.etapa = "apresentacao";
  }

  // ── 3. Cadastro de quem escreve ───────────────────────────────────────────
  let situacao: SituacaoParceiro | null = null;
  if (e.parceiroId) {
    situacao = await deps.situacaoParceiro(e.parceiroId);
    if (!situacao) e.parceiroId = null;
  }
  if (situacao?.bloqueio) return passar("cadastro", { motivo: `Cadastro ${situacao.bloqueio}` });
  const cadastrado = situacao && !situacao.candidato ? situacao : null;
  if (cadastrado) {
    e.etapa = !cadastrado.temSenha
      ? "aguardando_senha"
      : cadastrado.contratoAssinado
        ? "ativo"
        : "aguardando_assinatura";
  } else if (etapaDeCadastrado(e.etapa)) {
    // O cadastro foi apagado ou desligado desta conversa: começa de novo.
    e.etapa = "apresentacao";
  }

  const voltou =
    !!c.pausou || (!!e.ultimaEnviadaEm && agora.getTime() - e.ultimaEnviadaEm.getTime() > VOLTOU_APOS_MS);
  const jaPausou = !!c.pausou;
  c.pausou = false;

  let l: Leitura = LEITURA_VAZIA;
  let ap: Aplicacao = { dados: e.dados, novos: [], trocados: [], erros: [] };

  // ── 4. Só áudio que não deu para ouvir, figurinha ou arquivo ──────────────
  if (!texto) {
    const anexos = new Set(lote.map((m) => m.anexo));
    if (anexos.has("audio")) return fim(junta(saudacao(), T.AUDIO_SEM_TEXTO));
    if (anexos.has("arquivo")) {
      if (cadastrado) {
        avisar("pergunta", "Mandou um arquivo pelo WhatsApp");
        return fim(junta(saudacao(), T.ARQUIVO_PARA_A_EQUIPE));
      }
      if (c.apresentou) return fim(junta(T.ARQUIVO_SEM_TEXTO, await seguir()));
      return fim(...(await avancar([])));
    }
    // Figurinha não pede resposta; no meio do cadastro, a pergunta volta.
    if (cadastrado && c.apresentou) return fim();
    return fim(...(cadastrado ? [situacaoAtual(cadastrado, true)] : await avancar([])));
  }

  // "Obrigado" logo depois da nossa resposta encerra o assunto. "Sim" e
  // cumprimento não entram: um responde, o outro começa conversa.
  const encerrou =
    c.apresentou &&
    !!e.ultimaEnviadaEm &&
    ehCortesia(texto) &&
    !/\b(sim|bom dia|boa tarde|boa noite)\b/.test(semAcento(texto));
  if (encerrou && jaPausou) c.pausou = true;
  if (encerrou && (jaPausou || (!voltou && (cadastrado || e.etapa === "link")))) return fim();

  // ── 5. O que a pessoa quis dizer ──────────────────────────────────────────
  const aberta = cadastrado ? null : perguntaAberta(e);
  let semIa = false;
  try {
    l = completarLeitura(await deps.interpretar({ contexto: contexto(), historico, mensagem: texto }), texto);
  } catch (err) {
    deps.registrarFalha("IA indisponível, seguindo pelo texto fixo", err);
    l = lerPorRegra(texto, aberta);
    semIa = true;
  }

  const campo = aberta && aberta !== "produto" && aberta !== "canal" && aberta !== "confirmacao" ? aberta : null;
  if (!cadastrado) ap = aplicarLeitura(e.dados, l, texto, campo);
  e.dados = ap.dados;
  const mudou = ap.novos.length > 0 || ap.trocados.length > 0;

  // ── 6. Pedidos que saem do roteiro ────────────────────────────────────────
  for (const p of Object.keys(PEDIDO_PARA_PESSOA) as Pedido[]) {
    if (l.pedidos.includes(p)) return passar(PEDIDO_PARA_PESSOA[p]!);
  }
  if (cadastrado && l.pedidos.includes("alterar_cadastro")) return passar("alterar_cadastro");
  if (l.pedidos.includes("sem_interesse")) {
    // Encerrar uma parceria que já existe é com a equipe.
    if (cadastrado) return passar("pedido", { motivo: "Quer encerrar a parceria" });
    e.situacao = "concluida";
    return fim(T.SEM_INTERESSE);
  }
  if (l.pedidos.includes("credito_proprio") && !mudou) {
    if (await deps.passarParaCliente(e, lote[0]!.em)) {
      c.assunto = "credito";
      e.situacao = "concluida";
      return fim();
    }
    return fim(junta(saudacao(), T.QUER_CREDITO));
  }
  if (l.pedidos.includes("continuar_depois") && !mudou && !cadastrado) {
    c.pausou = true;
    return fim(junta(saudacao(), T.DEPOIS));
  }

  // ── 7. Não deu para entender ──────────────────────────────────────────────
  if (leituraVazia(l) && !mudou && !ehCortesia(texto) && (c.apresentou || semIa)) {
    e.falhas += 1;
    if (e.falhas >= 2) return passar("entendimento");
    // Sem a IA, uma pergunta não pode ficar sem dono.
    if (semIa && texto.includes("?")) {
      avisar("pergunta", "Pergunta para a equipe responder");
      return fim(junta(saudacao(), T.DUVIDA_PARA_A_EQUIPE, cadastrado ? "" : await seguir()));
    }
    return fim(junta(saudacao(), T.NAO_ENTENDI, cadastrado ? T.COMO_POSSO_AJUDAR : await seguir()));
  }
  e.falhas = 0;

  // ── 8. Dúvidas ────────────────────────────────────────────────────────────
  const respostas = responder();
  if (l.duvidaFora) {
    c.duvidasFora = (c.duvidasFora ?? 0) + 1;
    if (c.duvidasFora >= MAX_DUVIDAS_FORA) return passar("pedido", { motivo: "Várias perguntas para a equipe" });
    avisar("pergunta", "Pergunta para a equipe responder");
    respostas.push(T.DUVIDA_PARA_A_EQUIPE);
  }

  return cadastrado ? atenderCadastrado(cadastrado) : seguirCadastro();

  // ═════════════════════════ quem já tem cadastro ═══════════════════════════

  async function atenderCadastrado(p: SituacaoParceiro): Promise<Turno> {
    if (l.pedidos.includes("novo_acesso")) {
      if (c.acessoEm && agora.getTime() - Date.parse(c.acessoEm) < ACESSO_INTERVALO_MS) {
        return fim(T.ACESSO_JA_ENVIADO);
      }
      const acesso = await deps.reenviarAcesso(p.id);
      if (!acesso.ok) return passar("acesso");
      c.acessoEm = agora.toISOString();
      return fim(junta(saudacao(), T.acessoEnviado(acesso.via, p.emailMascarado)));
    }
    if (l.pedidos.includes("dados_de_cliente")) respostas.unshift(T.dadosSoNoPortal(deps.urlPortal()));
    if (respostas.length > 0) {
      const primeira = !c.apresentou || voltou;
      const falta = primeira && e.etapa !== "ativo" ? situacaoAtual(p, false) : "";
      return fim(junta(saudacao(), ...respostas, falta));
    }
    return fim(situacaoAtual(p, true));
  }

  function situacaoAtual(p: SituacaoParceiro, comSaudacao: boolean): string {
    const urls = { portal: deps.urlPortal(), contrato: deps.urlPortal("/contrato") };
    return junta(
      comSaudacao && saudacao(),
      T.situacaoDoCadastrado(p, urls),
      comSaudacao && p.temSenha && p.contratoAssinado && T.COMO_POSSO_AJUDAR,
    );
  }

  // ═════════════════════════ quem está se cadastrando ═══════════════════════

  async function seguirCadastro(): Promise<Turno> {
    // Fala em senha, mas este número não é o de nenhum cadastro.
    if (l.pedidos.includes("novo_acesso") && !mudou) {
      return fim(junta(saudacao(), T.recuperarNoPortal(deps.urlPortal("/recuperar-senha"))));
    }
    if (l.pedidos.includes("dados_de_cliente")) respostas.unshift(T.dadosSoNoPortal(deps.urlPortal()));

    if (l.canal) c.canal = l.canal;
    // Quem já manda os dados escolheu fazer por aqui. "Sou corretor em Blumenau"
    // é só apresentação: a escolha ainda é oferecida.
    else if (ap.erros.length > 0 || ap.novos.some((n) => !CAMPOS_OPCIONAIS.includes(n))) c.canal = "aqui";

    if (l.naoInforma && campo) {
      if (CAMPOS_OPCIONAIS.includes(campo)) c.pulou = [...new Set([...(c.pulou ?? []), campo])];
      else if (!mudou && ap.erros.length === 0) {
        c.errosSeguidos = (c.errosSeguidos ?? 0) + 1;
        if (c.errosSeguidos >= 2) return passar("cadastro");
        return fim(junta(...respostas, T.PRECISA_DO_DADO, T.AJUDA_COM_O_CAMPO));
      }
    }

    if (ap.erros.length > 0) {
      c.errosSeguidos = mudou ? 1 : (c.errosSeguidos ?? 0) + 1;
      if (c.errosSeguidos >= 3) return passar("cadastro", { motivo: "Dado do cadastro não confere" });
    } else if (mudou) c.errosSeguidos = 0;

    if (e.etapa === "confirmacao" && !mudou) {
      const claro = !/\b(nao|mas|errad[oa]|exceto|menos|so que)\b/.test(semAcento(texto));
      if (l.confirmacao === "sim" && claro && c.resumoDe === impressaoDosDados(e.dados)) {
        return cadastrar();
      }
      if (l.confirmacao === "nao") return fim(junta(...respostas, T.PERGUNTA_CORRECAO));
    }
    return fim(...(await avancar(respostas)));
  }

  /**
   * O próximo passo do roteiro, com as respostas na frente. Uma pergunta só, no
   * fim. A explicação de cada produto vai em mensagem separada.
   */
  async function avancar(respostas: string[]): Promise<string[]> {
    const primeira = !c.apresentou;
    const produtos = e.dados.produtos ?? [];
    c.apresentou = true;

    if (produtos.length === 0) {
      e.etapa = "produto";
      const vez = contar("produto");
      if (primeira && respostas.length === 0) return [T.apresentacao(true, c.saudou)];
      return primeira
        ? [T.apresentacao(false, c.saudou), junta(...respostas, T.perguntaProduto(1))]
        : [junta(retomada(respostas), ...respostas, T.perguntaProduto(vez))];
    }

    const baloes: string[] = primeira ? [T.apresentacao(false, c.saudou)] : [];
    const novos = produtos.filter((p) => !c.explicou?.includes(p));
    if (novos.length > 0) {
      if (respostas.length > 0) baloes.push(junta(...respostas));
      baloes.push(...novos.map((p) => T.remuneracao(p, c.falouComissao)));
      c.explicou = [...(c.explicou ?? []), ...novos];
      baloes.push(...(await pergunta([], true)));
    } else baloes.push(...(await pergunta(respostas, false)));
    return baloes;
  }

  /** Respostas (se houver) e a pergunta da etapa. O aviso longo vai em mensagem própria. */
  async function pergunta(respostas: string[], semRetomada: boolean): Promise<string[]> {
    const volta = semRetomada ? "" : retomada(respostas);

    if (!c.canal) {
      e.etapa = "canal";
      return [junta(volta, ...respostas, T.perguntaCanal(contar("canal")))];
    }

    if (c.canal === "link") {
      if (e.etapa !== "link" || l.canal === "link") {
        e.etapa = "link";
        return [junta(...respostas, T.linkDoCadastro(await deps.criarLink(e.id)))];
      }
      return [respostas.length > 0 ? junta(...respostas, T.RESSALVA_LINK) : T.PERGUNTA_LINK];
    }

    // Dado que não confere vem antes da próxima pergunta.
    const [erro] = ap.erros;
    if (erro) {
      e.etapa = "coleta";
      return [
        junta(
          ...respostas,
          usoDosDados(),
          T.erroDoCampo(erro, mudou),
          c.errosSeguidos === 2 && T.AJUDA_COM_O_CAMPO,
        ),
      ];
    }

    const campo = proximoComLimite();
    if (campo) {
      e.etapa = "coleta";
      const d = e.dados;
      const vez = contar(campo);
      const explica = campo === "documento" && !c.avisouDocumento;
      if (explica) c.avisouDocumento = true;
      const qual = T.perguntaCampo(campo, {
        vez,
        faltaCpf: !!d.representanteNome && !d.representanteCpf,
        faltaNome: !d.representanteNome && !!d.representanteCpf,
        faltaUf: !!d.cidade && !d.estado,
      });
      if (explica) return [junta(volta, ...respostas, T.EXPLICA_DOCUMENTO), junta(usoDosDados(), qual)];
      return [
        junta(
          volta,
          ...respostas,
          avisoDoCpf(),
          usoDosDados(),
          [reconhecimento(respostas), qual].filter(Boolean).join(" "),
        ),
      ];
    }

    // Tudo informado: a mesma conferência da página do portal, de uma vez.
    const { erros } = montarCadastro(e.dados, e.telefone);
    if (erros) {
      e.etapa = "coleta";
      const [de, tipo] = primeiroErro(erros);
      if (de) {
        if (de === "documento") e.dados.documento = undefined;
        if (de === "email") e.dados.email = undefined;
        if (de === "nome") e.dados.nome = undefined;
        if (de === "representante") e.dados.representanteCpf = undefined;
        return [junta(...respostas, T.erroDoCampo({ campo: de, tipo }, false))];
      }
    }
    const impressao = impressaoDosDados(e.dados);
    if (e.etapa === "confirmacao" && c.resumoDe === impressao && !voltou) {
      return [junta(...respostas, T.PERGUNTA_CONFIRMACAO)];
    }
    const corrigido = !!c.resumoDe && c.resumoDe !== impressao;
    e.etapa = "confirmacao";
    c.resumoDe = impressao;
    return [
      junta(volta, ...respostas, avisoDoCpf(), usoDosDados()),
      T.resumo(linhasDoResumo(e.dados, listaDeProdutos(e.dados.produtos ?? [])), corrigido),
    ].filter(Boolean);
  }

  /** A pergunta em aberto, para quando não houve avanço. */
  async function seguir(): Promise<string> {
    const [primeiro, ...resto] = await avancar([]);
    return resto.length ? junta(primeiro, ...resto) : (primeiro ?? "");
  }

  async function cadastrar(): Promise<Turno> {
    const { dados } = montarCadastro(e.dados, e.telefone);
    // O telefone do WhatsApp não serve para o contrato (número de fora do país).
    if (!dados) return passar("cadastro", { motivo: "O número do WhatsApp não serve para o cadastro" });
    try {
      return await concluir(dados);
    } catch (err) {
      deps.registrarFalha("cadastro", err);
      return passar("falha");
    }
  }

  async function concluir(dados: DadosCadastro): Promise<Turno> {
    const r = await deps.cadastrar(dados);
    if (r.tipo === "conflito") {
      // A equipe já foi avisada pelo próprio cadastro, com o que não bate.
      return passar("cadastro", {
        motivo: "Cadastro com dados diferentes dos que já temos",
        semEmail: true,
        texto: T.CADASTRO_EM_CONFERENCIA,
      });
    }
    if (r.tipo === "existente") {
      const p = await deps.situacaoParceiro(r.parceiroId);
      // Saber o CPF e o e-mail de alguém não basta para falar em seu nome: sem
      // o WhatsApp do cadastro, uma pessoa confere. O texto não diz por quê.
      if (!p || p.bloqueio || p.fone !== e.fone) {
        return passar("cadastro", {
          motivo: p?.bloqueio ? `Já é parceiro, com o cadastro ${p.bloqueio}` : "Já é parceiro, com outro WhatsApp no cadastro",
          texto: T.CADASTRO_EM_CONFERENCIA,
        });
      }
      e.parceiroId = r.parceiroId;
      e.etapa = !p.temSenha ? "aguardando_senha" : p.contratoAssinado ? "ativo" : "aguardando_assinatura";
      return fim(situacaoAtual(p, false));
    }
    e.parceiroId = r.parceiroId;
    e.etapa = "aguardando_senha";
    await deps.ligarParceiro(e.id, r.parceiroId);
    // Falhou? `concluirAutocadastro` já avisou a equipe.
    const [ok, contato] = [await deps.concluir(r.parceiroId), await deps.contato().catch(() => null)];
    return fim(ok.ok ? T.cadastroFeito(dados.email, contato) : T.cadastroSemEmail(contato));
  }

  // ═════════════════════════ peças ══════════════════════════════════════════

  function saudacao(): string {
    if (c.apresentou) return "";
    c.apresentou = true;
    return c.saudou ? "" : T.SAUDACAO;
  }

  /** Conta a pergunta e diz quantas vezes ela já tinha sido feita. */
  function contar(p: Pergunta): number {
    const antes = c.vezes?.[p] ?? 0;
    c.vezes = { ...c.vezes, [p]: antes + 1 };
    return antes;
  }

  /** Campo opcional perguntado duas vezes sem resposta não trava o cadastro. */
  function proximoComLimite(): CampoColeta | null {
    for (;;) {
      const campo = proximoCampo(e.dados, c);
      if (!campo || !CAMPOS_OPCIONAIS.includes(campo) || (c.vezes?.[campo] ?? 0) < 2) return campo;
      c.pulou = [...(c.pulou ?? []), campo];
    }
  }

  /** Voltou dias depois e não trouxe nada novo: diz que segue de onde parou. */
  function retomada(respostas: string[]): string {
    return (voltou || jaPausou) && respostas.length === 0 && !mudou ? T.SEGUINDO : "";
  }

  function reconhecimento(respostas: string[]): string {
    if (ap.trocados.some((x) => x !== "produto")) return "Corrigido.";
    if (!ap.novos.length || respostas.length > 0) return "";
    const n = Object.values(e.dados).filter((v) => typeof v === "string" && v).length;
    return T.ANOTADO[n % T.ANOTADO.length]!;
  }

  function avisoDoCpf(): string {
    if (c.avisouDocumento || !e.dados.documento) return "";
    c.avisouDocumento = true;
    return ehPj(e.dados) ? "" : T.AVISO_CPF;
  }

  function usoDosDados(): string {
    if (c.avisouDados) return "";
    c.avisouDados = true;
    return T.usoDosDados(deps.urlPortal("/privacidade"));
  }

  function contextoResposta(): ContextoResposta {
    return {
      produtos: cadastrado ? [] : (e.dados.produtos ?? []),
      urlPrivacidade: deps.urlPortal("/privacidade"),
      urlPortal: deps.urlPortal(),
      prazosCondominio,
    };
  }

  /** Respostas às dúvidas: número e link sempre do código; o resto, da IA se passar na conferência. */
  function responder(): string[] {
    const ctx = contextoResposta();
    const assuntos = l.assuntos.slice(0, MAX_ASSUNTOS);
    const partes: string[] = [];
    const livres: Assuntos[] = [];
    // A explicação de CNPJ e CPF já vem junto do pedido do documento.
    const vaiExplicar =
      !cadastrado && !c.avisouDocumento && !e.dados.documento && ctx.produtos.length > 0 && (l.canal ?? c.canal) === "aqui";
    for (const a of assuntos) {
      if (a === "cnpj_ou_cpf" && vaiExplicar) continue;
      if (a === "comissao") {
        if (cadastrado?.percentualProprio) partes.push(T.percentualNoPortal(deps.urlPortal("/contrato")));
        else {
          c.falouComissao = true;
          partes.push(
            textoComissao({ produtos: ctx.produtos, valoresReais: valoresEmReais(texto), produtoDaConta: l.produtoDaConta }),
          );
        }
      } else if (assunto(a).soCodigo) partes.push(assunto(a).resposta(ctx));
      else livres.push(a);
    }
    if (livres.length > 0 || (l.social && assuntos.length === 0 && !l.duvidaFora)) {
      const daIa = respostaDaIa(livres);
      if (daIa) partes.unshift(daIa);
      else partes.unshift(...livres.map((a) => assunto(a).resposta(ctx)));
    }
    return partes;
  }

  /** O texto da IA, aparado. Vazio = não serve, vale o texto fixo. */
  function respostaDaIa(assuntos: Assuntos[]): string {
    const primeiroNome = (e.dados.representanteNome ?? e.dados.nome ?? "").split(" ")[0] ?? "";
    const t = apararResposta(l.resposta, primeiroNome);
    if (!t) return "";
    const soCondominio = e.dados.produtos?.length === 1 && e.dados.produtos[0] === "CONDOMINIO";
    const problemas = violacoes(t, {
      condominio: soCondominio || assuntos.some((a) => assunto(a).condominio) || falaDeCondominio(texto),
      valoresDaPessoa: valoresEmReais(texto),
    });
    if (problemas.length === 0) return t;
    console.warn("[heloisa/parceiros] resposta da IA trocada pelo texto fixo:", problemas.join(", "));
    return "";
  }

  function contexto(): string {
    const d = e.dados;
    if (cadastrado) {
      return `Já é parceiro cadastrado. Situação: ${ETAPA_CONVERSA_LABEL[e.etapa]}. Não há dados a coletar.`;
    }
    const tem = [
      d.produtos?.length && `produtos (${d.produtos.join(", ")})`,
      d.documento && (ehPj(d) ? "CNPJ" : "CPF"),
      d.empresa && "razão social",
      d.representanteNome && "nome de quem assina",
      d.representanteCpf && "CPF de quem assina",
      d.atividadeIntermediacao && "atividade do CNPJ",
      d.nome && "nome completo",
      d.email && "e-mail",
      d.cidade && "cidade",
      d.segmento && "área de atuação",
    ].filter(Boolean);
    return [
      `Ainda não é parceiro. Etapa: ${ETAPA_CONVERSA_LABEL[e.etapa]}.`,
      `Já informou: ${tem.length ? tem.join(", ") : "nada"}.`,
      `Pergunta em aberto: ${aberta ? PERGUNTA_NO_CONTEXTO[aberta] : "nenhuma"}.`,
    ].join("\n");
  }
}

const PERGUNTA_NO_CONTEXTO: Record<Pergunta, string> = {
  produto: "com qual produto quer trabalhar (garantia de imóvel, condomínio ou os dois)",
  canal: "se prefere fazer o cadastro por aqui ou pelo link",
  confirmacao: "se os dados do resumo estão certos",
  documento: "o número do CNPJ ou do CPF",
  empresa: "a razão social da empresa",
  representante: "nome completo e CPF de quem assina pela empresa",
  atividade: "se o CNPJ já tem a atividade de intermediação",
  nome: "o nome completo",
  email: "o e-mail",
  cidade: "a cidade e o estado",
  segmento: "a área de atuação",
};

function primeiroErro(
  erros: Partial<Record<keyof DadosCadastro, string>>,
): [CampoColeta | null, Parameters<typeof T.erroDoCampo>[0]["tipo"]] {
  if (erros.documento) return ["documento", "cpf"];
  if (erros.representanteCpf) return ["representante", "cpf_representante"];
  if (erros.representanteNome) return ["representante", "nome_representante"];
  if (erros.nome) return ["nome", "nome"];
  if (erros.email) return ["email", "email"];
  return [null, "nome"];
}

