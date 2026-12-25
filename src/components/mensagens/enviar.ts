"use client";

import { toast } from "sonner";

import { abrirWhatsAposAcao } from "@/lib/leads/abrir-whatsapp";
import { pendenciasDoTexto } from "@/lib/leads/mensagem-pronta";
import type { MensagemDaAcao } from "@/lib/mensagens/tipos";
import { tratarLeadCongelado } from "@/lib/reunioes/evento";

// Copiar, abrir no WhatsApp e "Já enviei": o mesmo caminho na ficha, no Próximo
// passo e na Minha mesa. Abrir registra o contato; copiar não registra nada.

export async function postar(
  url: string,
  corpo: unknown,
): Promise<{ ok: boolean; json: Record<string, unknown> }> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
    });
    return { ok: res.ok, json: ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown> };
  } catch {
    return { ok: false, json: { error: "Confira a conexão e tente de novo." } };
  }
}

export function avisarFalha(titulo: string, json: Record<string, unknown>) {
  toast.error(titulo, {
    description:
      typeof json.error === "string" && !/^[a-z_ ]+$/.test(json.error)
        ? json.error
        : "Tente de novo.",
  });
}

export type PedidoDeEnvio = {
  /** Null = conversa sem mensagem pronta. */
  templateId: string | null;
  /** O texto ajustado. */
  texto?: string;
  /** Mandar mesmo com trecho para completar. */
  confirmar?: boolean;
  /** A tarefa da tela, quando o envio é dela. */
  tarefa?: string | null;
};

/** `completar`: falta preencher algo, e nada foi registrado. */
export type ResultadoDoEnvio = "ok" | "completar" | "mudou" | "erro";

/** Falta completar algum trecho desta mensagem antes de mandar. */
export const pedeAjuste = (m: Pick<MensagemDaAcao, "texto"> | null): boolean =>
  !!m && pendenciasDoTexto(m.texto).length > 0;

/** Registra o contato e abre o WhatsApp com o texto. */
export async function abrirNoWhatsapp(leadId: string, pedido: PedidoDeEnvio): Promise<ResultadoDoEnvio> {
  let resultado = "erro" as ResultadoDoEnvio;
  await abrirWhatsAposAcao(async () => {
    const { ok, json } = await postar(`/api/leads/${leadId}/mensagens`, pedido);
    if (ok) {
      resultado = "ok";
      return typeof json.waUrl === "string" ? json.waUrl : null;
    }
    resultado =
      json.code === "pendencias" ? "completar" : json.code === "tarefa_mudou" ? "mudou" : "erro";
    if (resultado !== "completar") avisarFalha("Não foi possível abrir a mensagem.", json);
    return false;
  });
  if (resultado === "ok") {
    toast.success(
      pedido.templateId
        ? "Contato registrado. É só enviar no WhatsApp."
        : "Contato registrado. Escreva do seu jeito.",
    );
  }
  return resultado;
}

/** O que aconteceu com a ação da tarefa; `ajustar`: registrada, falta completar a mensagem. */
export type ResultadoDaTarefa = "ok" | "ajustar" | "mudou" | "erro";

/**
 * Tarefa de ligar. Não atendeu e há mensagem de apoio: registra a ligação e abre
 * o WhatsApp no mesmo toque. Se o texto precisa de ajuste, a ligação fica
 * registrada e quem chama abre o ajuste.
 */
export async function registrarLigacao(
  leadId: string,
  o: { atendeu: boolean; apoio: MensagemDaAcao | null; tarefa: string | null },
): Promise<ResultadoDaTarefa> {
  const apoio = o.atendeu ? null : o.apoio;
  const ajustar = pedeAjuste(apoio);
  let resultado = "erro" as ResultadoDaTarefa;
  const registrar = async () => {
    const { ok, json } = await postar(`/api/leads/${leadId}/cadencia`, {
      acao: "executar_ligacao",
      resultado: o.atendeu ? "atendeu" : "nao_atendeu",
      ...(apoio && !ajustar ? { enviarMensagem: true, apoio: apoio.id } : {}),
      tarefa: o.tarefa,
    });
    if (!ok) {
      if (json.code === "tarefa_mudou") resultado = "mudou";
      avisarFalha("Não foi possível registrar a ligação.", json);
      return false as const;
    }
    resultado = ajustar ? "ajustar" : "ok";
    return typeof json.waUrl === "string" ? json.waUrl : null;
  };
  // A aba do WhatsApp só abre quando há mensagem para mandar.
  if (apoio && !ajustar) await abrirWhatsAposAcao(registrar);
  else await registrar();
  if (resultado === "ok") {
    toast.success(
      o.atendeu
        ? "Ligação registrada."
        : apoio
          ? "Ligação registrada. É só enviar a mensagem no WhatsApp."
          : "Ligação registrada. A próxima tarefa já está agendada.",
    );
  } else if (resultado === "ajustar") {
    toast.success("Ligação registrada. Complete a mensagem antes de enviar.");
  }
  return resultado;
}

