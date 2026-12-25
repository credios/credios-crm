"use client";

import {
  Check,
  Clock,
  FileSearch,
  Loader2,
  MessageSquare,
  Phone,
  PhoneMissed,
  Reply,
  SkipForward,
  UserX,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { comDesfazer } from "@/lib/desfazer";
import type { FilaAcao, GrupoMesa } from "@/lib/minha-mesa/grupos";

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
  /** Algo que a linha mostra aberta (o campo da nota do "Manter"). */
  extra: ReactNode;
  /** A linha precisa abrir sozinha (o "Manter" pede uma nota). */
  pedeAbrir: boolean;
  pendente: boolean;
  /** Número para discar nos passos de ligação ("+5547…" sem formatação). */
  telefone: string | null;
};

type Params = {
  leadId: string;
  whatsapp: string | null;
  acao: FilaAcao;
  grupo: GrupoMesa;
  /** A ação terminou e o item sai da fila (some e a página atualiza). */
  onResolvido: () => void;
  /** Esconde a linha agora (encerrar com "Desfazer"). */
  onOcultar: () => void;
  /** Desfez: a linha volta. */
  onReexibir: () => void;
};

async function post(
  url: string,
  body: unknown,
): Promise<{ ok: boolean; json: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, json };
}

function avisarErro(acao: string, json: Record<string, unknown>) {
  toast.error(`Não foi possível ${acao}.`, {
    description: typeof json.error === "string" ? json.error : "Tente de novo.",
  });
}

