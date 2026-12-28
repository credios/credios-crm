"use client";

import { Check, Copy, Loader2, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { whatsappUrl } from "@/lib/formatters/phone";
import { abrirWhatsAposAcao, urlWhatsapp } from "@/lib/leads/abrir-whatsapp";
import { faltaNoResumo, RESUMO_MAX, type ResultadoReuniao } from "@/lib/reunioes/desfecho";
import type { ReuniaoParaRegistrar } from "@/lib/reunioes/evento";
import { cn } from "@/lib/utils";

import { BotaoDitar } from "./ditado";
import { AvisarCliente } from "./mudar-horario";

// O registro da reunião: aconteceu? → resumo (escrito ou ditado) → mensagem ao
// cliente. O mesmo componente na ficha, na Minha mesa, na janela e na tela de
// pausa. Grava primeiro e só depois prepara a mensagem: se a IA falhar, o
// registro já valeu.

type Mensagem = { texto: string; retorno: string | null; segue: boolean; completa: boolean };

type Props = {
  reuniao: ReuniaoParaRegistrar;
  /** Gravou (ou alguém já tinha gravado): a lista de pendências precisa atualizar. */
  onRegistrada: () => void;
  /** Terminou: fecha a janela. */
  onConcluir: () => void;
  /** Ditando ou gravando: a janela não pode fechar no meio. */
  onOcupado: (ocupado: boolean) => void;
};

const chaveRascunho = (id: string) => `crm:reuniao:${id}:resumo`;

export function lerRascunho(id: string): string {
  try {
    return window.localStorage.getItem(chaveRascunho(id)) ?? "";
  } catch {
    return "";
  }
}
function guardarRascunho(id: string, texto: string) {
  try {
    if (texto) window.localStorage.setItem(chaveRascunho(id), texto);
    else window.localStorage.removeItem(chaveRascunho(id));
  } catch {
    // Navegador sem armazenamento: só não guarda o rascunho.
  }
}

async function post(url: string, corpo?: unknown) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo ?? {}),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, json };
  } catch {
    return { ok: false, json: { error: "Sem conexão. O que você escreveu continua aqui." } as Record<string, unknown> };
  }
}
const erroDe = (json: Record<string, unknown>) =>
  typeof json.error === "string" ? json.error : "Tente de novo.";

export function RegistroReuniaoForm({ reuniao, onRegistrada, onConcluir, onOcupado }: Props) {
  const [mensagem, setMensagem] = useState<Mensagem | "preparando" | null>(null);

  async function preparar(resultado: ResultadoReuniao) {
    guardarRascunho(reuniao.reuniaoId, "");
    setMensagem("preparando");
    onRegistrada();
    const { ok, json } = await post(`/api/reunioes/${reuniao.reuniaoId}/mensagem`);
    if (ok) return setMensagem(json as unknown as Mensagem);
    // Sem a mensagem pronta: o registro já está feito, segue em branco.
    const nome = reuniao.leadNome.trim().split(/\s+/)[0];
    setMensagem({
      texto: resultado === "realizada" ? `${nome}, foi um prazer conversar com você!\n\n` : `Oi, ${nome}! `,
      retorno: null,
      segue: true,
      completa: false,
    });
  }

  if (mensagem) {
    return <EtapaMensagem reuniao={reuniao} mensagem={mensagem} onConcluir={onConcluir} />;
  }
  return (
    <EtapaRegistro
      reuniao={reuniao}
      onOcupado={onOcupado}
      onGravada={(r) => void preparar(r)}
      onJaRegistrada={() => {
        onRegistrada();
        onConcluir();
      }}
    />
  );
}

/* ── 1. O que aconteceu ── */

const NAO_ACONTECEU: { valor: Exclude<ResultadoReuniao, "realizada">; rotulo: string; detalhe: string }[] = [
  {
    valor: "no_show",
    rotulo: "O cliente não veio",
    detalhe: "O convite para marcar outro horário entra na sua fila.",
  },
  {
    valor: "consultor_ausente",
    rotulo: "Eu não consegui entrar",
    detalhe: "Não conta como falta do cliente. Você recebe um aviso para falar com ele.",
  },
  {
    valor: "remarcada",
    rotulo: "Remarcamos para outro horário",
    detalhe: "A nova reunião entra na sua agenda.",
  },
];

