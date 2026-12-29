import { sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";

import { leads, users } from "../../db/schema";
import { db } from "@/lib/db";

// O mundo de fora, de mentira: WhatsApp, e-mail e arquivos. Só o modelo da
// conversa é de verdade.

export type Envio = { para: string; tipo: string; texto: string };
export const envios: Envio[] = [];
export const emails: { para: string; assunto: string }[] = [];
export const estranhos: string[] = [];
/** O que cada arquivo mandado pelo cliente é, por id: a leitura não vai ao modelo. */
export const gasto = { chamadas: 0, dolares: 0 };

// US$ por milhão: entrada, saída, gravar no cache, ler do cache.
const PRECO: Record<string, [number, number, number, number]> = {
  "claude-opus-5-6": [4, 20, 5, 0.2],
  "claude-sonnet-5-6": [2, 10, 2.5, 0.1],
  "claude-haiku-5-5": [0.1, 0.5, 0.125, 0.01],
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

async function pdf(linhas: string[]): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  const pagina = d.addPage([595, 842]);
  linhas.forEach((l, i) => pagina.drawText(l, { x: 50, y: 780 - i * 22, size: 12 }));
  return d.save();
}
/** O que está escrito em cada arquivo que o cliente mandou, por id de mídia. */
export const papeis = new Map<string, string[]>();
const guardados = new Map<string, Uint8Array>();
const caminhoDe = (url: string) => new URL(url).pathname.split("/").slice(-2).join("/");

async function bytesDoCorpo(corpo: unknown): Promise<Uint8Array | null> {
  try {
    if (corpo instanceof FormData) {
      for (const v of corpo.values()) if (typeof v !== "string") return new Uint8Array(await v.arrayBuffer());
      return null;
    }
    return new Uint8Array(await new Response(corpo as BodyInit).arrayBuffer());
  } catch {
    return null;
  }
}

export const leitura = (tipo: string, p: Record<string, unknown> = {}) => ({
  tipo,
  pessoa: "titular",
  legivel: true,
  data_emissao: null,
  nome_no_documento: "",
  resumo: tipo,
  paginas_neste_arquivo: 0,
  pagina_total: 0,
  continua: false,
  conjuge_citado: "",
  ...p,
});
/** Documentos na fila de leitura, por lead (o nome do cliente aparece no pedido). */
export const filaDeLeitura: { nome: string; leitura: Record<string, unknown> }[] = [];

const deVerdade = globalThis.fetch;
let enviados = 0;

globalThis.fetch = (async (alvo: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof alvo === "string" ? alvo : alvo instanceof URL ? alvo.href : alvo.url;
  const corpo =
    typeof init?.body === "string" ? init.body : alvo instanceof Request ? await alvo.clone().text().catch(() => "") : "";

  if (url.includes("api.anthropic.com") || url.includes("platform.claude.com")) {
    const pedido = corpo ? (JSON.parse(corpo) as { model?: string; system?: unknown }) : {};
    const sistema = Array.isArray(pedido.system)
      ? (pedido.system as { text: string }[]).map((s) => s.text).join("\n")
      : String(pedido.system ?? "");
    if (sistema.startsWith("Você organiza documentos")) {
      const i = filaDeLeitura.findIndex((f) => corpo.includes(f.nome.split(" ")[0]!));
      const [f] = i >= 0 ? filaDeLeitura.splice(i, 1) : [];
      return json({
        id: "msg",
        type: "message",
        role: "assistant",
        model: pedido.model,
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: "text", text: JSON.stringify(f?.leitura ?? leitura("outro")) }],
      });
    }
    const r = await deVerdade(alvo, init);
    if (r.ok && pedido.model) {
      const u = ((await r.clone().json().catch(() => null)) as { usage?: Record<string, number> } | null)?.usage;
      const p = PRECO[pedido.model];
      if (u && p) {
        gasto.chamadas++;
        gasto.dolares +=
          ((u.input_tokens ?? 0) * p[0] +
            (u.output_tokens ?? 0) * p[1] +
            (u.cache_creation_input_tokens ?? 0) * p[2] +
            (u.cache_read_input_tokens ?? 0) * p[3]) /
          1e6;
      }
    }
    return r;
  }

  if (url.includes("graph.facebook.com")) {
    if (url.endsWith("/media")) return json({ id: `media${++enviados}` });
    const midia = /\/(arquivo\d+)/.exec(url)?.[1];
    if (midia) return json({ url: `http://storage.teste/recebido/${midia}`, mime_type: "application/pdf" });
    const b = JSON.parse(corpo || "{}") as Record<string, never> & {
      to: string;
      type: string;
      status?: string;
      text?: { body: string };
      document?: { caption?: string };
      template?: { name: string };
    };
    if (b.status === "read") return json({ success: true });
    envios.push({ para: b.to, tipo: b.type, texto: b.text?.body ?? b.document?.caption ?? b.template?.name ?? "" });
    return json({ messages: [{ id: `wamid.saida.${++enviados}` }] });
  }
  if (url.includes("resend.com")) {
    const b = JSON.parse(corpo) as { to: string; subject: string };
    emails.push({ para: String(b.to), assunto: b.subject });
    return json({ id: "e" });
  }
  if (url.includes("storage.teste")) {
    if (url.includes("/storage") && init?.method === "POST" && !url.includes("/sign")) {
      const bytes = await bytesDoCorpo(init.body);
      if (bytes?.length) guardados.set(caminhoDe(url), bytes);
      return json({ Key: "x", path: "x", Id: "1", id: "1", fullPath: "x" });
    }
    const id = /recebido\/(arquivo\d+)/.exec(url)?.[1];
    const bytes = (id ? null : guardados.get(caminhoDe(url))) ?? (await pdf(papeis.get(id ?? "") ?? ["Documento digitalizado"]));
    return new Response(bytes as unknown as BodyInit, { status: 200, headers: { "content-type": "application/pdf" } });
  }
  // Nada mais sai: nem por engano.
  estranhos.push(url);
  return json({ error: "bloqueado no simulador" }, 503);
}) as typeof fetch;

