import fs from "node:fs";
import path from "node:path";

import { and, asc, eq } from "drizzle-orm";
import { it } from "vitest";

import { interacoes, leadDocumentos, users, whatsappAvulsas } from "../../db/schema";
import { db } from "@/lib/db";
import { estadoDaConversa, ligarAssistente } from "@/lib/whatsapp/assistente/estado";
import { responderComoConsultor } from "@/lib/whatsapp/assistente/responder";
import { FATOS_DO_CREDITO, FATOS_DO_PROCESSO, DUVIDAS_DELICADAS, POR_QUE_A_CREDIOS, QUEM_E_A_CREDIOS } from "@/lib/whatsapp/base-credios";
import { registrarAcompanhada } from "@/lib/whatsapp/inbox/avulsas";
import { processarConversa, registrarEntrada } from "@/lib/whatsapp/responder";

import { revisar, vezDoCliente, type ARQUIVOS, type Fala, type Revisao } from "./ia";
import * as M from "./mundo";
import { PERSONAS, type Persona } from "./personas";

const PASTA = process.env.PASTA_DA_RODADA!;
const NUMERO = "222222222222222";
const MAX_VEZES = 14;

const LEITURA: Record<(typeof ARQUIVOS)[number], Record<string, unknown>> = {
  rg_ou_cnh: { tipo: "identidade", resumo: "CNH" },
  iptu: { tipo: "iptu", resumo: "capa do IPTU" },
  matricula: { tipo: "matricula", data_emissao: "2021-03-02", resumo: "matrícula do imóvel, de 2021" },
  imposto_de_renda: { tipo: "irpf_completo", resumo: "declaração e recibo do Imposto de Renda" },
  extratos: { tipo: "extrato_bancario", resumo: "extratos dos últimos 3 meses" },
  holerites: { tipo: "comprovante_renda", resumo: "holerites" },
  rg_do_conjuge: { tipo: "identidade", pessoa: "conjuge", resumo: "RG do cônjuge" },
  outro: { tipo: "outro", resumo: "documento que não é da lista" },
};

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** O lado da Credios: recebe o que o cliente mandou e devolve o que saiu para ele. */
type Atendimento = { mandar: (textos: string[], arquivos: (typeof ARQUIVOS)[number][]) => Promise<string[]>; parou: () => Promise<string | null> };

/** O que está escrito no papel: a conversa também lê o arquivo. */
const PAPEL: Record<(typeof ARQUIVOS)[number], (nome: string, cidade: string) => string[]> = {
  rg_ou_cnh: (n) => ["REPÚBLICA FEDERATIVA DO BRASIL", "CARTEIRA NACIONAL DE HABILITAÇÃO", `Nome: ${n.toUpperCase()}`, "Categoria: AB", "Validade: 14/08/2031"],
  iptu: (n, c) => [`PREFEITURA MUNICIPAL DE ${c.toUpperCase()}`, "IMPOSTO PREDIAL E TERRITORIAL URBANO 2026", `Contribuinte: ${n}`, "Inscrição imobiliária: 01.02.003.0045", "Área construída: 142,00 m²"],
  matricula: (n, c) => [`REGISTRO DE IMÓVEIS DE ${c.toUpperCase()}`, "MATRÍCULA nº 48.217, FICHA 01", `R-3: proprietário ${n}`, "Certifico que a presente é cópia fiel da matrícula.", `${c}, 2 de março de 2021. O Oficial.`],
  imposto_de_renda: (n) => ["DECLARAÇÃO DE AJUSTE ANUAL, EXERCÍCIO 2026", `Nome: ${n}`, "Declaração completa", "RECIBO DE ENTREGA DA DECLARAÇÃO"],
  extratos: (n) => ["EXTRATO DE CONTA CORRENTE", `Titular: ${n}`, "Período: 01/09/2026 a 30/11/2026", "Lançamentos dos três meses"],
  holerites: (n) => ["RECIBO DE PAGAMENTO DE SALÁRIO", `Funcionário: ${n}`, "Meses: setembro, outubro e novembro de 2026"],
  rg_do_conjuge: () => ["REGISTRO GERAL", "Carteira de identidade", "Documento do cônjuge"],
  outro: (n) => ["CONTRATO SOCIAL", `Sócio administrador: ${n}`],
};

