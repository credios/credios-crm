import "server-only";

import { chaveLigadaPara } from "@/lib/whatsapp/chaves";
import { dentroHorarioComercial } from "@/lib/horario-comercial";
import { ehNumeroDaEquipe } from "@/lib/notifications/aviso-lead-consultor";
import { lerConfigParceiros } from "@/lib/parceiros/atribuicao";
import {
  cadastrarParceiro,
  concluirAutocadastro,
  erroSemDados,
  registrarTentativa,
} from "@/lib/parceiros/cadastro";
import { criarLinkCadastro } from "@/lib/parceiros/link-cadastro";
import { reenviarAcesso } from "@/lib/portal-parceiro/conta";
import { contatoRelacionamento } from "@/lib/portal-parceiro/contato";
import { portalParceiroUrl } from "@/lib/portal-parceiro/email";
import { chaveDoTelefone, type DadosCadastro } from "@/lib/validators/cadastro-parceiro";
import { bloquearContato, contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { registrarAvulsaRecebida } from "@/lib/whatsapp/inbox/avulsas";
import { enviarTemplateWhatsApp, enviarTextoWhatsApp } from "@/lib/whatsapp/meta";
import { processarConversa, registrarEntrada, type EntradaRegistrada } from "@/lib/whatsapp/responder";

import * as banco from "./banco";
import { avisarEquipe, enviarLembretePorEmail } from "./avisos";
import { esconderDocumentos } from "./campos";
import { decidirEntrada } from "./entrada";
import { interpretarMensagem, prazosCondominio } from "./ia";
import { pediuExclusao, pediuParada } from "./intencao";
import { decidirLembrete, deuTempoDeChamar, JANELA_ATE_MS, primeiroContato, type Lembrete } from "./lembretes";
import { MODELOS_PARCEIROS, modeloAprovado, textoDoModelo, type ChaveModelo } from "./modelos-meta";
import { conduzirTurno, semDizer, type Turno } from "./nucleo";
import * as T from "./textos";
import type {
  Controle,
  DepsTurno,
  EntradaParceiro,
  EstadoConversa,
  MensagemRecebida,
  ResultadoEntradaParceiro,
} from "./tipos";

const NAO_E_PARCEIRO: ResultadoEntradaParceiro = { tipo: "nao_e_parceiro" };
const DIA_MS = 24 * 60 * 60 * 1000;

/** Só o código do erro: a mensagem do banco traz nome, CPF e e-mail. */
function log(onde: string, e: unknown): void {
  const status = (e as { status?: unknown } | null)?.status;
  console.error(`[heloisa/parceiros] ${onde}:`, erroSemDados(e), ...(typeof status === "number" ? [status] : []));
}

// ── Entrada ─────────────────────────────────────────────────────────────────

/**
 * Decide se a mensagem é da conversa de parceiros e a grava. Com a chave
 * desligada só a configuração é lida. Qualquer falha antes de gravar devolve a
 * mensagem ao atendimento de cliente, que é o de sempre.
 */
export async function registrarEntradaParceiro(m: EntradaParceiro): Promise<ResultadoEntradaParceiro> {
  let fatos;
  try {
    const { heloisaParceiros } = await lerConfigParceiros();
    if (!chaveLigadaPara(heloisaParceiros, m.telefone)) return NAO_E_PARCEIRO;
    const fone = chaveDoTelefone(m.telefone);
    if (!fone || (await ehNumeroDaEquipe(m.telefone))) return NAO_E_PARCEIRO;
    const [conversa, leadAtivo, parceiro, bloqueado] = await Promise.all([
      banco.conversaPorFone(fone),
      banco.leadAtivoDe(fone),
      banco.parceiroDoFone(fone),
      contatoBloqueado(m.telefone),
    ]);
    fatos = { fone, conversa, leadAtivo, parceiro, bloqueado };
  } catch (e) {
    log("não deu para decidir a entrada", e);
    return NAO_E_PARCEIRO;
  }

  const { fone, conversa, parceiro } = fatos;
  const agora = new Date();
  const texto = m.midia?.legenda?.trim() || m.texto;
  const d = decidirEntrada({
    texto,
    temArquivo: !!m.midia && m.midia.tipo !== "sticker",
    conversa: conversa && { ...conversa, ultimaAtividadeEm: maisRecente(conversa) },
    leadAtivo: fatos.leadAtivo,
    temCadastro: !!parceiro,
    bloqueado: fatos.bloqueado,
    agora,
  });
  if (d.tipo === "nao_e_parceiro") {
    if (d.escolheuCredito && conversa) {
      try {
        await banco.atualizarConversa(conversa.id, { situacao: "concluida" }, { assunto: "credito" });
        // Esta mensagem segue pelo webhook; as que esperaram a pergunta vão antes dela.
        const { perguntaDe } = conversa.controle;
        if (fatos.leadAtivo && perguntaDe) await repassarAoCliente(conversa, perguntaDe);
        if (d.tambemParceria) {
          await avisarEquipe(conversa, { tipo: "cliente", motivo: "Também quer ser parceiro", trecho: trecho(texto) });
        }
      } catch (e) {
        log("volta ao atendimento de cliente", e);
      }
    }
    return NAO_E_PARCEIRO;
  }

  // Reentrega do Meta para aqui, antes de qualquer mudança na conversa.
  const gravada = await registrarAvulsaRecebida({
    telefone: m.telefone,
    wamid: m.wamid,
    texto: m.texto,
    eraAudio: m.eraAudio,
    midia: m.midia,
    nomePerfil: m.nomePerfil,
  });
  if (!gravada) return NAO_E_PARCEIRO;
  if (!gravada.nova) return { tipo: "ignorada" };
  const mensagem = await banco.mensagemGravada(fone, m.wamid);
  if (!mensagem) return { tipo: "ignorada" };

  const c =
    conversa ??
    (await banco.abrirConversa({
      fone,
      telefone: m.telefone,
      etapa: (d.tipo === "responder" && d.etapa) || "apresentacao",
      parceiroId: parceiro?.id ?? null,
    }));

  // Conversa nova ou reaberta: o que veio antes não é lote, é passado.
  const recomeca = !c.controle.tratadaAte || (d.tipo === "responder" && !!d.reabrir);
  const controle: Partial<Omit<Controle, "tratadaAte">> = {
    ...(d.tipo === "responder" && d.escolheuParceria ? { assunto: "parceiro" as const } : {}),
    ...(d.tipo === "responder" && d.etapa === "identificacao"
      ? { assunto: null, perguntouAssunto: false, semPedido: !fatos.leadAtivo }
      : {}),
    // `pausou` faz a resposta dizer que segue de onde parou.
    ...(d.tipo === "responder" && d.desbloquear ? { parouAqui: false, pausou: true } : {}),
  };
  const exclusao = pediuExclusao(texto);
  const avisarVolta =
    d.tipo === "guardar" &&
    !!d.avisarVolta &&
    (exclusao ||
      !c.controle.avisoParadaEm ||
      agora.getTime() - Date.parse(c.controle.avisoParadaEm) >= 7 * DIA_MS);
  if (avisarVolta) controle.avisoParadaEm = agora.toISOString();

  await banco.atualizarConversa(
    c.id,
    {
      telefone: m.telefone.replace(/\D/g, ""),
      ultimaRecebidaEm: agora,
      ...(c.parceiroId || !parceiro ? {} : { parceiroId: parceiro.id }),
      // Respondeu: os lembretes contam de novo se parar outra vez.
      lembretes: 0,
      ultimoLembreteEm: null,
      ...(d.tipo === "responder" && d.etapa ? { etapa: d.etapa } : {}),
      ...(d.tipo === "responder" && d.reabrir
        ? { situacao: "ativa" as const, humanoDesde: null, humanoMotivo: null, falhas: 0 }
        : {}),
    },
    controle,
    recomeca ? umInstanteAntes(mensagem.em) : undefined,
  );
  if (d.tipo === "responder" && d.desbloquear) await banco.desbloquearConversa(fone);

  if (d.tipo === "guardar") {
    if (avisarVolta) {
      await avisarEquipe(c, {
        tipo: "voltou",
        motivo: exclusao ? "Pediu a exclusão dos dados (LGPD)" : "Escreveu depois de pedir para parar",
        trecho: trecho(texto),
      }).catch((e) => log("aviso à equipe", e));
    }
    return { tipo: "ignorada" };
  }
  return { tipo: "registrada", conversaId: c.id, mensagemId: mensagem.id };
}

const trecho = (texto: string) => esconderDocumentos(texto).slice(0, 300);

/**
 * As mensagens recebidas desde o carimbo entram na ficha do cliente, na ordem.
 * O `wamid` impede que a mesma entre duas vezes. Devolve a última registrada.
 */
async function repassarAoCliente(
  e: Pick<EstadoConversa, "fone" | "telefone">,
  desde: string,
): Promise<EntradaRegistrada | null> {
  let ultima: EntradaRegistrada | null = null;
  for (const m of await banco.recebidasDesde(e.fone, desde)) {
    const arquivo = m.anexo === "arquivo" ? "📎 [o cliente enviou um arquivo, guardado na caixa de entrada do WhatsApp]" : "";
    const r = await registrarEntrada(e.telefone, {
      texto: [arquivo, m.texto].filter(Boolean).join(" "),
      wamid: m.wamid ?? undefined,
      eraAudio: m.anexo === "audio",
    });
    if (r.tipo === "registrada") ultima = r;
  }
  return ultima;
}

function maisRecente(c: EstadoConversa): Date | null {
  const datas = [c.ultimaRecebidaEm, c.ultimaEnviadaEm].filter((x): x is Date => !!x);
  return datas.length ? new Date(Math.max(...datas.map((x) => x.getTime()))) : null;
}

/** "…:07.123456Z" menos um microssegundo, no mesmo formato. */
function umInstanteAntes(em: string): string {
  const micro = Number(em.slice(-7, -1));
  if (micro > 0) return `${em.slice(0, -7)}${String(micro - 1).padStart(6, "0")}Z`;
  return `${new Date(Date.parse(em) - 1).toISOString().slice(0, -1)}999Z`;
}

// ── Processamento ───────────────────────────────────────────────────────────

/** Cobre a IA lenta, a reserva e o envio; menor que o limite da função (300 s). */
const TRAVA_MS = 4 * 60 * 1000;
const MAX_RODADAS = 5;

/**
 * Responde às mensagens ainda não tratadas, numa resposta só. Chame depois de
 * esperar alguns segundos: se outra mensagem chegou nesse meio-tempo, quem
 * conduz é a chamada dela.
 */
export async function processarConversaParceiro(conversaId: string, mensagemId: string): Promise<void> {
  const inicial = await banco.conversaPorId(conversaId);
  if (!inicial) return;
  const fila = await banco.pendentes(inicial);
  if (fila.length === 0 || fila[fila.length - 1]!.id !== mensagemId) return;
  await processarPendentes(conversaId);
}

async function processarPendentes(conversaId: string): Promise<void> {
  for (let i = 0; i < MAX_RODADAS; i++) {
    // Ocupada: a rodada em andamento olha a fila de novo depois de soltar.
    const trava = await banco.travar(conversaId, TRAVA_MS);
    if (!trava) return;
    let seguir = false;
    try {
      seguir = await umaRodada(conversaId, trava);
    } finally {
      await banco.soltar(conversaId, trava).catch((e) => log("soltar a trava", e));
    }
    if (!seguir) return;
    const c = await banco.conversaPorId(conversaId);
    if (!c || c.situacao !== "ativa" || (await banco.pendentes(c)).length === 0) return;
  }
}

/** Falso = nada mais a fazer agora. */
async function umaRodada(conversaId: string, trava: Date): Promise<boolean> {
  const e = await banco.conversaPorId(conversaId);
  if (!e || (e.situacao !== "ativa" && e.situacao !== "humano")) return false;
  const lote = await banco.pendentes(e);
  if (lote.length === 0) return false;
  // A equipe assumiu depois que a mensagem entrou: só estes pedidos ainda são atendidos.
  if (e.situacao === "humano" && !lote.some((m) => pediuParada(m.texto) || pediuExclusao(m.texto))) return false;
  const tratadaAte = lote[lote.length - 1]!.em;

  const turno = await conduzirTurno(e, lote, await banco.historicoAntesDe(e, lote[0]!.em), deps()).catch(
    (err): Turno => {
      log("turno interrompido", err);
      return turnoDeFalha(e, lote);
    },
  );
  turno.estado.controle.tratadaAte = tratadaAte;

  // Grava antes de enviar: quando a pessoa ler, a conversa já está no passo novo.
  // Mudou no meio-tempo (equipe assumiu, link concluído)? Descarta e relê.
  if (!(await banco.gravarTurno(e, turno.estado, trava))) return true;
  await enviarTodas(e.controle, turno.estado, turno.mensagens, trava);
  for (const a of turno.avisos) {
    await avisarEquipe(turno.estado, a).catch((err) => log("aviso à equipe", err));
  }
  return true;
}

/**
 * Envia em ordem e para na primeira recusa. O que não saiu fica guardado para o
 * cron, e a conversa volta a não contar com ele.
 */
async function enviarTodas(antes: Controle, e: EstadoConversa, mensagens: string[], trava: Date): Promise<boolean> {
  let saiu = 0;
  while (saiu < mensagens.length && (await enviar(e, mensagens[saiu]!))) saiu++;
  if (saiu === mensagens.length) return true;
  // Com a equipe ou encerrada: não há o que retomar sozinha.
  if (e.situacao === "ativa") {
    await banco.gravarTurno(e, { ...e, controle: semDizer(antes, e.controle, mensagens, saiu) }, trava);
  }
  return false;
}

/** Segunda e última tentativa. Recusou de novo, ou a janela fechou: a equipe fica sabendo. */
async function reenviarPerdidas(id: string): Promise<void> {
  const trava = await banco.travar(id, TRAVA_MS);
  if (!trava) return;
  try {
    const e = await banco.conversaPorId(id);
    const perdidas = e?.controle.naoSaiu;
    if (!e || !perdidas || e.situacao !== "ativa" || (await banco.pendentes(e)).length > 0) return;
    const limpa = { ...e, controle: { ...e.controle, naoSaiu: null } };
    const naJanela = Date.now() - e.ultimaRecebidaEm!.getTime() < JANELA_ATE_MS;
    const comTudoDito = { ...e, controle: { ...limpa.controle, ...perdidas.dito } };
    if (!(await banco.gravarTurno(e, naJanela ? comTudoDito : limpa, trava))) return;
    if (naJanela && (await enviarTodas(e.controle, comTudoDito, perdidas.mensagens, trava))) return;
    // Só uma nova mensagem da pessoa volta a mexer nesta conversa.
    await banco.atualizarConversa(id, {}, { naoSaiu: null });
    await avisarEquipe(e, { tipo: "nao_saiu", motivo: "O WhatsApp não entregou a resposta", trecho: "" });
  } finally {
    await banco.soltar(id, trava).catch((err) => log("soltar a trava", err));
  }
}

/** Algo quebrou no meio: a pessoa recebe uma resposta, e a equipe assume. */
function turnoDeFalha(e: EstadoConversa, lote: MensagemRecebida[]): Turno {
  const motivo = "Falha no atendimento automático";
  return {
    estado: {
      ...e,
      situacao: "humano",
      humanoDesde: new Date(),
      humanoMotivo: motivo,
      controle: { ...e.controle, apresentou: true },
    },
    mensagens: [T.passarParaPessoa("falha", null)],
    avisos: [
      { tipo: "passou", motivo, trecho: trecho(lote.map((m) => m.texto).join("\n")) },
    ],
  };
}

async function enviar(e: EstadoConversa, texto: string): Promise<boolean> {
  const env = await enviarTextoWhatsApp(e.telefone, texto);
  await banco.gravarEnviada(e, texto, env).catch((err) => log("gravar a enviada", err));
  return env.ok;
}

/** Por dia: a mesma pessoa refaz o cadastro poucas vezes, e o canal todo tem teto. */
const limitesDoCadastro = (d: DadosCadastro) => {
  const porDia = (chave: string, max: number) => ({ chave: `heloisa:cadastro:${chave}`, limites: [{ max, minutos: 24 * 60 }] });
  return [
    porDia(`email:${d.email}`, 3),
    porDia(`documento:${d.documento}`, 3),
    porDia(`telefone:${chaveDoTelefone(d.whatsapp)}`, 3),
    porDia("total", 30),
  ];
};

function deps(): DepsTurno {
  return {
    agora: () => new Date(),
    interpretar: interpretarMensagem,
    prazosCondominio,
    cadastrar: async (d) => {
      if (!(await registrarTentativa(limitesDoCadastro(d)))) return { tipo: "limite" };
      const aceite = { versao: T.VERSAO_ACEITE_CONVERSA, em: new Date().toISOString(), canal: "whatsapp" as const };
      return cadastrarParceiro(d, { origem: "heloisa", aceite });
    },
    concluir: (id) => concluirAutocadastro(id, "heloisa"),
    criarLink: criarLinkCadastro,
    reenviarAcesso: async (id) => {
      const cabe = await registrarTentativa([{ chave: `heloisa:acesso:${id}`, limites: [{ max: 3, minutos: 24 * 60 }] }]);
      return cabe ? reenviarAcesso(id) : { ok: false };
    },
    registrarFalha: log,
    situacaoParceiro: banco.parceiroPorId,
    contato: contatoRelacionamento,
    urlPortal: portalParceiroUrl,
    bloquear: async (telefone, mensagem) => {
      const gravou = await bloquearContato({ telefone, mensagem });
      if (!gravou) log("bloqueio do contato", new Error("não gravado"));
      return gravou;
    },
    ligarParceiro: banco.ligarParceiro,
    passarParaCliente: async (e, desde) => {
      if (!(await banco.leadAtivoDe(e.fone))) return false;
      const ultima = await repassarAoCliente(e, desde);
      if (ultima) await processarConversa(e.telefone, ultima);
      return true;
    },
  };
}

// ── Equipe ──────────────────────────────────────────────────────────────────

/** A equipe respondeu pela caixa de entrada: a Heloísa se cala nesta conversa. */
export async function assumirConversaParceiro(chave: string): Promise<void> {
  await banco.marcarComEquipe(chave.replace(/\D/g, "").slice(-8));
}

/**
 * A equipe devolve: a Heloísa volta a responder na próxima mensagem. O que foi
 * dito enquanto a equipe conversava já teve resposta dela.
 */
export async function devolverConversaParceiro(conversaId: string): Promise<void> {
  await banco.atualizarConversa(
    conversaId,
    { situacao: "ativa", humanoDesde: null, humanoMotivo: null, falhas: 0 },
    { naoSaiu: null },
    // O banco guarda microssegundos: 999 inclui o que chegou neste mesmo milissegundo.
    `${new Date().toISOString().slice(0, -1)}999Z`,
  );
}

// ── Lembretes (cron) ────────────────────────────────────────────────────────

/** Função que caiu no meio deixa a mensagem sem resposta: a rodada do cron pega. */
const ESQUECIDA_APOS_MS = 5 * 60 * 1000;

/**
 * Rode de hora em hora. Responde o que ficou sem resposta, lembra quem parou no
 * meio e chama quem se cadastrou e não escreveu em um dia útil. Devolve quantas
 * mensagens dessas duas últimas saíram.
 */
export async function lembrarConversasParadas(): Promise<number> {
  const { heloisaParceiros } = await lerConfigParceiros();
  if (!heloisaParceiros.trim() || heloisaParceiros.trim() === "off") return 0;

  const agora = new Date();
  const conversas = (await banco.conversasParaCuidar(ESQUECIDA_APOS_MS)).filter((c) =>
    chaveLigadaPara(heloisaParceiros, c.telefone),
  );

  let enviados = 0;
  for (const c of conversas) {
    try {
      const naJanela = agora.getTime() - c.ultimaRecebidaEm!.getTime() < JANELA_ATE_MS;
      if (naJanela && (await banco.pendentes(c)).length > 0) {
        await processarPendentes(c.id);
        continue;
      }
      if (c.controle.naoSaiu) {
        await reenviarPerdidas(c.id);
        continue;
      }
      if (dentroHorarioComercial(agora) && (await lembrar(c, agora, naJanela))) enviados++;
    } catch (e) {
      log("lembrete", e);
    }
  }
  if (dentroHorarioComercial(agora)) enviados += await chamarQuemNaoChamou(agora, heloisaParceiros);
  return enviados;
}

/**
 * O parceiro é convidado a chamar a Heloísa na tela final do cadastro e no
 * e-mail. Passou um dia útil sem mensagem dele? Ela escreve, uma vez.
 */
async function chamarQuemNaoChamou(agora: Date, chave: string): Promise<number> {
  const cadastros = await banco.cadastrosDoPortal().catch((e) => {
    log("cadastros sem contato", e);
    return [];
  });
  let enviados = 0;
  for (const c of cadastros) {
    try {
      if (deuTempoDeChamar(c.ultimoEm, agora) && chaveLigadaPara(chave, c.whatsapp) && (await chamar(c))) enviados++;
    } catch (e) {
      log("primeiro contato", e);
    }
  }
  return enviados;
}

async function chamar(c: Awaited<ReturnType<typeof banco.cadastrosDoPortal>>[number]): Promise<boolean> {
  const fone = chaveDoTelefone(c.whatsapp);
  const telefone = c.whatsapp.replace(/\D/g, "");
  if (!fone || (await ehNumeroDaEquipe(telefone))) return false;
  const parceiro = await banco.parceiroDoFone(fone);
  // Dois cadastros com este WhatsApp: vale o que já é parceiro.
  if (parceiro?.id !== c.parceiroId) return false;
  const oQue = primeiroContato(parceiro, modeloAprovado);
  if (!oQue || (await contatoBloqueado(telefone)) || (await banco.leadAtivoDe(fone))) return false;

  const nome = await banco.primeiroNomeDoParceiro(parceiro.id);
  const contato = oQue.modelo === "boasVindas" ? await contatoRelacionamento() : null;
  if (!nome || (oQue.modelo === "boasVindas" && !contato)) return false;

  const conversa = await banco.reservarPrimeiroContato({
    fone,
    telefone,
    parceiroId: parceiro.id,
    etapa: !parceiro.temSenha ? "aguardando_senha" : parceiro.contratoAssinado ? "ativo" : "aguardando_assinatura",
    // Só este modelo diz quem ela é.
    apresentou: oQue.modelo === "cadastroRecebido",
    desde: c.primeiroEm,
  });
  if (!conversa) return false;

  const saiu = oQue.modelo
    ? await enviarModelo(conversa, oQue.modelo, contato ? [nome, contato.nome] : [nome])
    : await enviarLembretePorEmail(c.email, oQue.falta);
  if (saiu) {
    await banco
      .eventoDoParceiro(
        parceiro.id,
        "heloisa_chamou",
        `Um dia útil depois do cadastro, sem mensagem do parceiro: a Heloísa ${oQue.modelo ? "chamou pelo WhatsApp" : "mandou um e-mail"}.`,
      )
      .catch((e) => log("histórico do parceiro", e));
  }
  return saiu;
}

async function lembrar(c: EstadoConversa, agora: Date, naJanela: boolean): Promise<boolean> {
  const parceiro = c.parceiroId ? await banco.parceiroPorId(c.parceiroId) : null;
  // Largou a conversa e se cadastrou pela página: não há mais o que terminar aqui.
  if (!parceiro && (await banco.parceiroDoFone(c.fone))?.candidato === false) return false;
  const assinou = !!parceiro?.temSenha && parceiro.contratoAssinado && !parceiro.bloqueio;
  const esperando = c.etapa === "aguardando_senha" || c.etapa === "aguardando_assinatura";
  const lembrete =
    assinou && esperando
      ? null
      : decidirLembrete({
          conversa: c,
          parceiro,
          agora,
          aprovado: (m) => modeloAprovado(m),
          urls: { portal: portalParceiroUrl(), contrato: portalParceiroUrl("/contrato") },
        });
  if (!lembrete && !(assinou && esperando)) return false;

  // Só agora as consultas que quase sempre dão "pode": bloqueio e cliente.
  if (await contatoBloqueado(c.telefone)) return false;
  if (c.controle.assunto !== "parceiro" && (await banco.leadAtivoDe(c.fone))) return false;

  const modelo = lembrete?.via === "modelo" ? lembrete.modelo : null;
  const nome = modelo === "assinarContrato" ? await primeiroNome(c) : null;
  if (modelo === "assinarContrato" && !nome) return false;

  if (!lembrete) return (await banco.marcarAtivo(c)) && darBoasVindas(c, naJanela);
  if (!(await banco.reservarLembrete(c))) return false;
  return mandarLembrete(c, lembrete, nome);
}

async function mandarLembrete(c: EstadoConversa, l: Lembrete, nome: string | null): Promise<boolean> {
  if (l.via === "texto") return enviar(c, l.texto);
  if (l.via === "email") return enviarLembretePorEmail(l.para, l.falta);
  if (l.modelo === "continuarCadastro") {
    const url = await criarLinkCadastro(c.id);
    return enviarModelo(c, l.modelo, [], url.slice(url.lastIndexOf("/") + 1));
  }
  return enviarModelo(c, l.modelo, nome ? [nome] : []);
}

/** O portal já mandou o e-mail de boas-vindas; aqui é a mesma notícia na conversa. */
async function darBoasVindas(c: EstadoConversa, naJanela: boolean): Promise<boolean> {
  const contato = await contatoRelacionamento();
  if (naJanela) return enviar(c, T.boasVindas(portalParceiroUrl(), contato));
  const nome = await primeiroNome(c);
  if (!nome || !contato || !modeloAprovado("boasVindas")) return false;
  return enviarModelo(c, "boasVindas", [nome, contato.nome]);
}

const primeiroNome = (c: EstadoConversa) =>
  c.parceiroId ? banco.primeiroNomeDoParceiro(c.parceiroId) : Promise.resolve(null);

async function enviarModelo(
  c: EstadoConversa,
  modelo: ChaveModelo,
  variaveis: string[],
  botaoUrlSufixo?: string,
): Promise<boolean> {
  const m = MODELOS_PARCEIROS[modelo];
  const env = await enviarTemplateWhatsApp(c.telefone, m.nome, m.idioma, variaveis, { botaoUrlSufixo });
  await banco.gravarEnviada(c, textoDoModelo(modelo, variaveis), env).catch((e) => log("gravar a enviada", e));
  return env.ok;
}