/**
 * Fim da etapa: encerra o lead e abre o WhatsApp com a despedida. `texto` é o
 * ajustado; com `jaEnviei` ela já saiu, então só registra e encerra. Falta
 * completar um trecho: `ajustar`, e nada foi registrado.
 */
export async function encerrarComDespedida(
  leadId: string,
  o: {
    mensagem: MensagemDaAcao;
    texto?: string;
    jaEnviei?: boolean;
    tarefa: string | null;
  },
): Promise<ResultadoDaTarefa> {
  if (o.texto == null && !o.jaEnviei && pedeAjuste(o.mensagem)) return "ajustar";
  let resultado = "erro" as ResultadoDaTarefa;
  const encerrar = async () => {
    const { ok, json } = await postar(`/api/leads/${leadId}/cadencia`, {
      acao: "decisao_perdido",
      despedida: o.mensagem.id,
      ...(o.texto != null ? { texto: o.texto, confirmar: true } : {}),
      ...(o.jaEnviei ? { jaEnviei: true } : {}),
      tarefa: o.tarefa,
    });
    if (!ok) {
      if (json.code === "tarefa_mudou") resultado = "mudou";
      if (!tratarLeadCongelado(json)) avisarFalha("Não foi possível encerrar o lead.", json);
      return false as const;
    }
    resultado = "ok";
    return typeof json.waUrl === "string" ? json.waUrl : null;
  };
  if (o.jaEnviei) await encerrar();
  else await abrirWhatsAposAcao(encerrar);
  if (resultado === "ok") {
    toast.success(
      o.jaEnviei ? "Lead encerrado." : "Lead encerrado. É só enviar a despedida no WhatsApp.",
    );
  }
  return resultado;
}

/** Já saiu pelo celular ou pelo computador: só registra. */
export async function registrarJaEnviada(leadId: string, pedido: PedidoDeEnvio): Promise<boolean> {
  const { ok, json } = await postar(`/api/leads/${leadId}/mensagens`, { ...pedido, jaEnviei: true });
  if (!ok) {
    avisarFalha("Não foi possível registrar.", json);
    return false;
  }
  toast.success(json.jaRegistrada ? "Este envio já estava registrado." : "Contato registrado.");
  return true;
}

/** O texto com os links feitos para este cliente. */
export async function prepararTexto(leadId: string, templateId: string): Promise<string | null> {
  const { ok, json } = await postar(`/api/leads/${leadId}/mensagens/preparar`, { templateId });
  const texto = (json.data as { texto?: unknown } | undefined)?.texto;
  if (ok && typeof texto === "string") return texto;
  avisarFalha("Não foi possível montar a mensagem.", json);
  return null;
}

/**
 * Copia para a área de transferência. O link por cliente é feito na hora, e o
 * Safari só aceita a cópia se ela começar no próprio toque: por isso a promessa
 * vai dentro do `ClipboardItem`.
 */
export async function copiar(fonte: string | (() => Promise<string | null>)): Promise<boolean> {
  let semTexto = false;
  try {
    if (typeof fonte === "string") {
      await navigator.clipboard.writeText(fonte);
      return true;
    }
    const texto = fonte().then((t) => {
      semTexto = t == null;
      if (t == null) throw new Error("sem texto");
      return t;
    });
    if (typeof ClipboardItem !== "undefined" && typeof navigator.clipboard.write === "function") {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": texto.then((t) => new Blob([t], { type: "text/plain" })),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(await texto);
    }
    return true;
  } catch {
    // Sem texto, o aviso já saiu.
    if (!semTexto) {
      toast.error("Não foi possível copiar.", {
        description: "Toque em “Ajustar antes”, selecione o texto e copie.",
      });
    }
    return false;
  }
}