export function useAcoesFila({
  leadId,
  whatsapp,
  acao,
  grupo,
  onResolvido,
  onOcultar,
  onReexibir,
}: Params): AcoesFila {
  const [pending, setPending] = useState<string | null>(null);
  const [manterAberto, setManterAberto] = useState(false);
  const [nota, setNota] = useState("");

  const fone = (whatsapp ?? "").replace(/\D/g, "");
  const telefone = fone ? `+${fone}` : null;

  function acaoUI(chave: string, base: Omit<AcaoUI, "chave" | "carregando">): AcaoUI {
    return { chave, carregando: pending === chave, ...base };
  }

  /** Ação da cadência: chama a rota, avisa e tira a linha da fila. */
  async function agir(body: unknown, sucesso: string, chave: string, falha = "registrar") {
    setPending(chave);
    const { ok, json } = await post(`/api/leads/${leadId}/cadencia`, body);
    setPending(null);
    if (!ok) {
      avisarErro(falha, json);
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
        const { ok, json } = await post(`/api/leads/${leadId}/cadencia`, body);
        if (!ok) {
          avisarErro("encerrar o lead", json);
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
    rotulo: "Adiar 1 dia",
    icone: Clock,
    onClick: () => void agir({ acao: "adiar" }, "Adiado pra amanhã.", "adiar"),
    desativada: !!pending,
  });
  const pular = acaoUI("pular", {
    rotulo: "Pular",
    icone: SkipForward,
    onClick: () => void agir({ acao: "pular" }, "Passo pulado.", "pular"),
    desativada: !!pending,
  });

  const vazio: AcoesFila = {
    principal: null,
    secundaria: null,
    demais: [abrirFicha],
    extra: null,
    pedeAbrir: false,
    pendente: !!pending,
    telefone,
  };

  /* ── Desfecho de reunião ── */
  if (acao.tipo === "desfecho_reuniao") {
    const desfecho = async (resultado: "realizada" | "no_show") => {
      setPending(resultado);
      const { ok, json } = await post(`/api/reunioes/${acao.reuniaoId}/desfecho`, { resultado });
      setPending(null);
      if (!ok) {
        avisarErro("registrar o desfecho", json);
        return;
      }
      toast.success(
        resultado === "realizada"
          ? "Boa! Próximo passo: documentação — o pedido já entrou na sua fila."
          : "Registrado. O resgate (reconvite + ligação) já entrou na sua fila.",
      );
      onResolvido();
    };
    return {
      ...vazio,
      principal: acaoUI("realizada", {
        rotulo: "Realizada",
        icone: Check,
        onClick: () => void desfecho("realizada"),
        desativada: !!pending,
      }),
      secundaria: acaoUI("no_show", {
        rotulo: "Não aconteceu",
        icone: UserX,
        onClick: () => void desfecho("no_show"),
        desativada: !!pending,
      }),
    };
  }

  /* ── Cliente esperando o contato combinado ── */
  if (acao.tipo === "promessa") {
    const abrirWhats = async () => {
      const ok = await registrar(
        "whatsapp_enviado",
        "Contato por WhatsApp (cliente esperando retorno).",
        "Contato registrado: abra e escreva ao cliente.",
        "whats_promessa",
        { mesa: true, promessa: true, ...(acao.mensagem ? { mensagem: acao.mensagem } : {}) },
      );
      if (ok && fone) {
        const texto = acao.mensagem ? `?text=${encodeURIComponent(acao.mensagem)}` : "";
        window.open(`https://wa.me/${fone}${texto}`, "_blank", "noopener,noreferrer");
      }
    };
    return {
      ...vazio,
      principal: acaoUI("whats_promessa", {
        rotulo: "Falar no WhatsApp",
        icone: MessageSquare,
        titulo: "Registra o contato e abre a conversa",
        onClick: () => void abrirWhats(),
        desativada: !!pending || !fone,
      }),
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
        abrirFicha,
      ],
    };
  }

  /* ── Documentos novos do portal: abrir a ficha + marcar como revisado ── */
  if (acao.tipo === "revisar_docs") {
    const revisei = async () => {
      setPending("revisei");
      const { ok, json } = await post(`/api/leads/${leadId}/interacoes`, {
        tipo: "anotacao",
        conteudo: `Documentos do portal revisados (${acao.quantidade} novo${acao.quantidade > 1 ? "s" : ""}).`,
        // "Revisei — dei retorno": o consultor falou com o cliente.
        metadata: { contato: true },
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
    const abrirWhats = async () => {
      // Timeline compacta: registra O QUE foi feito, não a transcrição.
      // O texto completo vai no metadata pra auditoria.
      const ok = await registrar(
        "whatsapp_enviado",
        "Mensagem pré-pronta enviada pelo WhatsApp (Mesa).",
        "Contato registrado — só apertar enviar no WhatsApp.",
        "whats",
        acao.mensagem ? { mensagem: acao.mensagem, mesa: true } : { mesa: true },
      );
      if (ok && fone) {
        const url = acao.mensagem
          ? `https://wa.me/${fone}?text=${encodeURIComponent(acao.mensagem)}`
          : `https://wa.me/${fone}`;
        window.open(url, "_blank", "noopener,noreferrer");
      }
    };
    const abrirWhatsLivre = async () => {
      const ok = await registrar(
        "whatsapp_enviado",
        "Contato por WhatsApp (mensagem livre, fora do padrão).",
        "Contato registrado — abra e escreva do seu jeito.",
        "whats_livre",
        { mesa: true, livre: true },
      );
      if (ok && fone) window.open(`https://wa.me/${fone}`, "_blank", "noopener,noreferrer");
    };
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
            void registrar("ligacao", "Atendeu", "Boa ligação! Contato registrado.", "atendeu", {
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
        demais: fone
          ? [
              acaoUI("whats", {
                rotulo: "Abrir WhatsApp com a mensagem",
                icone: MessageSquare,
                onClick: () => void abrirWhats(),
                desativada: !!pending,
              }),
              abrirFicha,
            ]
          : [abrirFicha],
      };
    }

    const whatsPronta = acaoUI("whats", {
      rotulo: "Abrir WhatsApp com a mensagem",
      icone: MessageSquare,
      onClick: () => void abrirWhats(),
      desativada: !!pending || !fone,
    });
    const semMensagem = acaoUI("whats_livre", {
      rotulo: "Abrir sem a mensagem",
      icone: MessageSquare,
      titulo: "Abre a conversa sem a mensagem pronta — você escreve do seu jeito",
      onClick: () => void abrirWhatsLivre(),
      desativada: !!pending,
    });
    // Item que envelheceu (grupo Decidir): a segunda ação é encerrar.
    if (grupo === "decidir") {
      return {
        ...vazio,
        principal: whatsPronta,
        secundaria: encerrarAcao,
        demais: fone ? [semMensagem, liguei, abrirFicha] : [liguei, abrirFicha],
      };
    }
    return {
      ...vazio,
      principal: whatsPronta,
      secundaria: liguei,
      demais: fone ? [semMensagem, abrirFicha] : [abrirFicha],
    };
  }

  /* ── Faxina: manter (retomar a cadência) ou encerrar ── */
  if (acao.tipo === "faxina") {
    return {
      ...vazio,
      principal: acaoUI("manter", {
        rotulo: "Manter",
        estilo: "outline",
        titulo: "Retoma a cadência de follow-up — a linha volta amanhã",
        onClick: () =>
          void agir(
            { acao: "faxina_retomar" },
            "Cadência retomada — volta pra sua fila amanhã.",
            "manter",
          ),
        desativada: !!pending,
      }),
      secundaria: {
        ...encerrarAcao,
        onClick: () => encerrar({ acao: "decisao_perdido", faxina: true }),
      },
    };
  }

  /* ── Passo de MENSAGEM: abre o WhatsApp com a mensagem pronta ── */
  if (acao.tipo === "mensagem") {
    const executar = async (livre: boolean) => {
      const r = await agir(
        { acao: "executar_mensagem", ...(livre ? { livre: true } : {}) },
        livre
          ? "Contato registrado — abra e escreva do seu jeito."
          : "Mensagem registrada — só apertar enviar no WhatsApp.",
        livre ? "mensagem_livre" : "mensagem",
      );
      if (r && typeof r.waUrl === "string") {
        window.open(r.waUrl, "_blank", "noopener,noreferrer");
      }
    };
    return {
      ...vazio,
      principal: acaoUI("mensagem", {
        rotulo: "Abrir WhatsApp com a mensagem",
        icone: MessageSquare,
        onClick: () => void executar(false),
        desativada: !!pending,
      }),
      secundaria: respondeu,
      demais: [
        ...(fone
          ? [
              acaoUI("mensagem_livre", {
                rotulo: "Abrir sem a mensagem",
                icone: MessageSquare,
                titulo: "Abre a conversa sem a mensagem pronta — você escreve do seu jeito",
                onClick: () => void executar(true),
                desativada: !!pending,
              }),
            ]
          : []),
        adiar,
        pular,
        abrirFicha,
      ],
    };
  }

  /* ── Passo de LIGAÇÃO: número + desfecho em 1 toque ── */
  if (acao.tipo === "ligacao") {
    const temMsg = !!acao.temMensagem;
    return {
      ...vazio,
      principal: acaoUI("atendeu", {
        rotulo: "Liguei — atendeu",
        icone: Check,
        onClick: () =>
          void agir(
            { acao: "executar_ligacao", resultado: "atendeu" },
            "Boa ligação! A cadência segue.",
            "atendeu",
          ),
        desativada: !!pending,
      }),
      secundaria: acaoUI("nao_atendeu", {
        rotulo: "Não atendeu",
        icone: temMsg ? MessageSquare : PhoneMissed,
        titulo: temMsg
          ? "Registra e abre a mensagem de apoio no WhatsApp"
          : "Registra e agenda o próximo passo",
        onClick: async () => {
          const r = await agir(
            { acao: "executar_ligacao", resultado: "nao_atendeu", enviarMensagem: temMsg },
            temMsg
              ? "Registrado — mensagem de apoio pronta no WhatsApp."
              : "Registrado — próximo passo já agendado.",
            "nao_atendeu",
          );
          if (r && typeof (r as Record<string, unknown>).waUrl === "string") {
            window.open((r as { waUrl: string }).waUrl, "_blank", "noopener,noreferrer");
          }
        },
        desativada: !!pending,
      }),
      demais: [adiar, pular, abrirFicha],
    };
  }

  /* ── DECISÃO de fim de cadência: manter por mais 7 dias ou encerrar ── */
  return {
    ...vazio,
    principal: acaoUI("manter", {
      rotulo: "Manter",
      estilo: "outline",
      titulo: "Mantém o lead por mais 7 dias (pede uma nota curta)",
      onClick: () => setManterAberto((v) => !v),
      desativada: !!pending,
    }),
    secundaria: encerrarAcao,
    pedeAbrir: manterAberto,
    extra: manterAberto ? (
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nota.trim()) return;
          void agir({ acao: "decisao_manter", nota: nota.trim() }, "Mantido por mais 7 dias.", "manter");
        }}
      >
        <Input
          autoFocus
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          placeholder="Por que vale insistir? (1 linha)"
          className="h-8 max-w-sm"
          maxLength={140}
          aria-label="Por que vale insistir?"
        />
        <Button size="sm" variant="tonal" type="submit" disabled={!nota.trim() || !!pending}>
          {pending === "manter" ? <Loader2 className="animate-spin" /> : "Ok"}
        </Button>
      </form>
    ) : null,
  };

}
