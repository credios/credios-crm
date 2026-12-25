import { and, eq } from "drizzle-orm";

import { leads, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { variavelLimpa } from "@/lib/notifications/aviso-lead-texto";
import { sendAlertaHeloisaEmail } from "@/lib/notifications/email";
import { rotuloPromessa } from "@/lib/promessas/hora";
import { rotuloMotivo } from "@/lib/promessas/regras";
import type { Promessa } from "@/lib/promessas/registrar";
import { enviarTemplateWhatsApp } from "@/lib/whatsapp/meta";

// Avisos da promessa para a equipe: WhatsApp pelo modelo `aviso_cliente_esperando`
// (enquanto a Meta não aprovar, o envio falha e sai só o e-mail) + e-mail.
//   "Olá, {{1}}! O cliente {{2}} está esperando o seu contato até {{3}}.
//    Assunto: {{4}}. Abra o lead para ver a conversa." + botão "Abrir no CRM".

const MODELO = "aviso_cliente_esperando";
export const EMAIL_GABRIEL = "gabriel.meirelles@credios.com.br";
export const EMAIL_RODRIGO = "rodrigo@credios.com.br";

type Pessoa = { id: string; nome: string; email: string; whatsapp: string | null };

async function pessoa(cond: { id: string } | { email: string }): Promise<Pessoa | null> {
  const [u] = await db
    .select({ id: users.id, nome: users.nome, email: users.email, whatsapp: users.whatsapp })
    .from(users)
    .where(and("id" in cond ? eq(users.id, cond.id) : eq(users.email, cond.email), eq(users.ativo, true)))
    .limit(1);
  return u ?? null;
}

const primeiro = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;

/** O dono da promessa é quem receberia a cobrança geral? */
export async function donoEhGabriel(p: Pick<Promessa, "consultorId">): Promise<boolean> {
  const dono = p.consultorId ? await pessoa({ id: p.consultorId }) : null;
  return !dono || dono.email.toLowerCase() === EMAIL_GABRIEL;
}

/** `na_sala`: só WhatsApp — o e-mail urgente já sai pelo alerta da Heloísa. */
export type TipoAviso = "lembrete" | "vencida" | "escalada" | "na_sala";

/** O modelo diz "até {{3}}": "hoje até as 15h" → "hoje, 15h". */
export function horaNoModelo(rotulo: string, passou: boolean): string {
  return `${rotulo.replace(/,? (até as|às) /, ", ")}${passou ? " (já passou da hora)" : ""}`;
}

/** Avisa quem precisa saber. Devolve true se pelo menos um aviso saiu. */
export async function avisarPromessa(
  p: Promessa,
  tipo: TipoAviso,
  agora: Date = new Date(),
): Promise<boolean> {
  const [lead] = await db.select().from(leads).where(eq(leads.id, p.leadId)).limit(1);
  if (!lead) return false;

  const dono = p.consultorId ? await pessoa({ id: p.consultorId }) : null;
  const destinos: Pessoa[] = [];
  const incluir = (x: Pessoa | null) => {
    if (x && !destinos.some((d) => d.id === x.id)) destinos.push(x);
  };
  if (tipo === "escalada") {
    incluir(await pessoa({ email: EMAIL_RODRIGO }));
  } else {
    incluir(dono);
    if (tipo === "vencida" || !dono) incluir(await pessoa({ email: EMAIL_GABRIEL }));
  }
  if (!destinos.length) return false;

  const quando = rotuloPromessa(p.prometidaPara, agora, p.horaPedida);
  const assunto = p.assunto || rotuloMotivo(p.motivo);
  const nomeDono = dono ? primeiro(dono.nome) : "a equipe";
  const dita = p.ditaAoCliente;
  const texto = {
    lembrete: {
      assunto: `⏰ ${lead.nome} espera o seu contato ${quando}`,
      titulo: dita ? "Contato combinado" : "Cliente esperando retorno",
      intro: dita
        ? `A Heloísa disse ao cliente que ${nomeDono} fala com ele ${quando}. ${assunto}.`
        : `Fale com o cliente ${quando}. ${assunto}.`,
    },
    vencida: {
      assunto: `🔴 Passou da hora: ${lead.nome} ainda espera contato`,
      titulo: "Contato atrasado",
      intro: `${
        dita
          ? `O cliente ouviu que ${nomeDono} falaria com ele ${quando}`
          : `O retorno de ${nomeDono} estava previsto para ${quando}`
      }, e não há contato registrado desde então. ${assunto}. Se já falou, marque "Já falei" na ficha.`,
    },
    escalada: {
      assunto: `🔴 ${lead.nome} espera contato de ${nomeDono} há mais de 1 hora`,
      titulo: "Contato atrasado há mais de 1 hora",
      intro: `O contato estava combinado para ${quando}, com ${nomeDono}, e não há registro. ${assunto}. Veja se consegue ajudar.`,
    },
    na_sala: {
      assunto: `⚠️ ${lead.nome} está sozinho na videochamada`,
      titulo: "Cliente esperando na chamada",
      intro: `${lead.nome} está na videochamada e ninguém entrou. A Heloísa disse que você retorna em até 10 minutos.`,
    },
  }[tipo];

  let saiu = false;
  for (const d of destinos) {
    const fone = d.whatsapp?.replace(/\D/g, "");
    let porWhatsApp = false;
    if (fone) {
      const env = await enviarTemplateWhatsApp(
        fone,
        MODELO,
        "pt_BR",
        [
          variavelLimpa(primeiro(d.nome)),
          variavelLimpa(lead.nome),
          variavelLimpa(tipo === "na_sala" ? "agora" : horaNoModelo(quando, tipo !== "lembrete"), 70),
          variavelLimpa(assunto.replace(/\.+$/, ""), 120),
        ],
        { botaoUrlSufixo: lead.id },
      ).catch(() => ({ ok: false as const }));
      porWhatsApp = env.ok;
    }
    // Lembrete é leve: se foi pelo WhatsApp, não manda e-mail junto.
    if (tipo === "na_sala" || (tipo === "lembrete" && porWhatsApp)) {
      saiu = saiu || porWhatsApp;
      continue;
    }
    const env = await sendAlertaHeloisaEmail({
      to: d.email,
      lead,
      assunto: texto.assunto,
      titulo: texto.titulo,
      intro: texto.intro,
      mensagemCliente: "",
      urgente: tipo !== "lembrete",
    }).catch(() => ({ ok: false }));
    saiu = saiu || porWhatsApp || env.ok;
  }
  return saiu;
}