function EtapaRegistro({
  reuniao,
  onOcupado,
  onGravada,
  onJaRegistrada,
}: {
  reuniao: ReuniaoParaRegistrar;
  onOcupado: (ocupado: boolean) => void;
  onGravada: (r: ResultadoReuniao) => void;
  onJaRegistrada: () => void;
}) {
  const id = useId();
  const [aconteceu, setAconteceu] = useState<boolean | null>(() =>
    reuniao.antecipada || lerRascunho(reuniao.reuniaoId) ? true : null,
  );
  const [motivo, setMotivo] = useState<Exclude<ResultadoReuniao, "realizada"> | null>(null);
  const [resumo, setResumo] = useState(() => lerRascunho(reuniao.reuniaoId));
  const [nota, setNota] = useState("");
  const [dia, setDia] = useState("");
  const [hora, setHora] = useState("");
  const [avisar, setAvisar] = useState(true);
  const [ditando, setDitando] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  /** Outra pessoa registrou enquanto esta escrevia: o texto não pode sumir. */
  const [chegouAntes, setChegouAntes] = useState(false);

  const falta = faltaNoResumo(resumo);
  const resultado: ResultadoReuniao | null = aconteceu ? "realizada" : aconteceu === false ? motivo : null;
  const pronto =
    resultado === "realizada" ? !falta : resultado === "remarcada" ? Boolean(dia && hora) : resultado !== null;

  function escrever(texto: string) {
    const t = texto.slice(0, RESUMO_MAX);
    setResumo(t);
    guardarRascunho(reuniao.reuniaoId, t);
  }
  function juntarDitado(texto: string) {
    setResumo((atual) => {
      const t = `${atual.trimEnd()}${atual.trim() ? " " : ""}${texto}`.slice(0, RESUMO_MAX);
      guardarRascunho(reuniao.reuniaoId, t);
      return t;
    });
  }

  async function registrar() {
    if (!resultado || !pronto) return;
    setErro(null);
    setGravando(true);
    const { ok, json } = await post(`/api/reunioes/${reuniao.reuniaoId}/desfecho`, {
      resultado,
      ...(resultado === "realizada" ? { resumo } : { nota }),
      ...(resultado === "remarcada" ? { novoInicio: `${dia}T${hora}:00-03:00`, avisarCliente: avisar } : {}),
    });
    setGravando(false);
    if (ok) {
      if (typeof json.mantida === "string") {
        toast.info(`O cliente já tinha escolhido outro horário: ${json.mantida}.`, {
          description: "Mantive esse. Se preferir o seu, combine com ele e use “Mudar horário” na ficha.",
        });
      }
      return onGravada(resultado);
    }
    if (json.code === "ja_registrada") {
      if (resultado === "realizada") return setChegouAntes(true);
      toast.info("Esta reunião já tinha sido registrada.");
      return onJaRegistrada();
    }
    setErro(erroDe(json));
  }

  const ocupado = gravando || ditando;
  useEffect(() => {
    onOcupado(ocupado);
    return () => onOcupado(false);
  }, [ocupado, onOcupado]);

  async function guardarComoAnotacao() {
    setGravando(true);
    const { ok, json } = await post(`/api/leads/${reuniao.leadId}/anotacoes`, {
      conteudo: `Reunião de ${reuniao.quando}:\n${resumo}`,
    });
    setGravando(false);
    if (!ok) return setErro(erroDe(json));
    toast.success("Resumo guardado como anotação na ficha.");
    terminar();
  }
  function terminar() {
    guardarRascunho(reuniao.reuniaoId, "");
    onJaRegistrada();
  }

  if (chegouAntes) {
    return (
      <div className="grid gap-4">
        <Alert variant="warning">
          <AlertTitle>
            Outra pessoa registrou esta reunião enquanto você escrevia. O seu resumo ainda não foi guardado.
          </AlertTitle>
        </Alert>
        <Textarea
          aria-label="O seu resumo"
          value={resumo}
          onChange={(e) => escrever(e.target.value)}
          className="min-h-32 max-h-[40dvh]"
        />
        {erro && (
          <Alert variant="danger">
            <AlertTitle>{erro}</AlertTitle>
          </Alert>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={terminar} disabled={gravando}>
            Descartar
          </Button>
          <Button onClick={() => void guardarComoAnotacao()} disabled={gravando || !resumo.trim()}>
            {gravando && <Loader2 className="animate-spin" />}
            Guardar como anotação
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void registrar();
      }}
    >
      {/* Antes da hora só existe uma resposta: ela já aconteceu. */}
      {!reuniao.antecipada && (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="A reunião aconteceu?">
          <Escolha ativa={aconteceu === true} onClick={() => setAconteceu(true)} disabled={ocupado}>
            <Check />
            Aconteceu
          </Escolha>
          <Escolha ativa={aconteceu === false} onClick={() => setAconteceu(false)} disabled={ocupado}>
            <X />
            Não aconteceu
          </Escolha>
        </div>
      )}

      {aconteceu === true && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-resumo`}>O que vocês conversaram e combinaram?</Label>
          <Textarea
            id={`${id}-resumo`}
            autoFocus
            value={resumo}
            onChange={(e) => escrever(e.target.value)}
            disabled={gravando}
            aria-describedby={`${id}-falta`}
            className="min-h-32 max-h-[40dvh]"
            placeholder="Ex.: quer R$ 300 mil para quitar dívidas. Vai conversar com o marido sobre a parcela e mandar os documentos até sexta. Eu ligo na segunda para acompanhar."
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              id={`${id}-falta`}
              aria-live="polite"
              className={cn("text-xs", falta ? "text-fg-secondary" : "text-success-fg")}
            >
              {ditando ? "Pode falar. Conte o que ficou combinado." : (falta ?? "Pronto para registrar.")}
            </p>
            <BotaoDitar onTexto={juntarDitado} onOcupado={setDitando} disabled={gravando} />
          </div>
        </div>
      )}

      {aconteceu === false && (
        <div className="grid gap-3">
          <RadioGroup
            value={motivo ?? ""}
            onValueChange={(v) => setMotivo(v as typeof motivo)}
            aria-label="O que houve?"
          >
            {NAO_ACONTECEU.map((o) => (
              <label
                key={o.valor}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5",
                  motivo === o.valor ? "border-primary bg-selected" : "border-line hover:bg-hover",
                )}
              >
                <RadioGroupItem value={o.valor} className="mt-0.5" />
                <span className="grid gap-0.5">
                  <span className="text-sm font-medium text-fg-primary">{o.rotulo}</span>
                  <span className="text-xs text-fg-secondary">{o.detalhe}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          {motivo === "remarcada" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-dia`}>Novo dia</Label>
                  <Input id={`${id}-dia`} type="date" value={dia} onChange={(e) => setDia(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-hora`}>Horário</Label>
                  <Input id={`${id}-hora`} type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
                </div>
              </div>
              <AvisarCliente avisar={avisar} aoMudar={setAvisar} disabled={ocupado} />
            </>
          )}
          {motivo && (
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-nota`}>Observação (opcional)</Label>
              <Input
                id={`${id}-nota`}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                maxLength={500}
                placeholder="Ex.: avisou por mensagem que estava no trânsito"
              />
            </div>
          )}
        </div>
      )}

      {erro && (
        <Alert variant="danger">
          <AlertTitle>{erro}</AlertTitle>
        </Alert>
      )}

      {aconteceu !== null && (
        <Button type="submit" size="lg" disabled={!pronto || ocupado}>
          {gravando && <Loader2 className="animate-spin" />}
          {gravando ? "Registrando…" : "Registrar"}
        </Button>
      )}
    </form>
  );
}

