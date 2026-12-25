"use client";

import {
  Check,
  Clock,
  Copy,
  FileSearch,
  MessageSquare,
  MessagesSquare,
  Pencil,
  Phone,
  PhoneMissed,
  Reply,
  SkipForward,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { AdiarOpcoes } from "@/components/mensagens/adiar-opcoes";
import {
  abrirNoWhatsapp,
  avisarFalha,
  copiar,
  encerrarComDespedida,
  pedeAjuste,
  postar,
  prepararTexto,
  registrarJaEnviada,
  registrarLigacao,
} from "@/components/mensagens/enviar";
import { MensagensDialogo } from "@/components/mensagens/mensagens-dialogo";
import { comDesfazer } from "@/lib/desfazer";
import type { FilaItem } from "@/lib/minha-mesa/grupos";
import { abrirRegistroDaReuniao, tratarLeadCongelado } from "@/lib/reunioes/evento";

// Ações de 1 toque das linhas da fila (cadência, desfecho de reunião, contato
// direto, fim de cadência e faxina). Filosofia: o botão principal FAZ tudo
// (prepara a mensagem, registra, avança, abre o WhatsApp) — o consultor só
// executa. Travar, nunca: pular/adiar sempre à mão.
//
// A lógica e as chamadas são as de sempre; mudou só a forma: em vez de cada
// tipo desenhar a própria fileira de botões, `useAcoesFila` devolve a ação
// principal, a segunda e as demais, e a linha da fila (`queue-row.tsx`) decide
// onde cada uma aparece. "Encerrar" vai pelo "Desfazer" (decisão 31).

export type EstiloAcao = "tonal" | "outline" | "ghost" | "destructive";

export type AcaoUI = {
  chave: string;
  rotulo: string;
  /** No celular, quando o inteiro não cabe ao lado do segundo botão. */
  rotuloCurto?: string;
  icone?: LucideIcon;
  /** Sobrepõe o estilo que a posição da ação dá (principal = tonal, demais = ghost). */
  estilo?: EstiloAcao;
  /** Dica ao passar o mouse. */
  titulo?: string;
  onClick?: () => void;
  /** A ação é só um link (abrir a ficha). */
  href?: string;
  desativada?: boolean;
  carregando?: boolean;
};

export type AcoesFila = {
  principal: AcaoUI | null;
  secundaria: AcaoUI | null;
  /** O resto, na linha aberta. */
  demais: AcaoUI[];
  /** Copiar, ajustar e as outras mensagens: junto do texto, na linha aberta. */
  daMensagem: AcaoUI[];
  /** Copiou: falta dizer se enviou (copiar não registra contato). */
  copiou: boolean;
  /** Algo que a linha mostra aberta (os dias do "Adiar"). */
  extra: ReactNode;
  /** A linha precisa abrir sozinha (adiar escolhe o dia). */
  pedeAbrir: boolean;
  /** A janela de mensagens deste cliente. */
  janela: ReactNode;
  pendente: boolean;
  /** Número para discar nos passos de ligação ("+5547…" sem formatação). */
  telefone: string | null;
};

type Params = {
  item: FilaItem;
  /** A ação terminou e o item sai da fila (some e a página atualiza). */
  onResolvido: () => void;
  /** Esconde a linha agora (encerrar com "Desfazer"). */
  onOcultar: () => void;
  /** Desfez: a linha volta. */
  onReexibir: () => void;
};

const post = postar;
const avisarErro = (acao: string, json: Record<string, unknown>) =>
  avisarFalha(`Não foi possível ${acao}.`, json);

export function useAcoesFila({ item, onResolvido, onOcultar, onReexibir }: Params): AcoesFila {
  const { leadId, leadNome, whatsapp, acao, grupo, mensagem } = item;
  const [pending, setPending] = useState<string | null>(null);
  const [adiando, setAdiando] = useState(false);
  const [copiou, setCopiou] = useState(false);
  /**
   * Janela de mensagens: na lista, ou já no ajuste de uma. `depois`: a tarefa já
   * foi registrada (ligação não atendida), então fechar também resolve a linha.
   */
  const [janela, setJanela] = useState<{ ajustar: string | null; depois?: boolean } | null>(null);

  // Só a tarefa desta linha: nas outras, a mensagem não a conclui.
  const primeiroContato = item.motivoTipo === "sla_estourado" || item.motivoTipo === "novo_hoje";
  const tarefa =
    primeiroContato || ["mensagem", "ligacao", "decisao"].includes(acao.tipo) ? item.tarefa : null;
  const mensagemDaTarefa =
    mensagem && (acao.tipo === "mensagem" || primeiroContato) ? mensagem.id : null;

  const fone = (whatsapp ?? "").replace(/\D/g, "");
  const telefone = fone ? `+${fone}` : null;

  function acaoUI(chave: string, base: Omit<AcaoUI, "chave" | "carregando">): AcaoUI {
    return { chave, carregando: pending === chave, ...base };
  }

  /** Ação da cadência: chama a rota, avisa e tira a linha da fila. */
  async function agir(body: Record<string, unknown>, sucesso: string, chave: string) {
    setPending(chave);
    const { ok, json } = await post(`/api/leads/${leadId}/cadencia`, { ...body, tarefa });
    setPending(null);
    if (!ok) {
      avisarErro("registrar", json);
      if (json.code === "tarefa_mudou") onResolvido();
      return false;
    }
    toast.success(sucesso);
    onResolvido();
    return json;
  }

  /** Registra uma interação (ligação ou WhatsApp) em um toque. */
  async function registrar(
    tipo: "whatsapp_enviado" | "ligacao" | "contato",
    conteudo: string | null,
    sucesso: string,
    chave: string,
    metadata?: Record<string, unknown>,
  ) {
    setPending(chave);
    const { ok, json } = await post(`/api/leads/${leadId}/interacoes`, {
      tipo,
      ...(conteudo ? { conteudo } : {}),
      ...(metadata ? { metadata } : {}),
    });
    setPending(null);
    if (!ok) {
      avisarErro("registrar o contato", json);
      return false;
    }
    toast.success(sucesso);
    onResolvido();
    return true;
  }

  /** Registra o contato e abre o WhatsApp, com a mensagem ou só a conversa. */
  async function abrirWhats(comMensagem: boolean, chave: string) {
    const usar = comMensagem ? mensagem : null;
    // Falta completar o texto: mostra o quê antes de registrar qualquer coisa.
    if (usar && pedeAjuste(usar)) return setJanela({ ajustar: usar.id });
    setPending(chave);
    const r = await abrirNoWhatsapp(leadId, { templateId: usar?.id ?? null, tarefa });
    setPending(null);
    if (r === "completar" && usar) return setJanela({ ajustar: usar.id });
    if (r === "ok" || r === "mudou") onResolvido();
  }

  async function ligar(atendeu: boolean, chave: string) {
    setPending(chave);
    const r = await registrarLigacao(leadId, { atendeu, apoio: fone ? mensagem : null, tarefa });
    setPending(null);
    if (r === "ajustar" && mensagem) return setJanela({ ajustar: mensagem.id, depois: true });
    if (r !== "erro") onResolvido();
  }

  /**
   * Encerrar em um toque, com "Desfazer" (decisão 31): a linha some na hora, o
   * aviso fica 8 s e a chamada só vai ao servidor depois de 5 s. Desfazer
   * cancela — e como o encerramento tira a Heloísa do atendimento, ele só é
   * gravado quando a chamada realmente vai.
   */
  function encerrar(body: Record<string, unknown>) {
    onOcultar();
    comDesfazer({
      rotulo: "Lead encerrado",
      aoDesfazer: onReexibir,
      executar: async () => {
        const { ok, json } = await post(`/api/leads/${leadId}/cadencia`, { ...body, tarefa });
        if (!ok) {
          if (!tratarLeadCongelado(json)) avisarErro("encerrar o lead", json);
          onReexibir();
          return;
        }
        onResolvido();
      },
    });
  }

  const abrirFicha = acaoUI("ficha", {
    rotulo: "Abrir ficha",
    href: `/leads/${leadId}`,
  });
  const encerrarAcao = acaoUI("encerrar", {
    rotulo: "Encerrar",
    icone: X,
    estilo: "destructive",
    titulo: "Marca o lead como perdido — sem resposta",
    onClick: () => encerrar({ acao: "decisao_perdido" }),
    desativada: !!pending,
  });

  // Ações que se repetem nos passos de cadência.
  const respondeu = acaoUI("respondeu", {
    rotulo: "Respondeu",
    icone: Reply,
    titulo: "O cliente respondeu no seu WhatsApp",
    onClick: () =>
      void agir({ acao: "respondeu" }, "Boa — conversa viva! Lembrete empurrado.", "respondeu"),
    desativada: !!pending,
  });
  const adiar = acaoUI("adiar", {
    rotulo: "Adiar…",
    icone: Clock,
    onClick: () => setAdiando((v) => !v),
    desativada: !!pending,
  });
  const pular = acaoUI("pular", {
    rotulo: "Pular",
    icone: SkipForward,
    onClick: () => void agir({ acao: "pular" }, "Passo pulado.", "pular"),
    desativada: !!pending,
  });

  const semMensagem = (rotulo = "Abrir sem a mensagem") =>
    acaoUI("whats_livre", {
      rotulo,
      icone: MessageSquare,
      titulo: "Registra o contato e abre a conversa: você escreve do seu jeito",
      onClick: () => void abrirWhats(false, "whats_livre"),
      desativada: !!pending || !fone,
    });
  const comAMensagem = acaoUI("whats", {
    rotulo: "Abrir WhatsApp com a mensagem",
    rotuloCurto: "Abrir WhatsApp",
    icone: MessageSquare,
    onClick: () => void abrirWhats(true, "whats"),
    desativada: !!pending || !fone,
  });
  /** Sem texto pronto para o momento, o botão abre a conversa. */
  const abrir = mensagem ? comAMensagem : semMensagem("Abrir WhatsApp");
  const semTexto = mensagem && fone ? [semMensagem()] : [];

  async function copiarMensagem() {
    if (!mensagem) return;
    if (pedeAjuste(mensagem)) return setJanela({ ajustar: mensagem.id });
    setPending("copiar");
    const ok = await copiar(
      mensagem.levaLink ? () => prepararTexto(leadId, mensagem.id) : mensagem.texto,
    );
    setPending(null);
    if (ok) setCopiou(true);
  }
  async function jaEnviei() {
    if (!mensagem) return;
    setPending("ja_enviei");
    // Na decisão, a mensagem da linha é a despedida: já saiu, falta encerrar.
    const ok =
      acao.tipo === "decisao"
        ? (await encerrarComDespedida(leadId, { mensagem, jaEnviei: true, tarefa })) !== "erro"
        : await registrarJaEnviada(leadId, { templateId: mensagem.id, tarefa });
    setPending(null);
    if (ok) onResolvido();
  }

  const outras = acaoUI("outras", {
    rotulo: mensagem ? "Outras mensagens" : "Mensagens prontas",
    icone: MessagesSquare,
    onClick: () => setJanela({ ajustar: null }),
    desativada: !!pending,
  });
  const daMensagem: AcaoUI[] = mensagem
    ? [
        ...(copiou
          ? [
              acaoUI("ja_enviei", {
                rotulo: acao.tipo === "decisao" ? "Já enviei, encerrar" : "Já enviei",
                icone: Check,
                estilo: "outline" as const,
                titulo:
                  acao.tipo === "decisao" ? "Registra a despedida e encerra o lead" : "Registra o contato",
                onClick: () => void jaEnviei(),
                desativada: !!pending,
              }),
            ]
          : []),
        acaoUI("copiar", {
          rotulo: copiou ? "Copiar de novo" : "Copiar",
          icone: Copy,
          onClick: () => void copiarMensagem(),
          desativada: !!pending,
        }),
        acaoUI("ajustar", {
          rotulo: "Ajustar antes",
          icone: Pencil,
          onClick: () => setJanela({ ajustar: mensagem.id }),
          desativada: !!pending,
        }),
        outras,
      ]
    : [];

  const vazio: AcoesFila = {
    principal: null,
    secundaria: null,
    demais: [abrirFicha],
    daMensagem,
    copiou,
    extra: adiando ? (
      <AdiarOpcoes
        ocupado={!!pending}
        aoEscolher={(ate, quando) =>
          void agir({ acao: "adiar", ...ate }, `Adiado para ${quando}.`, "adiar")
        }
      />
    ) : null,
    pedeAbrir: adiando,
    janela: janela && (
      <MensagensDialogo
        leadId={leadId}
        leadNome={leadNome}
        whatsapp={whatsapp}
        aberto
        aoMudar={(aberto) => {
          if (aberto) return;
          if (janela.depois) onResolvido();
          setJanela(null);
        }}
        ajustar={janela.ajustar}
        mensagemDaTarefa={janela.depois ? null : mensagemDaTarefa}
        despedida={acao.tipo === "decisao" ? (mensagem?.id ?? null) : null}
        aoRegistrar={() => {
          if (!janela.depois) onResolvido();
        }}
      />
    ),
    pendente: !!pending,
    telefone,
  };

  /* ── Reunião sem registro ── */
  if (acao.tipo === "desfecho_reuniao") {
    return {
      ...vazio,
      principal: acaoUI("registrar", {
        rotulo: "Registrar",
        icone: Check,
        onClick: () =>
          abrirRegistroDaReuniao({
            reuniaoId: acao.reuniaoId,
            leadId,
            leadNome,
            leadWhatsapp: whatsapp,
            quando: acao.quando,
          }),
        desativada: !!pending,
      }),
      secundaria: abrirFicha,
    };
  }

  /* ── O cliente escreveu por último ── */
  if (acao.tipo === "respondeu") {
    return {
      ...vazio,
      principal: { ...semMensagem("Responder no WhatsApp"), rotuloCurto: "Responder" },
      secundaria: acaoUI("ja_respondi", {
        rotulo: "Já respondi",
        icone: Check,
        titulo: "Você já respondeu por outro canal",
        onClick: () => void registrar("contato", null, "Contato registrado.", "ja_respondi"),
        desativada: !!pending,
      }),
      demais: [outras, abrirFicha],
    };
  }

  /* ── Cliente esperando o contato combinado ── */
  if (acao.tipo === "promessa") {
    return {
      ...vazio,
      principal: { ...abrir, rotulo: "Falar no WhatsApp", titulo: "Registra o contato e abre a conversa" },
      secundaria: acaoUI("ja_falei", {
        rotulo: "Já falei",
        icone: Check,
        titulo: "Você já falou com o cliente por outro canal",
        onClick: () => void registrar("contato", null, "Contato registrado.", "ja_falei", { promessa: true }),
        desativada: !!pending,
      }),
      demais: [
        acaoUI("nao_atendeu", {
          rotulo: "Liguei e não atendeu",
          icone: PhoneMissed,
          titulo: "Registra a tentativa e dá mais um prazo",
          onClick: () =>
            void registrar("ligacao", "Não atendeu", "Tentativa registrada.", "nao_atendeu", { atendida: false }),
          desativada: !!pending,
        }),
        ...semTexto,
        ...(mensagem ? [] : [outras]),
        abrirFicha,
      ],
    };
  }

  /* ── Documentos novos do portal: abrir a ficha + marcar como revisado ── */
  if (acao.tipo === "revisar_docs") {
    const revisei = async () => {
      setPending("revisei");
      const { ok, json } = await post(`/api/leads/${leadId}/interacoes`, {
        // "Revisei — dei retorno": o consultor falou com o cliente.
        tipo: "contato",
        conteudo: `Documentos do portal revisados (${acao.quantidade} novo${acao.quantidade > 1 ? "s" : ""}).`,
      });
      setPending(null);
      if (!ok) {
        avisarErro("registrar a revisão", json);
        return;
      }
      toast.success("Revisão registrada.");
      onResolvido();
    };
    return {
      ...vazio,
      principal: acaoUI("documentos", {
        rotulo: "Abrir documentos",
        icone: FileSearch,
        href: `/leads/${leadId}`,
      }),
      secundaria: acaoUI("revisei", {
        rotulo: "Revisei — dei retorno",
        icone: Check,
        onClick: () => void revisei(),
        desativada: !!pending,
      }),
      demais: [],
    };
  }

  /* ── Contato direto (fora da cadência): registra e abre o canal ── */
  if (acao.tipo === "contato_direto") {
    const liguei = acaoUI("liguei", {
      rotulo: "Liguei",
      icone: Phone,
      onClick: () => void registrar("ligacao", null, "Ligação registrada.", "liguei"),
      desativada: !!pending,
    });

    if (acao.canal === "ligacao") {
      return {
        ...vazio,
        principal: acaoUI("atendeu", {
          rotulo: "Liguei — atendeu",
          icone: Check,
          onClick: () =>
            void registrar("ligacao", "Atendeu", "Ligação registrada.", "atendeu", {
              atendida: true,
            }),
          desativada: !!pending,
        }),
        secundaria: acaoUI("nao_atendeu", {
          rotulo: "Não atendeu",
          icone: PhoneMissed,
          onClick: () =>
            void registrar("ligacao", "Não atendeu", "Registrado.", "nao_atendeu", {
              atendida: false,
            }),
          desativada: !!pending,
        }),
        demais: fone ? [abrir, abrirFicha] : [abrirFicha],
      };
    }
    // Item que envelheceu (grupo Decidir): a segunda ação é encerrar.
    if (grupo === "decidir") {
      return {
        ...vazio,
        principal: abrir,
        secundaria: encerrarAcao,
        demais: [...semTexto, liguei, abrirFicha],
      };
    }
    return {
      ...vazio,
      principal: abrir,
      secundaria: liguei,
      demais: [...semTexto, ...(mensagem ? [] : [outras]), abrirFicha],
    };
  }

  /* ── Faxina: manter (retomar a cadência) ou encerrar ── */
  if (acao.tipo === "faxina") {
    return {
      ...vazio,
      principal: acaoUI("manter", {
        rotulo: "Manter",
        estilo: "outline",
        titulo: "Recomeça as tarefas desta etapa: a linha volta amanhã",
        onClick: () =>
          void agir(
            { acao: "faxina_retomar" },
            "Lead mantido. Ele volta para a sua fila amanhã.",
            "manter",
          ),
        desativada: !!pending,
      }),
      secundaria: {
        ...encerrarAcao,
        onClick: () => encerrar({ acao: "decisao_perdido", faxina: true }),
      },
      demais: fone ? [abrir, abrirFicha] : [abrirFicha],
    };
  }

  /* ── Passo de MENSAGEM: abre o WhatsApp com a mensagem pronta ── */
  if (acao.tipo === "mensagem") {
    return {
      ...vazio,
      principal: abrir,
      secundaria: respondeu,
      demais: [...semTexto, adiar, pular, abrirFicha],
    };
  }

  /* ── Passo de LIGAÇÃO: número + desfecho em 1 toque ── */
  if (acao.tipo === "ligacao") {
    return {
      ...vazio,
      principal: acaoUI("atendeu", {
        rotulo: "Liguei — atendeu",
        icone: Check,
        onClick: () => void ligar(true, "atendeu"),
        desativada: !!pending,
      }),
      secundaria: acaoUI("nao_atendeu", {
        rotulo: "Não atendeu",
        icone: mensagem ? MessageSquare : PhoneMissed,
        titulo: mensagem
          ? "Registra a ligação e abre a mensagem de apoio no WhatsApp"
          : "Registra a ligação e agenda a próxima tarefa",
        onClick: () => void ligar(false, "nao_atendeu"),
        desativada: !!pending,
      }),
      demais: [adiar, pular, abrirFicha],
    };
  }

  /* ── DECISÃO de fim de etapa: manter por mais 7 dias ou encerrar ── */
  const despedir = async () => {
    if (!mensagem) return;
    setPending("despedida");
    const r = await encerrarComDespedida(leadId, { mensagem, tarefa });
    setPending(null);
    if (r === "ajustar") return setJanela({ ajustar: mensagem.id });
    if (r !== "erro") onResolvido();
  };
  return {
    ...vazio,
    principal: acaoUI("manter", {
      rotulo: "Manter",
      estilo: "outline",
      titulo: "Mantém o lead por mais 7 dias",
      onClick: () => void agir({ acao: "decisao_manter" }, "Mantido por mais 7 dias.", "manter"),
      desativada: !!pending,
    }),
    secundaria: encerrarAcao,
    demais: [
      ...(mensagem && fone
        ? [
            acaoUI("despedida", {
              rotulo: "Encerrar e se despedir",
              icone: MessageSquare,
              titulo: "Encerra o lead e abre o WhatsApp com a despedida",
              onClick: () => void despedir(),
              desativada: !!pending,
            }),
          ]
        : []),
      acaoUI("liguei", {
        rotulo: "Liguei",
        icone: Phone,
        titulo: "Registra a ligação: a decisão volta em 2 dias",
        onClick: () => void registrar("ligacao", null, "Ligação registrada.", "liguei"),
        desativada: !!pending,
      }),
      adiar,
      abrirFicha,
    ],
  };
}