let arquivo = 0;
const daMidia = (p: Persona, tipo: (typeof ARQUIVOS)[number]) => {
  const id = `arquivo${++arquivo}`;
  M.papeis.set(id, PAPEL[tipo](p.lead.nome!, p.lead.cidade ?? "Blumenau"));
  return { tipo: "document", id, mime: "application/pdf", nomeArquivo: `${tipo}.pdf` };
};
const naFila = (p: Persona, a: (typeof ARQUIVOS)[number]) =>
  M.filaDeLeitura.push({ nome: p.lead.nome!, leitura: M.leitura("x", { nome_no_documento: p.lead.nome, ...LEITURA[a] }) });

async function comConsultor(p: Persona, telefone: string, leadId: string): Promise<Atendimento> {
  const chave = telefone.slice(-8);
  let n = 0;
  const poe = async (direcao: "recebida" | "enviada", texto: string, midia?: unknown) => {
    await pausa(4);
    return registrarAcompanhada({ numero: NUMERO, direcao, telefone, wamid: `w.${p.id}.${++n}`, text: "", texto, eraAudio: false, midia } as never);
  };
  for (const [quem, texto] of p.historico ?? []) await poe(quem === "c" ? "recebida" : "enviada", texto);
  await ligarAssistente({ numero: NUMERO, chave, leadId, orientacao: p.orientacao ?? "", usuario: { id: M.CONSULTOR, nome: "Gabriel" } });
  const saidas = () =>
    db
      .select({ conteudo: whatsappAvulsas.conteudo, midia: whatsappAvulsas.midia })
      .from(whatsappAvulsas)
      .where(and(eq(whatsappAvulsas.chave, chave), eq(whatsappAvulsas.direcao, "enviada")))
      .orderBy(asc(whatsappAvulsas.criadoEm));
  return {
    mandar: async (textos, arquivos) => {
      const antes = (await saidas()).length;
      let ultima: { id: string } | null = null;
      for (const a of arquivos) {
        naFila(p, a);
        ultima = (await poe("recebida", "", daMidia(p, a))) ?? ultima;
      }
      for (const t of textos) ultima = (await poe("recebida", t)) ?? ultima;
      if (ultima) await responderComoConsultor({ numero: NUMERO, chave, mensagemId: ultima.id });
      await M.esperarPendentes();
      return (await saidas()).slice(antes).map((m) => (m.midia?.audio ? `[ÁUDIO: ${m.conteudo?.replace(/^🎤\s*/u, "")}]` : (m.conteudo ?? "")));
    },
    parou: async () => {
      const e = await estadoDaConversa(NUMERO, chave);
      return e?.acao === "ligado" ? null : `${e && "motivo" in e ? e.motivo : "desligado"}${e && "nota" in e && e.nota ? `: ${e.nota}` : ""}`;
    },
  };
}

async function comHeloisa(p: Persona, telefone: string, leadId: string): Promise<Atendimento> {
  let n = 0;
  const saidas = () =>
    db
      .select({ conteudo: interacoes.conteudo, metadata: interacoes.metadata })
      .from(interacoes)
      .where(and(eq(interacoes.leadId, leadId), eq(interacoes.tipo, "whatsapp_enviado")))
      .orderBy(asc(interacoes.criadoEm));
  return {
    mandar: async (textos, arquivos) => {
      const antes = (await saidas()).length;
      let ultima: Awaited<ReturnType<typeof registrarEntrada>> | null = null;
      for (const a of arquivos) {
        naFila(p, a);
        const r = await registrarEntrada(telefone, { texto: "", wamid: `w.${p.id}.${++n}`, midia: daMidia(p, a) as never });
        if (r.tipo === "registrada") ultima = r;
      }
      for (const texto of textos) {
        const r = await registrarEntrada(telefone, { texto, wamid: `w.${p.id}.${++n}` });
        if (r.tipo === "registrada") ultima = r;
      }
      if (ultima?.tipo === "registrada") await processarConversa(telefone, ultima);
      await M.esperarPendentes();
      return (await saidas()).slice(antes).map((m) => {
        const audio = (m.metadata as { audio?: string } | null)?.audio;
        return audio ? `[ÁUDIO: ${m.conteudo?.replace(/^🎤\s*/u, "")}]` : (m.conteudo ?? "");
      });
    },
    parou: async () => null,
  };
}