function Escolha({
  ativa,
  onClick,
  disabled,
  children,
}: {
  ativa: boolean;
  onClick: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativa}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex h-12 items-center justify-center gap-2 rounded-lg border text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50 [&_svg]:size-4",
        ativa
          ? "border-primary bg-selected text-primary-soft-fg"
          : "border-line-strong bg-raised text-fg-primary hover:bg-hover",
      )}
    >
      {children}
    </button>
  );
}

/* ── 2. A mensagem ao cliente ── */

const FMT_DIA = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  timeZone: "America/Sao_Paulo",
});

function EtapaMensagem({
  reuniao,
  mensagem,
  onConcluir,
}: {
  reuniao: ReuniaoParaRegistrar;
  mensagem: Mensagem | "preparando";
  onConcluir: () => void;
}) {
  const nome = reuniao.leadNome.trim().split(/\s+/)[0];
  if (mensagem === "preparando") {
    return (
      <div className="grid gap-3" aria-live="polite">
        <p className="text-sm text-fg-secondary">
          Registrado. Escrevendo a mensagem para {nome} com o que vocês combinaram…
        </p>
        <Skeleton className="h-36 w-full" />
        <Button variant="ghost" onClick={onConcluir}>
          Fechar sem a mensagem
        </Button>
      </div>
    );
  }
  return <MensagemPronta reuniao={reuniao} nome={nome ?? reuniao.leadNome} mensagem={mensagem} onConcluir={onConcluir} />;
}

