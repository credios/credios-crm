"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { assinarCanalCrm } from "@/lib/realtime/canal-crm";
import { cn } from "@/lib/utils";
import { AUDIO_ID, CONTEUDO_DO_AUDIO, vozDoDono, type AudioId } from "@/lib/whatsapp/audios/roteiros";
import { conferirAnexo } from "@/lib/whatsapp/inbox/anexos";
import { NUMERO_PRINCIPAL } from "@/lib/whatsapp/inbox/numeros";
import type { ConversaResumo, FiltroConversas, MensagemInbox, NumeroInbox } from "@/lib/whatsapp/inbox/tipos";

import type { MudarAssistente } from "./assistente";
import { PainelConversa, type DetalheConversa, type MensagemTela } from "./conversa";
import type { RotulosParceiro } from "./formatos";
import { ListaConversas } from "./lista-conversas";

// Caixa de entrada do WhatsApp da Credios (admin). Tempo real pelo canal
// privado `crm:whatsapp` (migration 0063): o evento só diz qual conversa mudou
// e a tela busca o resto. Sem conexão ao vivo, confere a cada 15 s. Aba
// escondida não busca nada; ao voltar, confere uma vez.

const API = "/api/admin/whatsapp/conversas";
const ESPERA_EVENTOS_MS = 300;
const CONFERENCIA_SEM_TEMPO_REAL_MS = 15_000;

type Lista = { conversas: ConversaResumo[]; proximo: string | null };

class NaoEncontrada extends Error {}

async function lerJson<T>(r: Response): Promise<T> {
  const corpo = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  if (r.status === 404) throw new NaoEncontrada(corpo?.error ?? "Conversa não encontrada.");
  if (!r.ok || !corpo) throw new Error(corpo?.error ?? "Não foi possível falar com o CRM. Confira a internet.");
  return corpo;
}