type Resultado = { id: string; com: string; falas: Fala[]; fim: string; parou: string | null; revisao: Revisao | null };

async function conversar(p: Persona, i: number): Promise<Resultado> {
  const telefone = `5547999${String(100000 + i)}`;
  const lead = await M.novoLead({ ...p.lead, whatsapp: `+${telefone}`, email: `${p.id}@teste.local` });
  for (const tipo of p.docs ?? []) {
    await db.insert(leadDocumentos).values({ leadId: lead.id, tipo, categoria: "x", rotulo: tipo, storagePath: `${lead.id}/${tipo}.pdf`, filenameOriginal: "a.pdf", mime: "application/pdf", origem: "whatsapp" } as never);
  }
  const falas: Fala[] = (p.historico ?? []).map(([q, texto]) => ({ quem: q === "c" ? "cliente" : "nos", texto }));
  const a = await (p.com === "consultor" ? comConsultor : comHeloisa)(p, telefone, lead.id);
  let fim = "";
  let parou: string | null = null;
  const ouvir = (textos: string[]) => falas.push(...textos.filter(Boolean).map((texto) => ({ quem: "nos" as const, texto })));

  if (p.com === "heloisa") {
    const abertura = p.abertura ?? "Quero seguir com a Heloísa";
    falas.push({ quem: "cliente", texto: abertura });
    ouvir(await a.mandar([abertura], []));
  }
  let calados = 0;
  for (let vez = 1; vez <= MAX_VEZES && !fim; vez++) {
    const v = await vezDoCliente(p, falas, vez);
    falas.push(...v.arquivos.map((x) => ({ quem: "cliente" as const, texto: `[mandou o arquivo: ${x}]` })), ...v.textos.map((texto) => ({ quem: "cliente" as const, texto })));
    if (v.textos.length || v.arquivos.length) {
      const novas = await a.mandar(v.textos, v.arquivos);
      ouvir(novas);
      calados = novas.length ? 0 : calados + 1;
    }
    fim = v.fim;
    parou = await a.parou();
    if (parou || calados >= 2) break;
  }
  const fatos = [POR_QUE_A_CREDIOS, QUEM_E_A_CREDIOS, FATOS_DO_CREDITO, FATOS_DO_PROCESSO, DUVIDAS_DELICADAS].join("\n");
  const desfecho = [fim, parou ? `o agente parou e chamou o consultor (${parou})` : ""].filter(Boolean).join("; ");
  const revisao = process.env.SEM_REVISAO ? null : await revisar(falas, desfecho, fatos);
  return { id: p.id, com: p.com, falas, fim, parou, revisao };
}

it("conversas", async () => {
  await M.equipe();
  const [g] = await db.select().from(users).where(eq(users.id, M.CONSULTOR));
  process.env.WHATSAPP_NUMEROS_MONITORADOS = `111111111111111:Rodrigo:rodrigo@teste.local,${NUMERO}:Gabriel:${g!.email}`;
  const so = process.env.SO?.split(",");
  const quais = PERSONAS.filter((p) => !so || so.includes(p.id) || so.includes(p.com));
  fs.mkdirSync(PASTA, { recursive: true });
  await Promise.all(
    quais.map(async (p) => {
      try {
        const r = await conversar(p, PERSONAS.indexOf(p));
        fs.writeFileSync(path.join(PASTA, `${p.id}.json`), JSON.stringify(r, null, 1));
        console.log(`✓ ${p.id}: ${r.falas.length} mensagens, natural ${r.revisao?.natural ?? "-"}, útil ${r.revisao?.util ?? "-"}${r.parou ? `, parou (${r.parou})` : ""}`);
      } catch (e) {
        console.log(`✗ ${p.id}:`, e);
      }
    }),
  );
  console.log(`US$ ${M.gasto.dolares.toFixed(2)} em ${M.gasto.chamadas} chamadas; e-mails: ${M.emails.length}; endereços barrados: ${[...new Set(M.estranhos)].join(", ") || "nenhum"}`);
});