export async function esperarPendentes(): Promise<void> {
  const p = (globalThis as Record<string, unknown>).__pendentes as Promise<unknown>[];
  while (p.length) await Promise.all(p.splice(0));
}

export const CONSULTOR = "00000000-0000-4000-8000-000000000001";
const OUTRO = "00000000-0000-4000-8000-000000000002";

export async function equipe(): Promise<void> {
  await db.execute(sql`insert into auth.users (id) values (${CONSULTOR}::uuid), (${OUTRO}::uuid)`);
  await db.insert(users).values([
    { id: CONSULTOR, nome: "Gabriel Meirelles", email: "gabriel@teste.local", perfil: "admin", whatsapp: "+5547900000001" },
    { id: OUTRO, nome: "Rodrigo Teste", email: "rodrigo@teste.local", perfil: "consultor", whatsapp: "+5547900000002" },
  ]);
}

export async function novoLead(p: Partial<typeof leads.$inferInsert>): Promise<typeof leads.$inferSelect> {
  const [l] = await db
    .insert(leads)
    .values({
      nome: "Cliente Teste",
      cidade: "Blumenau",
      estado: "SC",
      estadoCivil: "Solteiro(a)",
      ocupacao: "CLT",
      rendaMensalCentavos: 2_000_000,
      tipoImovel: "Casa de rua",
      situacaoImovel: "Quitado",
      tipoPessoa: "Pessoa Física",
      objetivoCredito: "Quitar Dívidas",
      valorImovelCentavos: 90_000_000,
      valorCreditoCentavos: 20_000_000,
      status: "novo",
      consultorId: CONSULTOR,
      atribuidoEm: new Date(),
      agendaOferecidaEm: new Date(),
      rawPayload: { completo: { variante: "B" } },
      ...p,
    })
    .returning();
  return l!;
}