/** Sobe a foto ou o PDF direto para o armazenamento e devolve onde ficou. */
async function subirArquivo(chave: string, numeroId: string, arquivo: File): Promise<string> {
  const destino = await lerJson<{ url: string; caminho: string; mime: string }>(
    await fetch(`${API}/${chave}/anexo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: arquivo.name, mime: arquivo.type, tamanho: arquivo.size, numero: numeroId }),
    }),
  );
  // Mesmo formato do cliente oficial do Supabase para endereço assinado.
  const corpo = new FormData();
  corpo.append("cacheControl", "3600");
  corpo.append("", new File([arquivo], arquivo.name, { type: destino.mime }));
  const r = await fetch(destino.url, { method: "PUT", body: corpo }).catch(() => null);
  if (!r?.ok) throw new Error("O arquivo não subiu. Confira a internet e tente de novo.");
  return destino.caminho;
}

/**
 * Primeira página recém-buscada + o que já estava carregado abaixo dela (a
 * pessoa clicou em "Carregar mais"), sempre da MESMA consulta (número, filtro,
 * busca). Conversa que sumiu do topo deixou de caber no filtro e sai.
 */
function mesclarLista(antigas: ConversaResumo[], novas: ConversaResumo[], novasTemMais: boolean): ConversaResumo[] {
  if (!novasTemMais) return novas;
  const limite = novas[novas.length - 1]?.ultimaEm;
  if (!limite) return novas;
  const ja = new Set(novas.map((c) => c.chave));
  return [...novas, ...antigas.filter((c) => !ja.has(c.chave) && c.ultimaEm < limite)];
}

/**
 * Página mais nova recém-buscada + mensagens antigas já carregadas + as que
 * ainda estão saindo (ou falharam) nesta tela.
 */
function mesclarMensagens(antes: MensagemTela[], novas: MensagemInbox[]): MensagemTela[] {
  const ids = new Set(novas.map((m) => m.id));
  const clientIds = new Set(novas.map((m) => m.clientId).filter(Boolean));
  const primeira = novas[0]?.criadoEm;
  const antigas = antes.filter(
    (m) => !m.pendente && !m.falhou && !ids.has(m.id) && !!primeira && m.criadoEm < primeira,
  );
  const locais = antes.filter((m) => (m.pendente || m.falhou) && !(m.clientId && clientIds.has(m.clientId)));
  // A que ainda está saindo (ou falhou) fica no lugar dela na linha do tempo,
  // não presa no fim quando o cliente escreve depois. (sort é estável.)
  return [...antigas, ...novas, ...locais].sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm));
}

const visivel = () => document.visibilityState === "visible";

export function CaixaWhatsapp({
  inicial,
  esperandoInicial,
  chaveInicial,
  rotulosParceiro,
  numeros,
  usuarioNome,
  agoraServidor,
}: {
  inicial: Lista | null;
  /** Esperando resposta por número ("principal" = Heloísa). */
  esperandoInicial: Record<string, number>;
  chaveInicial: string | null;
  /** Etapa e situação da conversa de parceiro por extenso (o módulo é do servidor). */
  rotulosParceiro: RotulosParceiro;
  /** O da Heloísa primeiro; os demais são acompanhados (só o dono responde). */
  numeros: NumeroInbox[];
  /** Nome de quem está usando (na mensagem que ainda está saindo). */
  usuarioNome: string;
  /** Relógio do servidor no render: o primeiro desenho no navegador fica igual ao do servidor. */
  agoraServidor: string;
}) {
  const principal = numeros[0]!;
  const [numero, setNumero] = useState<NumeroInbox>(principal);
  const [filtro, setFiltro] = useState<FiltroConversas>("todas");
  const [busca, setBusca] = useState("");
  const [conversas, setConversas] = useState<ConversaResumo[]>(inicial?.conversas ?? []);
  const [proximo, setProximo] = useState<string | null>(inicial?.proximo ?? null);
  const [esperando, setEsperando] = useState<Record<string, number>>(esperandoInicial);
  const [erroLista, setErroLista] = useState<string | null>(
    inicial ? null : "Não foi possível carregar as conversas.",
  );
  const [carregandoLista, setCarregandoLista] = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);

  const [selecionada, setSelecionada] = useState<string | null>(chaveInicial);
  const [detalhe, setDetalhe] = useState<DetalheConversa | null>(null);
  const [carregandoDetalhe, setCarregandoDetalhe] = useState(!!chaveInicial);
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null);
  const [carregandoAnteriores, setCarregandoAnteriores] = useState(false);
  const [resolvendo, setResolvendo] = useState(false);
  const [devolvendo, setDevolvendo] = useState(false);
  // Por número e conversa: o mesmo cliente pode falar com dois números.
  const [rascunhos, setRascunhos] = useState<Record<string, string>>({});
  // Também por conversa: um arquivo escolhido nunca vai junto para outro cliente.
  const [anexos, setAnexos] = useState<Record<string, File>>({});
  const [aoVivo, setAoVivo] = useState(false);
  const [agora, setAgora] = useState(() => new Date(agoraServidor));

  // Valores atuais para os callbacks do tempo real (que não mudam de identidade).
  const numeroRef = useRef(numero);
  const filtroRef = useRef(filtro);
  const buscaRef = useRef(busca);
  const selecionadaRef = useRef(selecionada);
  const proximoRef = useRef(proximo);
  const conversasRef = useRef(conversas);
  const detalheRef = useRef(detalhe);
  useEffect(() => {
    detalheRef.current = detalhe;
    numeroRef.current = numero;
    filtroRef.current = filtro;
    buscaRef.current = busca;
    selecionadaRef.current = selecionada;
    proximoRef.current = proximo;
    conversasRef.current = conversas;
  });

  // Respostas fora de ordem: só vale a do pedido mais recente.
  const seqLista = useRef(0);
  const seqDetalhe = useRef(0);
  // Consulta (número, filtro, busca) a que a lista na tela corresponde: mudou,
  // a lista é trocada, nunca misturada com a anterior.
  const consultaDaLista = useRef(`${principal.id}|todas|`);

  const atualizarLista = useCallback(async () => {
    const seq = ++seqLista.current;
    const q = buscaRef.current.trim();
    const consulta = `${numeroRef.current.id}|${filtroRef.current}|${q}`;
    const params = new URLSearchParams({ numero: numeroRef.current.id, filtro: filtroRef.current });
    if (q) params.set("q", q);
    setCarregandoLista(true);
    try {
      const r = await lerJson<Lista & { esperando: Record<string, number> | null }>(
        await fetch(`${API}?${params}`, { cache: "no-store" }),
      );
      if (seq !== seqLista.current) return;
      if (consulta === consultaDaLista.current) {
        const mescladas = mesclarLista(conversasRef.current, r.conversas, !!r.proximo);
        // Mantidas as páginas de baixo, o cursor continua o delas.
        setProximo(mescladas.length > r.conversas.length ? proximoRef.current : r.proximo);
        setConversas(mescladas);
      } else {
        consultaDaLista.current = consulta;
        setConversas(r.conversas);
        setProximo(r.proximo);
      }
      if (r.esperando) setEsperando(r.esperando);
      setErroLista(null);
    } catch (e) {
      if (seq === seqLista.current) setErroLista(e instanceof Error ? e.message : "Erro ao carregar.");
    } finally {
      if (seq === seqLista.current) setCarregandoLista(false);
    }
  }, []);

  const marcarLida = useCallback((numeroId: string, chave: string) => {
    setConversas((cs) => cs.map((c) => (c.chave === chave ? { ...c, naoLidas: 0 } : c)));
    void fetch(`${API}/${chave}/estado`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "lida", numero: numeroId }),
    }).catch(() => {});
  }, []);

  // Quem abre a conversa (abrir) já mostrou o "carregando"; aqui o estado só
  // muda depois da resposta.
  const atualizarDetalhe = useCallback(
    async (chave: string, opts: { silencioso?: boolean } = {}) => {
      const seq = ++seqDetalhe.current;
      const numeroId = numeroRef.current.id;
      try {
        const r = await lerJson<{
          conversa: ConversaResumo;
          leads: DetalheConversa["leads"];
          mensagens: MensagemInbox[];
          anteriores: string | null;
          somenteLeitura: boolean;
          assistente: DetalheConversa["assistente"];
        }>(await fetch(`${API}/${chave}?numero=${encodeURIComponent(numeroId)}`, { cache: "no-store" }));
        if (seq !== seqDetalhe.current || selecionadaRef.current !== chave || numeroRef.current.id !== numeroId) {
          return;
        }
        setDetalhe((antes) => {
          if (!antes || antes.conversa.chave !== chave || antes.numero !== numeroId) {
            return { ...r, numero: numeroId };
          }
          const mensagens = mesclarMensagens(antes.mensagens, r.mensagens);
          const primeiraNova = r.mensagens[0]?.criadoEm ?? "";
          const manteveAntigas = mensagens.some((m) => !m.pendente && !m.falhou && m.criadoEm < primeiraNova);
          return {
            conversa: r.conversa,
            leads: r.leads,
            numero: numeroId,
            somenteLeitura: r.somenteLeitura,
            assistente: r.assistente,
            mensagens,
            anteriores: manteveAntigas ? antes.anteriores : r.anteriores,
          };
        });
        // Aberta e visível = lida.
        if (r.conversa.naoLidas > 0 && visivel()) marcarLida(numeroId, chave);
        setConversas((cs) =>
          cs.map((c) =>
            c.chave === chave
              ? {
                  ...r.conversa,
                  assistente: r.assistente?.acao === "ligado",
                  naoLidas: visivel() ? 0 : r.conversa.naoLidas,
                }
              : c,
          ),
        );
      } catch (e) {
        if (seq !== seqDetalhe.current || opts.silencioso) return;
        if (e instanceof NaoEncontrada) {
          // Link antigo (e-mail, alerta) de conversa que saiu da caixa: volta para a lista.
          setSelecionada(null);
          toast("Esta conversa não está na caixa de entrada.");
        } else {
          setErroDetalhe(e instanceof Error ? e.message : "Erro ao abrir a conversa.");
        }
      } finally {
        if (seq === seqDetalhe.current) setCarregandoDetalhe(false);
      }
    },
    [marcarLida],
  );

  // Eventos em rajada (cliente mandando 3 mensagens, status de entrega) viram
  // uma atualização só. Aba escondida: só anota que mudou; ao voltar, confere.
  const pendentes = useRef<{ lista: boolean; todas: boolean; chaves: Set<string> }>({
    lista: false,
    todas: false,
    chaves: new Set(),
  });
  const sujoEscondido = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const agendar = useCallback(
    (chave: string | null, opts: { soConversa?: boolean; soLista?: boolean } = {}) => {
      if (!visivel()) {
        sujoEscondido.current = true;
        return;
      }
      if (chave) pendentes.current.chaves.add(chave);
      else if (!opts.soLista) pendentes.current.todas = true;
      if (!opts.soConversa) pendentes.current.lista = true;
      if (timer.current) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        const { lista, todas, chaves } = pendentes.current;
        pendentes.current = { lista: false, todas: false, chaves: new Set() };
        if (lista) void atualizarLista();
        const aberta = selecionadaRef.current;
        if (aberta && (todas || chaves.has(aberta))) void atualizarDetalhe(aberta, { silencioso: true });
      }, ESPERA_EVENTOS_MS);
    },
    [atualizarLista, atualizarDetalhe],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // Tempo real.
  useEffect(
    () =>
      assinarCanalCrm(
        "crm:whatsapp",
        (evento, payload) => {
          if (evento !== "whatsapp") return;
          const chave = typeof payload.chave === "string" ? payload.chave : null;
          const doNumero = typeof payload.numero === "string" ? payload.numero : null;
          if (doNumero && doNumero !== numeroRef.current.id) {
            // Outro número: só o contador de "esperando" dele pode ter mudado.
            if (payload.op === "INSERT") agendar(null, { soLista: true });
            return;
          }
          // Atualização (entrega ✓✓, edição) só mexe na conversa aberta.
          agendar(chave, { soConversa: payload.op === "UPDATE" && payload.origem !== "estado" });
        },
        (conectado) => {
          setAoVivo(conectado);
          // Ao (re)conectar, confere o que pode ter chegado sem conexão.
          if (conectado) agendar(null);
        },
      ),
    [agendar],
  );

  // Sem tempo real: confere de tempos em tempos. Voltou para a aba: confere já.
  useEffect(() => {
    if (aoVivo) return;
    const id = setInterval(() => agendar(null), CONFERENCIA_SEM_TEMPO_REAL_MS);
    return () => clearInterval(id);
  }, [aoVivo, agendar]);
  useEffect(() => {
    // (A conversa aberta, ao atualizar, marca como lida o que chegou escondido.)
    const aoVoltar = () => {
      if (!visivel()) return;
      if (sujoEscondido.current || !aoVivo) {
        sujoEscondido.current = false;
        agendar(null);
      }
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [agendar, aoVivo]);
  // Relógio da tela (horários relativos e a janela de 24h): acerta logo depois
  // de montar e depois a cada 30 s.
  useEffect(() => {
    const primeiro = setTimeout(() => setAgora(new Date()), 0);
    const id = setInterval(() => setAgora(new Date()), 30_000);
    return () => {
      clearTimeout(primeiro);
      clearInterval(id);
    };
  }, []);

  // Número, filtro ou busca mudou → recarrega a lista (busca espera a digitação parar).
  const primeiraVez = useRef(true);
  useEffect(() => {
    if (primeiraVez.current) {
      primeiraVez.current = false;
      if (inicial) return;
    }
    const id = setTimeout(() => void atualizarLista(), busca ? 250 : 0);
    return () => clearTimeout(id);
  }, [numero, filtro, busca, atualizarLista, inicial]);

  // Conversa escolhida fica no endereço (?c=): recarregar a página não perde o lugar.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selecionada && numero.id === principal.id) url.searchParams.set("c", selecionada);
    else url.searchParams.delete("c");
    window.history.replaceState(window.history.state, "", url);
  }, [selecionada, numero, principal.id]);

  // Página aberta já com ?c= → carrega essa conversa (o estado só muda depois
  // da resposta da API).
  useEffect(() => {
    if (chaveInicial) void atualizarDetalhe(chaveInicial);
  }, [chaveInicial, atualizarDetalhe]);

  function abrir(chave: string | null) {
    if (chave === selecionada) return;
    selecionadaRef.current = chave;
    setDetalhe(null);
    setErroDetalhe(null);
    setCarregandoDetalhe(!!chave);
    setSelecionada(chave);
    if (chave) void atualizarDetalhe(chave);
  }

  function trocarNumero(n: NumeroInbox) {
    if (n.id === numero.id) return;
    numeroRef.current = n;
    selecionadaRef.current = null;
    setNumero(n);
    setSelecionada(null);
    setDetalhe(null);
    setErroDetalhe(null);
    setCarregandoDetalhe(false);
    setConversas([]);
    setProximo(null);
    setCarregandoLista(true);
  }

  async function carregarMais() {
    const cursor = proximo;
    if (!cursor || carregandoMais) return;
    setCarregandoMais(true);
    const seq = seqLista.current;
    try {
      const params = new URLSearchParams({ numero: numero.id, filtro, cursor });
      if (busca.trim()) params.set("q", busca.trim());
      const r = await lerJson<Lista>(await fetch(`${API}?${params}`, { cache: "no-store" }));
      if (seq !== seqLista.current) return; // a lista foi refeita no meio-tempo
      setConversas((antes) => {
        const ja = new Set(antes.map((c) => c.chave));
        return [...antes, ...r.conversas.filter((c) => !ja.has(c.chave))];
      });
      setProximo(r.proximo);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível carregar mais conversas.");
    } finally {
      setCarregandoMais(false);
    }
  }

  async function carregarAnteriores(): Promise<boolean> {
    const d = detalhe;
    if (!d?.anteriores) return false;
    const chave = d.conversa.chave;
    const numeroId = d.numero;
    setCarregandoAnteriores(true);
    try {
      const r = await lerJson<{ mensagens: MensagemInbox[]; anteriores: string | null }>(
        await fetch(
          `${API}/${chave}?numero=${encodeURIComponent(numeroId)}&antes=${encodeURIComponent(d.anteriores)}`,
          { cache: "no-store" },
        ),
      );
      if (selecionadaRef.current !== chave || numeroRef.current.id !== numeroId) return false;
      const ja = new Set(d.mensagens.map((m) => m.id));
      const novas = r.mensagens.filter((m) => !ja.has(m.id));
      setDetalhe((antes) => {
        if (!antes || antes.conversa.chave !== chave || antes.numero !== numeroId) return antes;
        const jaAgora = new Set(antes.mensagens.map((m) => m.id));
        return {
          ...antes,
          mensagens: [...r.mensagens.filter((m) => !jaAgora.has(m.id)), ...antes.mensagens],
          anteriores: r.anteriores,
        };
      });
      return novas.length > 0;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível carregar as mensagens anteriores.");
      return false;
    } finally {
      setCarregandoAnteriores(false);
    }
  }

  function guardarAnexo(k: string, arquivo: File | null) {
    if (arquivo) {
      const conferido = conferirAnexo({ nome: arquivo.name, mime: arquivo.type, tamanho: arquivo.size });
      if ("erro" in conferido) {
        toast.error(conferido.erro);
        return;
      }
    }
    setAnexos((atuais) => {
      const resto = { ...atuais };
      delete resto[k];
      return arquivo ? { ...resto, [k]: arquivo } : resto;
    });
  }

  async function enviar(
    texto: string,
    arquivo: File | null,
    clientIdExistente?: string,
    audio: AudioId | null = null,
  ) {
    const chave = selecionadaRef.current;
    const d = detalheRef.current;
    if (!chave || !d || d.somenteLeitura) return;
    const nome = d.conversa.nome;
    const numeroId = d.numero;
    const clientId = clientIdExistente ?? crypto.randomUUID();
    const local: MensagemTela = {
      id: `tmp:${clientId}`,
      entrada: false,
      autor: "equipe",
      autorNome: usuarioNome,
      texto: audio ? CONTEUDO_DO_AUDIO : texto || null,
      criadoEm: new Date().toISOString(),
      entrega: null,
      entregaErro: null,
      midia: null,
      audio,
      automatica: false,
      clientId,
      cursor: "",
      pendente: true,
      falhou: null,
      arquivo,
    };
    const naConversa = (fn: (d: DetalheConversa) => DetalheConversa) =>
      setDetalhe((atual) =>
        atual && atual.conversa.chave === chave && atual.numero === numeroId ? fn(atual) : atual,
      );
    naConversa((atual) => ({ ...atual, mensagens: [...atual.mensagens.filter((m) => m.id !== local.id), local] }));
    try {
      const anexo = arquivo
        ? { caminho: await subirArquivo(chave, numeroId, arquivo), nome: arquivo.name }
        : undefined;
      const r = await lerJson<{ mensagem: MensagemInbox | null }>(
        await fetch(`${API}/${chave}/mensagens`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texto, clientId, numero: numeroId, anexo, audio: audio ?? undefined }),
        }),
      );
      const confirmada = r.mensagem;
      if (confirmada) {
        naConversa((atual) => {
          const semLocal = atual.mensagens.filter((m) => m.id !== local.id);
          if (semLocal.some((m) => m.id === confirmada.id)) return { ...atual, mensagens: semLocal };
          return { ...atual, mensagens: [...semLocal, confirmada] };
        });
      }
      // Sem a mensagem na resposta (pedido repetido): a local fica até a conversa
      // atualizar e trazer a do servidor (mesmo id do navegador).
      agendar(chave);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : "A mensagem não saiu.";
      if (selecionadaRef.current === chave && numeroRef.current.id === numeroId) {
        naConversa((atual) => ({
          ...atual,
          mensagens: atual.mensagens.map((m) => (m.id === local.id ? { ...m, pendente: false, falhou: motivo } : m)),
        }));
      } else {
        // Já saiu da conversa: avisa e devolve o que era para o campo de resposta dela.
        const k = `${numeroId}|${chave}`;
        setRascunhos((rs) => ({ ...rs, [k]: rs[k] ? rs[k] : texto }));
        if (arquivo) setAnexos((as) => (as[k] ? as : { ...as, [k]: arquivo }));
        toast.error(
          audio
            ? `O áudio para ${nome} não saiu: ${motivo}`
            : `A mensagem para ${nome} não saiu: ${motivo} ${arquivo ? "O arquivo" : "O texto"} voltou para o campo de resposta.`,
        );
      }
    }
  }

  function descartar(m: MensagemTela) {
    setDetalhe((d) => (d ? { ...d, mensagens: d.mensagens.filter((x) => x.id !== m.id) } : d));
  }

  async function mudarResolvida(chave: string, numeroId: string, resolver: boolean) {
    setResolvendo(true);
    try {
      await lerJson(
        await fetch(`${API}/${chave}/estado`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ acao: resolver ? "resolver" : "reabrir", numero: numeroId }),
        }),
      );
      if (resolver) {
        toast("Conversa marcada como resolvida.", {
          duration: 5000,
          action: { label: "Desfazer", onClick: () => void mudarResolvida(chave, numeroId, false) },
        });
      }
      agendar(chave);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setResolvendo(false);
    }
  }

  async function devolver(chave: string) {
    setDevolvendo(true);
    try {
      await lerJson(await fetch(`${API}/${chave}/devolver`, { method: "POST" }));
      toast("A Heloísa volta a responder na próxima mensagem.");
      agendar(chave);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível devolver a conversa.");
    } finally {
      setDevolvendo(false);
    }
  }

  async function arquivar(chave: string, numeroId: string, arquivarConversa: boolean) {
    try {
      await lerJson(
        await fetch(`${API}/${chave}/estado`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ acao: arquivarConversa ? "arquivar" : "desarquivar", numero: numeroId }),
        }),
      );
      // Na hora, sem esperar o tempo real: o cabeçalho e a lista já mudam.
      setDetalhe((d) =>
        d && d.conversa.chave === chave && d.numero === numeroId
          ? { ...d, conversa: { ...d.conversa, arquivada: arquivarConversa, esperando: false, naoLidas: 0 } }
          : d,
      );
      if (arquivarConversa && filtroRef.current !== "arquivadas") {
        setConversas((cs) => cs.filter((c) => c.chave !== chave));
      }
      if (arquivarConversa) {
        toast("Conversa arquivada. Ela volta para a lista se o cliente escrever de novo.", {
          duration: 5000,
          action: { label: "Desfazer", onClick: () => void arquivar(chave, numeroId, false) },
        });
      }
      agendar(chave);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível arquivar.");
    }
  }

  async function mudarAssistente(chave: string, numeroId: string, p: Parameters<MudarAssistente>[0]) {
    // Lança em caso de erro: o diálogo fica aberto com a orientação escrita.
    try {
      await lerJson(
        await fetch(`${API}/${chave}/assistente`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...p, numero: numeroId }),
        }),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");
      throw e;
    }
    setDetalhe((d) =>
      d && d.conversa.chave === chave && d.numero === numeroId && d.assistente
        ? {
            ...d,
            assistente: {
              acao: p.ligado ? "ligado" : "desligado",
              orientacao: p.orientacao ?? d.assistente.orientacao,
              motivo: null,
              nota: null,
            },
          }
        : d,
    );
    setConversas((cs) => cs.map((c) => (c.chave === chave ? { ...c, assistente: p.ligado } : c)));
    agendar(chave);
  }

  async function excluir(chave: string, numeroId: string) {
    // Lança em caso de erro: o diálogo de confirmação fica aberto.
    try {
      await lerJson(
        await fetch(`${API}/${chave}?numero=${encodeURIComponent(numeroId)}`, { method: "DELETE" }),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível excluir a conversa.");
      throw e;
    }
    setConversas((cs) => cs.filter((c) => c.chave !== chave));
    setRascunhos((r) => {
      const resto = { ...r };
      delete resto[`${numeroId}|${chave}`];
      return resto;
    });
    guardarAnexo(`${numeroId}|${chave}`, null);
    if (selecionadaRef.current === chave) abrir(null);
    toast("Conversa excluída.");
    agendar(null, { soLista: true });
  }

  // Altura: a caixa ocupa o que sobra da janela (as duas colunas rolam por dentro).
  const caixa = useRef<HTMLDivElement>(null);
  const [altura, setAltura] = useState<number | null>(null);
  useLayoutEffect(() => {
    const medir = () => {
      const el = caixa.current;
      if (!el) return;
      const topo = el.getBoundingClientRect().top + window.scrollY;
      // Folga = padding de baixo do <main> (32 px; no celular, a barra inferior).
      const folgaInferior = window.matchMedia("(min-width: 768px)").matches ? 32 : 88;
      setAltura(Math.max(420, window.innerHeight - topo - folgaInferior));
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);

  const chaveAberta = selecionada;
  const chaveRascunho = `${numero.id}|${selecionada ?? ""}`;
  return (
    <div
      ref={caixa}
      style={altura ? { height: altura } : undefined}
      className="grid min-h-[420px] grid-cols-[minmax(0,1fr)] overflow-hidden rounded-lg border border-line md:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]"
    >
      <div className={cn("min-h-0 min-w-0 border-line md:border-r", chaveAberta ? "hidden md:block" : "block")}>
        <ListaConversas
          numeros={numeros}
          numero={numero}
          conversas={conversas}
          filtro={filtro}
          busca={busca}
          esperando={esperando}
          selecionada={chaveAberta}
          rotulosParceiro={rotulosParceiro}
          carregando={carregandoLista}
          carregandoMais={carregandoMais}
          erro={erroLista}
          temMais={!!proximo}
          agora={agora}
          onNumero={trocarNumero}
          onFiltro={setFiltro}
          onBusca={setBusca}
          onAbrir={abrir}
          onMais={() => void carregarMais()}
        />
      </div>
      <div className={cn("min-h-0 min-w-0", chaveAberta ? "block" : "hidden md:block")}>
        <PainelConversa
          detalhe={detalhe}
          rotuloNumero={numero.rotulo}
          rotulosParceiro={rotulosParceiro}
          carregando={carregandoDetalhe}
          erro={erroDetalhe}
          carregandoAnteriores={carregandoAnteriores}
          agora={agora}
          rascunho={chaveAberta ? (rascunhos[chaveRascunho] ?? "") : ""}
          onRascunho={(t) => {
            if (chaveAberta) setRascunhos((r) => ({ ...r, [chaveRascunho]: t }));
          }}
          anexo={chaveAberta ? (anexos[chaveRascunho] ?? null) : null}
          onAnexo={(arquivo) => {
            if (chaveAberta) guardarAnexo(chaveRascunho, arquivo);
          }}
          onEnviar={(t) => {
            const arquivo = anexos[chaveRascunho] ?? null;
            void enviar(t, arquivo);
            if (arquivo) guardarAnexo(chaveRascunho, null);
          }}
          onEnviarAudio={
            numero.id !== NUMERO_PRINCIPAL && !numero.somenteLeitura && vozDoDono(usuarioNome)
              ? () => void enviar("", null, undefined, AUDIO_ID)
              : null
          }
          onTentarDeNovo={(m) => {
            if (m.audio && m.clientId) void enviar("", null, m.clientId, m.audio);
            else if ((m.texto || m.arquivo) && m.clientId) void enviar(m.texto ?? "", m.arquivo ?? null, m.clientId);
          }}
          onDescartar={descartar}
          onCarregarAnteriores={carregarAnteriores}
          onVoltar={() => abrir(null)}
          onResolver={() => {
            if (chaveAberta) void mudarResolvida(chaveAberta, numero.id, true);
          }}
          onArquivar={(arquivarConversa) => {
            if (chaveAberta) void arquivar(chaveAberta, numero.id, arquivarConversa);
          }}
          onExcluir={async () => {
            if (chaveAberta) await excluir(chaveAberta, numero.id);
          }}
          onAssistente={async (p) => {
            if (chaveAberta) await mudarAssistente(chaveAberta, numero.id, p);
          }}
          resolvendo={resolvendo}
          onDevolver={() => {
            if (chaveAberta) void devolver(chaveAberta);
          }}
          devolvendo={devolvendo}
        />
      </div>
    </div>
  );
}
