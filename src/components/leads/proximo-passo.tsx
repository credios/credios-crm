"use client";

import { Loader2, MoreHorizontal, Phone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { useFichaAbas } from "./lead-ficha-abas";
import { StatusBadge } from "./status-badge";
import { useRegistroNaTela } from "@/components/reunioes/pendencias";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { comDesfazer } from "@/lib/desfazer";
import { formatPhoneNacional, whatsappUrl } from "@/lib/formatters/phone";
import { abrirWhatsAposAcao, urlWhatsapp } from "@/lib/leads/abrir-whatsapp";
import type { AcaoPasso, ProximoPasso as DadosProximoPasso } from "@/lib/leads/proximo-passo";
import { abrirRegistroDaReuniao, tratarLeadCongelado, type ReuniaoParaRegistrar } from "@/lib/reunioes/evento";
import { cn } from "@/lib/utils";

/** Eventos que o cabeçalho escuta (abre o diálogo, sem levar estado até aqui). */
export const EVENTO_TROCAR_CONSULTOR = "crm:ficha:trocar-consultor";
export const EVENTO_SIMULACAO_FUNDO = "crm:ficha:simulacao-fundo";

type Props = {
  leadId: string;
  passo: DadosProximoPasso;
  whatsapp: string | null;
  /** Texto da mensagem pronta do passo (para "Ver mensagem" e o primeiro contato). */
  mensagem: string | null;
  /** Reunião que pede registro. */
  reuniao: ReuniaoParaRegistrar | null;
  /** Link do Meet da reunião marcada. */
  meetLink: string | null;
  documentosNovos: number;
};

async function post(url: string, body: unknown): Promise<{ ok: boolean; json: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, json };
}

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
  passo,
  whatsapp,
  mensagem,
  reuniao,
  meetLink,
  documentosNovos,
}: Props) {
  const router = useRouter();
  useRegistroNaTela(passo.acaoPrincipal?.id === "registrar_reuniao" && reuniao !== null);
  const { irPara } = useFichaAbas();
  const [pending, setPending] = useState<string | null>(null);
  const [previa, setPrevia] = useState(false);
  const [mantendo, setMantendo] = useState(false);
  const [nota, setNota] = useState("");
  const [encerrando, setEncerrando] = useState(false);

  const tom = TOM[passo.tom];
  const base = whatsappUrl(whatsapp);
  const cad = passo.cadencia;

  function erro(json: Record<string, unknown>) {
    toast.error("Não foi possível concluir.", {
      description: typeof json.error === "string" ? json.error : "Tente de novo.",
    });
  }

  /** Chama a rota da cadência e atualiza a ficha. */
  async function cadencia(body: unknown, sucesso: string, chave: string): Promise<Record<string, unknown> | null> {
    setPending(chave);
    const { ok, json } = await post(`/api/leads/${leadId}/cadencia`, body);
    setPending(null);
    if (!ok) {
      erro(json);
      return null;
    }
    toast.success(sucesso);
    router.refresh();
    return json;
  }

  async function abrirWhatsapp(comMensagem: boolean) {
    const chave = comMensagem ? "whatsapp" : "whatsapp_livre";
    setPending(chave);
    const concluiu = await abrirWhatsAposAcao(async () => {
      if (cad?.tipo === "mensagem") {
        // O servidor monta o texto (com links por lead), registra e avança o passo.
        const { ok, json } = await post(`/api/leads/${leadId}/cadencia`, {
          acao: "executar_mensagem",
          ...(comMensagem ? {} : { livre: true }),
        });
        if (!ok) {
          erro(json);
          return false;
        }
        return typeof json.waUrl === "string" ? json.waUrl : null;
      }
      // Primeiro contato: registra o contato e abre com a mensagem pronta do status.
      const texto = comMensagem ? mensagem : null;
      const { ok, json } = await post(`/api/leads/${leadId}/interacoes`, {
        tipo: "whatsapp_enviado",
        conteudo: texto
          ? "Mensagem pronta enviada pelo WhatsApp (ficha)."
          : "Contato por WhatsApp (mensagem livre, fora do padrão).",
        metadata: texto ? { ficha: true, mensagem: texto } : { ficha: true, livre: true },
      });
      if (!ok) {
        erro(json);
        return false;
      }
      return urlWhatsapp(base, texto);
    });
    setPending(null);
    if (concluiu) {
      toast.success("Contato registrado.");
      router.refresh();
    }
  }

  async function ligacao(atendeu: boolean) {
    const temMensagem = !atendeu && cad?.temMensagem === true;
    setPending(atendeu ? "atendeu" : "nao_atendeu");
    const concluiu = await abrirWhatsAposAcao(async () => {
      const { ok, json } = await post(`/api/leads/${leadId}/cadencia`, {
        acao: "executar_ligacao",
        resultado: atendeu ? "atendeu" : "nao_atendeu",
        ...(temMensagem ? { enviarMensagem: true } : {}),
      });
      if (!ok) {
        erro(json);
        return false;
      }
      return typeof json.waUrl === "string" ? json.waUrl : null;
    });
    setPending(null);
    if (concluiu) {
      toast.success(atendeu ? "Ligação registrada." : "Registrado. O próximo passo já está agendado.");
      router.refresh();
    }
  }

  /** Registro simples de contato (ou de tentativa) com o cliente que espera. */
  async function registrar(corpo: Record<string, unknown>, sucesso: string, chave: string) {
    setPending(chave);
    const { ok, json } = await post(`/api/leads/${leadId}/interacoes`, corpo);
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
    const { ok, json } = await post(`/api/leads/${leadId}/perfil-acoes`, { acao: "assumir" });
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
    const { ok, json } = await post(`/api/leads/${leadId}/interacoes`, {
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
        const { ok, json } = await post(`/api/leads/${leadId}/cadencia`, { acao: "decisao_perdido" });
        if (!ok) {
          setEncerrando(false);
          if (!tratarLeadCongelado(json)) erro(json);
          return;
        }
        router.refresh();
      },
    });
  }

  async function manter() {
    if (!nota.trim()) return;
    const r = await cadencia({ acao: "decisao_manter", nota: nota.trim() }, "Mantido por mais 7 dias.", "manter");
    if (r) {
      setMantendo(false);
      setNota("");
    }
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
      case "adiar":
        return void cadencia({ acao: "adiar" }, "Adiado para amanhã.", "adiar");
      case "pular":
        return void cadencia({ acao: "pular" }, "Passo pulado.", "pular");
      case "decisao_manter":
        return setMantendo((v) => !v);
      case "decisao_encerrar":
        return encerrar();
      case "ver_documentos":
        return irPara("documentos");
      case "revisei":
        return void revisei();
      case "registrar_reuniao":
        if (reuniao) abrirRegistroDaReuniao(reuniao);
        return;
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
        return setPrevia((v) => !v);
      default:
        return;
    }
  }

  const ocupado = pending !== null || encerrando;
  const botaoPrincipal = passo.acaoPrincipal;
  const [secundaria, ...demais] = passo.secundarias;
  const menu = [...demais, ...passo.menu].filter(
    (a) => a.id !== "ver_mensagem" || mensagem,
  );
  const ehDecisao = cad?.tipo === "decisao";
  const telefone = cad?.tipo === "ligacao" && whatsapp ? formatPhoneNacional(whatsapp) : null;

  function botao(a: AcaoPasso, destaque: "principal" | "secundaria") {
    const girando =
      (a.id === "whatsapp_registrar" && (pending === "whatsapp")) ||
      (a.id === "ligacao_atendeu" && pending === "atendeu") ||
      (a.id === "ligacao_nao_atendeu" && pending === "nao_atendeu") ||
      (a.id === "whatsapp_sem_mensagem" && pending === "whatsapp_livre") ||
      (a.id === "ja_falei" && pending === "ja_falei") ||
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
        {a.id === "decisao_encerrar" && encerrando ? "Encerrando…" : a.rotulo}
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
          {ehDecisao && (
            <>
              {passo.secundarias.map((a) => botao(a, "secundaria"))}
            </>
          )}
          {!ehDecisao && secundaria && botao(secundaria, "secundaria")}
          {!ehDecisao && menu.length > 0 && (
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

      {mantendo && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void manter();
          }}
        >
          <Input
            autoFocus
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Por que vale insistir? (uma linha)"
            aria-label="Por que vale insistir"
            className="h-8 w-80 max-w-full"
            maxLength={140}
          />
          <Button type="submit" disabled={!nota.trim() || pending === "manter"}>
            {pending === "manter" && <Loader2 className="animate-spin" />}
            Manter
          </Button>
        </form>
      )}

      {previa && mensagem && (
        <p className="mt-3 whitespace-pre-wrap rounded-md bg-raised px-3 py-2 text-sm leading-5 text-fg-primary">
          {mensagem}
        </p>
      )}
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