function MensagemPronta({
  reuniao,
  nome,
  mensagem,
  onConcluir,
}: {
  reuniao: ReuniaoParaRegistrar;
  nome: string;
  mensagem: Mensagem;
  onConcluir: () => void;
}) {
  const id = useId();
  const [texto, setTexto] = useState(mensagem.texto);
  const [lembrar, setLembrar] = useState(Boolean(mensagem.retorno));
  const [dia, setDia] = useState(mensagem.retorno ?? "");
  const [pendente, setPendente] = useState(false);
  const link = whatsappUrl(reuniao.leadWhatsapp);
  const retorno = lembrar && dia ? dia : null;

  // O foco vai para o texto a conferir; no celular não, para o teclado não cobrir a tela.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) document.getElementById(`${id}-texto`)?.focus();
  }, [id]);

  function avisoLembrete(json: Record<string, unknown>) {
    if (json.lembrete === true && retorno) {
      return `Você será lembrado na ${FMT_DIA.format(new Date(`${retorno}T12:00:00-03:00`))}.`;
    }
    return undefined;
  }

  async function enviar() {
    setPendente(true);
    const abriu = await abrirWhatsAposAcao(async () => {
      const { ok, json } = await post(`/api/reunioes/${reuniao.reuniaoId}/enviada`, { texto, retorno });
      if (!ok) {
        toast.error("Não foi possível registrar o envio.", { description: erroDe(json) });
        return false;
      }
      toast.success("Mensagem aberta no WhatsApp.", { description: avisoLembrete(json) });
      return urlWhatsapp(link, texto);
    });
    setPendente(false);
    if (abriu) onConcluir();
  }

  async function agoraNao() {
    if (retorno) {
      setPendente(true);
      const { ok, json } = await post(`/api/reunioes/${reuniao.reuniaoId}/enviada`, { semEnviar: true, retorno });
      setPendente(false);
      if (ok) toast.success("Lembrete criado.", { description: avisoLembrete(json) });
      else toast.error("O lembrete não foi criado.", { description: erroDe(json) });
    }
    onConcluir();
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Mensagem copiada.");
    } catch {
      toast.error("Não consegui copiar. Selecione o texto e copie.");
    }
  }

  return (
    <div className="grid gap-4">
      {!mensagem.completa && (
        <Alert variant="warning">
          <AlertTitle>Não encontrei os combinados no seu resumo. Complete a mensagem antes de enviar.</AlertTitle>
        </Alert>
      )}
      {!mensagem.segue && (
        <Alert variant="info">
          <AlertTitle>
            Pelo resumo, {nome} não vai seguir com o crédito. Depois de enviar, encerre o cliente na ficha.
          </AlertTitle>
        </Alert>
      )}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-texto`}>Mensagem para {nome}: confira e ajuste antes de enviar</Label>
        <Textarea
          id={`${id}-texto`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="min-h-40 max-h-[45dvh]"
        />
      </div>
      <div className="flex min-h-(--control-h) flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex items-center gap-2 text-sm text-fg-primary">
          <Checkbox checked={lembrar} onCheckedChange={(v) => setLembrar(v === true)} disabled={pendente} />
          Me lembrar de voltar a falar com {nome}
        </label>
        {lembrar && (
          <Input
            type="date"
            aria-label="Dia do lembrete"
            className="w-40"
            value={dia}
            onChange={(e) => setDia(e.target.value)}
            disabled={pendente}
          />
        )}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={() => void agoraNao()} disabled={pendente}>
          Agora não
        </Button>
        <Button variant="outline" onClick={() => void copiar()} disabled={pendente || !texto.trim()}>
          <Copy />
          Copiar
        </Button>
        {link && (
          <Button onClick={() => void enviar()} disabled={pendente || !texto.trim()}>
            {pendente && <Loader2 className="animate-spin" />}
            Abrir no WhatsApp
          </Button>
        )}
      </div>
    </div>
  );
}
