"use client";

import { Loader2, MoreHorizontal, Phone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { useFichaAbas } from "./lead-ficha-abas";
import { StatusBadge } from "./status-badge";
import { useRegistroNaTela } from "@/components/reunioes/pendencias";
import { AdiarOpcoes, type Adiamento } from "@/components/mensagens/adiar-opcoes";
import {
  abrirNoWhatsapp,
  avisarFalha,
  encerrarComDespedida,
  pedeAjuste,
  postar,
  registrarLigacao,
} from "@/components/mensagens/enviar";
import { MensagensDialogo } from "@/components/mensagens/mensagens-dialogo";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { comDesfazer } from "@/lib/desfazer";
import { formatPhoneNacional } from "@/lib/formatters/phone";
import {
  ACOES_REUNIAO_MARCADA,
  type AcaoPasso,
  type ProximoPasso as DadosProximoPasso,
} from "@/lib/leads/proximo-passo";
import type { MensagemDaAcao, PainelMensagens } from "@/lib/mensagens/tipos";
import {
  abrirMudarHorario,
  abrirRegistroDaReuniao,
  tratarLeadCongelado,
  type ReuniaoMarcada,
} from "@/lib/reunioes/evento";
import { cn } from "@/lib/utils";

/** Eventos que o cabeçalho escuta (abre o diálogo, sem levar estado até aqui). */
export const EVENTO_TROCAR_CONSULTOR = "crm:ficha:trocar-consultor";
export const EVENTO_SIMULACAO_FUNDO = "crm:ficha:simulacao-fundo";

type Props = {
  leadId: string;
  leadNome: string;
  passo: DadosProximoPasso;
  whatsapp: string | null;
  /** A mensagem pronta do passo: a que sai, a de apoio da ligação ou a despedida. */
  mensagem: MensagemDaAcao | null;
  /** `chaveDaTarefa`: aba velha não conclui a tarefa seguinte. */
  tarefa: string | null;
  painel: PainelMensagens | null;
  /** Reunião que pede registro. */
  reuniao: ReuniaoMarcada | null;
  /** Reunião marcada para depois, quando quem olha pode mexer nela. */
  reuniaoFutura: ReuniaoMarcada | null;
  /** Link do Meet da reunião marcada. */
  meetLink: string | null;
  documentosNovos: number;
};

const TOM = {
  acao: {
    fundo: "bg-primary-soft",
    ponto: "bg-brand",
    titulo: "text-fg-primary",
  },
  atraso: {
    fundo: "bg-danger-bg",
    ponto: "bg-danger",
    titulo: "text-danger-fg",
  },
  info: {
    fundo: "bg-sunken",
    ponto: "bg-fg-tertiary",
    titulo: "text-fg-primary",
  },
} as const;

/**
 * "Próximo passo" (plano de design, 2.4.1): uma linha, entre o cabeçalho e o
 * corpo, que diz o que fazer agora neste lead — a mesma lógica dos cartões da
 * Minha mesa, aplicada a um lead. A ação principal faz tudo (monta a mensagem,
 * registra o contato, abre o WhatsApp), como na mesa.
 */
export function ProximoPasso({
  leadId,
  leadNome,
  passo,
  whatsapp,
  mensagem,
  tarefa,
  painel,
  reuniao,
  reuniaoFutura,
  meetLink,
  documentosNovos,
}: Props) {
  const router = useRouter();
  useRegistroNaTela(passo.acaoPrincipal?.id === "registrar_reuniao" && reuniao !== null);
  const { irPara } = useFichaAbas();
  const [pending, setPending] = useState<string | null>(null);
  const [adiando, setAdiando] = useState(false);
  /**
   * Janela de mensagens aberta no ajuste desta. `depois`: a tarefa já foi
   * registrada (ligação não atendida), então o painel da página está velho.
   */
  const [ajustando, setAjustando] = useState<{ id: string; depois?: boolean } | null>(null);
  const [encerrando, setEncerrando] = useState(false);

  const tom = TOM[passo.tom];
  const cad = passo.cadencia;
  // Só a tarefa que está na tela: nos outros passos, a mensagem não a conclui.
  const tarefaDaTela = cad || passo.tipo === "primeiro_contato" ? tarefa : null;

  const erro = (json: Record<string, unknown>) => avisarFalha("Não foi possível concluir.", json);

  /** Chama a rota da cadência e atualiza a ficha. */
  async function cadencia(body: Record<string, unknown>, sucesso: string, chave: string): Promise<Record<string, unknown> | null> {
    setPending(chave);
    const { ok, json } = await postar(`/api/leads/${leadId}/cadencia`, { ...body, tarefa: tarefaDaTela });
    setPending(null);
    if (!ok) {
      erro(json);
      if (json.code === "tarefa_mudou") router.refresh();
      return null;
    }
    toast.success(sucesso);
    router.refresh();
    return json;
  }

  async function abrirWhatsapp(comMensagem: boolean) {
    const usar = comMensagem ? mensagem : null;
    // Falta completar o texto: mostra o quê antes de registrar qualquer coisa.
    if (usar && pedeAjuste(usar)) return setAjustando({ id: usar.id });
    setPending(comMensagem ? "whatsapp" : "whatsapp_livre");
    const r = await abrirNoWhatsapp(leadId, { templateId: usar?.id ?? null, tarefa: tarefaDaTela });
    setPending(null);
    if (r === "completar" && usar) return setAjustando({ id: usar.id });
    if (r === "ok" || r === "mudou") router.refresh();
  }

  async function ligacao(atendeu: boolean) {
    const apoio = cad?.temMensagem ? mensagem : null;
    setPending(atendeu ? "atendeu" : "nao_atendeu");
    const r = await registrarLigacao(leadId, { atendeu, apoio, tarefa: tarefaDaTela });
    setPending(null);
    // A ficha atualiza quando a janela fechar.
    if (r === "ajustar" && apoio) return setAjustando({ id: apoio.id, depois: true });
    if (r !== "erro") router.refresh();
  }

  async function despedir() {
    if (!mensagem) return;
    setPending("despedida");
    const r = await encerrarComDespedida(leadId, { mensagem, tarefa: tarefaDaTela });
    setPending(null);
    if (r === "ajustar") return setAjustando({ id: mensagem.id });
    if (r !== "erro") router.refresh();
  }

  async function adiar(ate: Adiamento, quando: string) {
    const r = await cadencia({ acao: "adiar", ...ate }, `Adiado para ${quando}.`, "adiar");
    if (r) setAdiando(false);
  }

  /** Registro simples de contato (ou de tentativa) com o cliente que espera. */
  async function registrar(corpo: Record<string, unknown>, sucesso: string, chave: string) {
    setPending(chave);
    const { ok, json } = await postar(`/api/leads/${leadId}/interacoes`, corpo);
    setPending(null);
    if (!ok) {
      erro(json);
      return;
    }
    toast.success(sucesso);
    router.refresh();
  }

  async function assumir() {
    setPending("assumir");
    const { ok, json } = await postar(`/api/leads/${leadId}/perfil-acoes`, { acao: "assumir" });
    setPending(null);
    if (!ok) {
      erro(json);
      return;
    }
    toast.success("Atendimento assumido. A Heloísa não conduz mais a conversa.");
    router.refresh();
  }

  async function revisei() {
    setPending("revisei");
    const { ok, json } = await postar(`/api/leads/${leadId}/interacoes`, {
      tipo: "contato",
      conteudo: `Documentos do portal revisados (${documentosNovos} ${documentosNovos === 1 ? "novo" : "novos"}).`,
    });
    setPending(null);
    if (!ok) {
      erro(json);
      return;
    }
    toast.success("Revisão registrada.");
    router.refresh();
  }

  function encerrar() {
    setEncerrando(true);
    comDesfazer({
      rotulo: "Lead encerrado como perdido",
      aoDesfazer: () => setEncerrando(false),
      executar: async () => {
        const { ok, json } = await postar(`/api/leads/${leadId}/cadencia`, {
          acao: "decisao_perdido",
          tarefa: tarefaDaTela,
        });
        if (!ok) {
          setEncerrando(false);
          if (!tratarLeadCongelado(json)) erro(json);
          return;
        }
        router.refresh();
      },
    });
  }

  function mexerNaReuniao(a: AcaoPasso, alvo: ReuniaoMarcada) {
    if (a.id === "mudar_horario") abrirMudarHorario(alvo);
    else abrirRegistroDaReuniao({ ...alvo, antecipada: true });
  }

  function executar(a: AcaoPasso) {
    switch (a.id) {
      case "whatsapp_registrar":
        return void abrirWhatsapp(true);
      case "whatsapp_sem_mensagem":
        return void abrirWhatsapp(false);
      case "ligacao_atendeu":
        return void ligacao(true);
      case "ligacao_nao_atendeu":
        // Fora da cadência (cliente esperando): só registra a tentativa.
        if (!cad) {
          return void registrar(
            { tipo: "ligacao", conteudo: "Não atendeu", metadata: { atendida: false } },
            "Tentativa registrada.",
            "nao_atendeu",
          );
        }
        return void ligacao(false);
      case "ja_falei":
        return void registrar({ tipo: "contato", metadata: { promessa: true } }, "Contato registrado.", "ja_falei");
      case "assumir":
        return void assumir();
      case "ja_respondi":
        return void registrar({ tipo: "contato" }, "Contato registrado.", "ja_respondi");
      case "adiar":
        return setAdiando((v) => !v);
      case "pular":
        return void cadencia({ acao: "pular" }, "Passo pulado.", "pular");
      case "decisao_manter":
        return void cadencia({ acao: "decisao_manter" }, "Mantido por mais 7 dias.", "manter");
      case "encerrar_despedida":
        return void despedir();
      case "decisao_encerrar":
        return encerrar();
      case "ver_documentos":
        return irPara("documentos");
      case "revisei":
        return void revisei();
      case "registrar_reuniao":
        if (reuniao) abrirRegistroDaReuniao(reuniao);
        return;
      case "reuniao_aconteceu":
      case "mudar_horario": {
        // Em andamento, é a que está na tela; nos outros passos, a marcada.
        const alvo = passo.tipo === "reuniao_sem_desfecho" ? reuniao : reuniaoFutura;
        return alvo ? mexerNaReuniao(a, alvo) : undefined;
      }
      case "entrar_meet":
        if (meetLink) window.open(meetLink, "_blank", "noopener,noreferrer");
        return;
      case "reabrir":
      case "nao_vamos_seguir":
        // Abre o menu de status: quem decide para onde o lead vai (e o motivo,
        // se for encerrar) é o usuário.
        return void document.querySelector<HTMLElement>('[data-atalho="status"]')?.click();
      case "atribuir":
        return void window.dispatchEvent(new CustomEvent(EVENTO_TROCAR_CONSULTOR));
      case "simulacao_fundo":
        return void window.dispatchEvent(new CustomEvent(EVENTO_SIMULACAO_FUNDO));
      case "ver_mensagem":
        return setAjustando(mensagem && { id: mensagem.id });
      default:
        return;
    }
  }

  const ocupado = pending !== null || encerrando;
  const botaoPrincipal = passo.acaoPrincipal;
  const ehDecisao = cad?.tipo === "decisao";
  // Na decisão e na reunião marcada as duas saídas têm o mesmo peso e ficam à vista.
  const todasAVista = ehDecisao || passo.tipo === "reuniao_futura";
  const [secundaria, ...demais] = todasAVista ? [] : passo.secundarias;
  const menu = [...demais, ...passo.menu].filter(
    (a) => (a.id !== "ver_mensagem" && a.id !== "encerrar_despedida") || mensagem,
  );
  const telefone = (cad?.tipo === "ligacao" || ehDecisao) && whatsapp ? formatPhoneNacional(whatsapp) : null;

  function botao(a: AcaoPasso, destaque: "principal" | "secundaria") {
    const girando =
      (a.id === "whatsapp_registrar" && (pending === "whatsapp")) ||
      (a.id === "ligacao_atendeu" && pending === "atendeu") ||
      (a.id === "ligacao_nao_atendeu" && pending === "nao_atendeu") ||
      (a.id === "whatsapp_sem_mensagem" && pending === "whatsapp_livre") ||
      (a.id === "ja_falei" && pending === "ja_falei") ||
      (a.id === "ja_respondi" && pending === "ja_respondi") ||
      (a.id === "decisao_manter" && pending === "manter") ||
      (a.id === "assumir" && pending === "assumir") ||
      (a.id === "revisei" && pending === "revisei");
    const variante =
      destaque === "principal"
        ? "default"
        : a.id === "decisao_encerrar"
          ? "destructive"
          : "outline";
    return (
      <Button
        key={a.id}
        variant={variante}
        disabled={ocupado}
        onClick={() => executar(a)}
        aria-busy={girando || undefined}
      >
        {girando && <Loader2 className="animate-spin" />}
        {a.id === "decisao_encerrar" && encerrando
          ? "Encerrando…"
          : a.id === "ligacao_nao_atendeu" && !mensagem
            ? "Não atendeu"
            : a.rotulo}
      </Button>
    );
  }

  return (
    <section
      aria-label="Próximo passo"
      className={cn("rounded-lg px-4 py-2.5", tom.fundo)}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span aria-hidden className={cn("size-1.5 shrink-0 self-center rounded-full", tom.ponto)} />
          <span className={cn("text-sm font-semibold", tom.titulo)}>{passo.titulo}</span>
          {passo.prazo && (
            <span className={cn("text-sm", passo.tom === "atraso" ? "text-danger-fg" : "text-fg-secondary")}>
              · {passo.prazo}
            </span>
          )}
          {telefone && (
            <a
              href={`tel:+${(whatsapp ?? "").replace(/\D/g, "")}`}
              className="inline-flex items-center gap-1 text-sm text-text-link hover:underline"
            >
              <Phone className="size-3.5" aria-hidden />
              {telefone}
            </a>
          )}
          {passo.quemAtende &&
            (passo.quemAtende.aba ? (
              <button
                type="button"
                onClick={() => irPara(passo.quemAtende!.aba!)}
                className="text-xs text-fg-secondary hover:text-fg-primary hover:underline"
              >
                {passo.quemAtende.texto}
              </button>
            ) : (
              <span className="text-xs text-fg-secondary">{passo.quemAtende.texto}</span>
            ))}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2 max-md:w-full max-md:[&>button]:flex-1">
          {botaoPrincipal && botao(botaoPrincipal, "principal")}
          {todasAVista && passo.secundarias.map((a) => botao(a, "secundaria"))}
          {secundaria && botao(secundaria, "secundaria")}
          {menu.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon" aria-label="Mais opções do próximo passo" />}
              >
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {menu.map((a) => (
                  <DropdownMenuItem key={a.id} disabled={ocupado} onClick={() => executar(a)}>
                    {a.rotulo}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {passo.detalhe && <p className="mt-0.5 pl-3.5 text-sm text-fg-secondary">{passo.detalhe}</p>}

      {/* O passo é outro, mas há reunião marcada: ela pode já ter acontecido ou mudado de hora. */}
      {reuniaoFutura && passo.tipo !== "reuniao_futura" && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-subtle pt-2">
          <p className="pl-3.5 text-sm text-fg-primary">Reunião marcada para {reuniaoFutura.quando}</p>
          <div className="ml-auto flex flex-wrap items-center gap-2 max-md:w-full max-md:[&>button]:flex-1">
            {ACOES_REUNIAO_MARCADA.map((a) => (
              <Button
                key={a.id}
                variant="outline"
                disabled={ocupado}
                onClick={() => mexerNaReuniao(a, reuniaoFutura)}
              >
                {a.rotulo}
              </Button>
            ))}
          </div>
        </div>
      )}

      {adiando && (
        <div className="mt-2">
          <AdiarOpcoes ocupado={ocupado} aoEscolher={(ate, quando) => void adiar(ate, quando)} />
        </div>
      )}

      <MensagensDialogo
        leadId={leadId}
        leadNome={leadNome}
        whatsapp={whatsapp}
        aberto={ajustando !== null}
        aoMudar={(aberto) => {
          if (aberto) return;
          setAjustando(null);
          router.refresh();
        }}
        inicial={ajustando?.depois ? null : painel}
        ajustar={ajustando?.id ?? null}
        mensagemDaTarefa={cad?.tipo === "mensagem" ? (ajustando?.id ?? null) : null}
        despedida={ehDecisao ? (mensagem?.id ?? null) : null}
        aoRegistrar={() => undefined}
      />
    </section>
  );
}

/** Faixa fina: possível duplicidade de CPF com outro lead (admin e gerente). */
export function DuplicidadeAviso({
  outroId,
  outroNome,
  outroStatus,
}: {
  outroId: string;
  outroNome: string;
  outroStatus: string;
}) {
  return (
    <Alert variant="warning" className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <AlertTitle>Possível duplicidade</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>Mesmo CPF de</span>
        <Link href={`/leads/${outroId}`} className="font-medium text-text-link hover:underline">
          {outroNome}
        </Link>
        <StatusBadge status={outroStatus} />
        <Link href="/duplicidades" className="text-text-link hover:underline">
          Resolver
        </Link>
      </AlertDescription>
    </Alert>
  );
}
