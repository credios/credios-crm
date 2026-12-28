import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Foto e PDF pela caixa de entrada, com o Meta, o banco e o armazenamento
// simulados: nada sai de verdade.

const t = vi.hoisted(() => ({
  /** O que aconteceu, em ordem. */
  passos: [] as string[],
  /** Última mensagem do cliente, por tabela. */
  entradaEm: null as Date | null,
  pedido: null as { entrega: string | null } | null,
  leads: [] as { id: string; whatsapp: string }[],
  gravadas: [] as Record<string, unknown>[],
  apagadas: 0,
  arquivos: new Map<string, Uint8Array>(),
  meta: [] as { url: string; corpo: unknown }[],
  metaRecusa: null as null | "media" | "messages",
  naFicha: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => {} }));
vi.mock("@/lib/db", () => {
  const consulta = (linhas: () => unknown[]) => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(linhas()).then(ok) };
    for (const m of ["from", "where", "orderBy", "limit", "returning", "set", "onConflictDoUpdate"]) q[m] = () => q;
    return q;
  };
  return {
    db: {
      select: (campos: Record<string, unknown>) =>
        consulta(() => {
          if ("waId" in campos) return t.entradaEm ? [{ em: t.entradaEm, waId: "5547999998888" }] : [];
          if ("entrega" in campos) return t.pedido ? [t.pedido] : [];
          return [];
        }),
      insert: () => ({
        values: (v: Record<string, unknown>) => {
          const q = consulta(() => [{ id: "00000000-0000-4000-8000-000000000001" }]);
          q.onConflictDoNothing = () => {
            t.gravadas.push(v);
            t.passos.push("gravou");
            return q;
          };
          return q;
        },
      }),
      update: () => consulta(() => [{ id: "l1", produto: "CGI" }]),
      delete: () => {
        t.apagadas++;
        return consulta(() => []);
      },
    },
  };
});
vi.mock("@/lib/supabase/admin", () => ({
  DOCUMENTOS_BUCKET: "documentos-leads",
  createAdminClient: () => ({
    storage: {
      from: () => ({
        download: async (c: string) =>
          t.arquivos.has(c)
            ? { data: new Blob([new Uint8Array(t.arquivos.get(c)!)]), error: null }
            : { data: null, error: "não existe" },
        upload: async (c: string, b: Uint8Array) => {
          t.arquivos.set(c, b);
          return { error: null };
        },
        remove: async (cs: string[]) => {
          cs.forEach((c) => t.arquivos.delete(c));
          return { error: null };
        },
        createSignedUploadUrl: async (c: string) => ({ data: { signedUrl: `https://armazenamento/${c}` }, error: null }),
      }),
    },
  }),
}));
vi.mock("@/lib/whatsapp/inbox/consultas", () => ({
  leadsDaChave: async () => t.leads,
  listarMensagens: async () => ({ mensagens: [], anteriores: null }),
}));
vi.mock("@/lib/whatsapp/inbox/ficha", () => ({
  registrarEnvioNaFicha: async (...a: unknown[]) => void t.naFicha.push(a),
}));
vi.mock("@/lib/whatsapp/inbox/acesso", () => ({
  SEM_CACHE: {},
  adminDaCaixa: async () => ({ user: { id: "u1", nome: "Admin", email: "admin@exemplo.com" } }),
}));
vi.mock("@/lib/audit", () => ({ logAction: async () => {}, extractRequestMeta: () => ({}) }));
vi.mock("@/lib/cadencia/engine", () => ({ avancarPasso: async () => false, reagendarPorInteracao: async () => {} }));
vi.mock("@/lib/mensagens/envio", () => ({
  envioRecente: async () => null,
  mensagemReconhecida: async () => null,
  tarefaDaMensagem: async () => null,
}));
vi.mock("@/lib/sla/check", () => ({ resolveSlaAlertsForLead: async () => {} }));
vi.mock("@/lib/parceiros/cadastro", () => ({ erroSemDados: () => "" }));
vi.mock("@/lib/whatsapp/parceiros", () => ({ assumirConversaParceiro: async () => {} }));
vi.mock("@/lib/whatsapp/assistente/estado", () => ({
  pausarAssistente: async () => void t.passos.push("assistente saiu"),
}));
vi.mock("@/lib/whatsapp/handoff", () => ({ cederVezAoHumano: async () => void t.passos.push("heloísa saiu") }));

import { POST as iniciarAnexo } from "@/app/api/admin/whatsapp/conversas/[chave]/anexo/route";
import { POST as enviarMensagem } from "@/app/api/admin/whatsapp/conversas/[chave]/mensagens/route";
import {
  caminhoDoAnexo,
  conferirAnexo,
  ehAnexoDaConversa,
  FOTO_MAXIMA_META,
  nomeDoAnexo,
  tamanhoLegivel,
  tipoPelosBytes,
} from "@/lib/whatsapp/inbox/anexos";
import { legendaSemMarcador, marcadorDeAnexo, previaMensagem } from "@/lib/whatsapp/inbox/regras";

const CHAVE = "99998888";
const MEU = "1080000000000001";
const DE_OUTRO = "1010000000000002";
const ID = "11111111-1111-4111-8111-111111111111";
const PDF = new TextEncoder().encode("%PDF-1.7\nconteúdo");

const pedir = (rota: typeof enviarMensagem, corpo: unknown) =>
  rota(
    new Request("http://local", { method: "POST", body: JSON.stringify(corpo) }) as never,
    { params: Promise.resolve({ chave: CHAVE }) },
  );

/** O arquivo já no armazenamento, como a tela deixa, e o pedido de envio. */
function comArquivo(numero: string, bytes: Uint8Array, nome: string, mime: string, texto = "") {
  const caminho = caminhoDoAnexo(numero, CHAVE, ID, mime);
  t.arquivos.set(caminho, bytes);
  return { caminho, corpo: { texto, clientId: ID, numero, anexo: { caminho, nome } } };
}

const mensagemAoMeta = () => t.meta.find((m) => m.url.endsWith("/messages"));

beforeEach(() => {
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "teste");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "2017000000000000");
  vi.stubEnv("WHATSAPP_NUMEROS_MONITORADOS", `${MEU}:Admin:admin@exemplo.com,${DE_OUTRO}:Outro:outro@exemplo.com`);
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(t, {
    passos: [],
    entradaEm: new Date(Date.now() - 60 * 60 * 1000),
    pedido: null,
    leads: [],
    gravadas: [],
    apagadas: 0,
    arquivos: new Map(),
    meta: [],
    metaRecusa: null,
    naFicha: [],
  });
  vi.stubGlobal("fetch", async (url: string, init: { body: unknown }) => {
    const etapa = url.endsWith("/media") ? "media" : "messages";
    t.meta.push({ url, corpo: typeof init.body === "string" ? JSON.parse(init.body) : init.body });
    t.passos.push(etapa === "media" ? "subiu ao Meta" : "Meta mandou");
    if (t.metaRecusa === etapa) return new Response('{"error":{"code":131053}}', { status: 400 });
    return Response.json(etapa === "media" ? { id: "midia1" } : { messages: [{ id: "wamid1" }] });
  });
});

describe("pelo próprio número", () => {
  it("manda o PDF como documento, com legenda, e grava na conversa", async () => {
    const { caminho, corpo } = comArquivo(MEU, PDF, "Autorização.pdf", "application/pdf", "Assine pelo gov.br");
    const r = await pedir(enviarMensagem, corpo);
    expect(r.status).toBe(201);
    expect(t.meta.map((m) => m.url.split("/v21.0/")[1])).toEqual([`${MEU}/media`, `${MEU}/messages`]);
    expect(mensagemAoMeta()!.corpo).toMatchObject({
      to: "5547999998888",
      type: "document",
      document: { id: "midia1", filename: "Autorização.pdf", caption: "Assine pelo gov.br" },
    });
    expect(t.gravadas[0]).toMatchObject({
      numero: MEU,
      conteudo: "Assine pelo gov.br",
      entrega: "enviando",
      clientId: ID,
      midia: { storagePath: caminho, mime: "application/pdf", nome: "Autorização.pdf" },
    });
    // O assistente sai e o registro existe antes de o arquivo sair.
    expect(t.passos).toEqual(["assistente saiu", "gravou", "subiu ao Meta", "Meta mandou"]);
    // Conta na ficha, sem a legenda passar por mensagem pronta.
    expect(t.naFicha).toEqual([[MEU, CHAVE, null]]);
  });

  it("manda a foto como imagem, sem legenda quando não há texto", async () => {
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).png().toBuffer();
    const { corpo } = comArquivo(MEU, png, "print.png", "image/png");
    expect((await pedir(enviarMensagem, corpo)).status).toBe(201);
    expect(mensagemAoMeta()!.corpo).toMatchObject({ type: "image", image: { id: "midia1" } });
    expect(mensagemAoMeta()!.corpo).not.toHaveProperty("image.caption");
    expect(t.gravadas[0]).toMatchObject({ conteudo: null, midia: { mime: "image/png", nome: "print.png" } });
  });

  it("texto sozinho continua saindo como antes", async () => {
    expect((await pedir(enviarMensagem, { texto: "Oi", clientId: ID, numero: MEU })).status).toBe(201);
    expect(t.meta).toHaveLength(1);
    expect(mensagemAoMeta()!.corpo).toMatchObject({ type: "text", text: { body: "Oi" } });
    expect(t.naFicha).toEqual([[MEU, CHAVE, "Oi"]]);
  });
});

describe("pelo número da Heloísa", () => {
  it("em conversa de lead, a Heloísa sai antes e a ficha diz qual arquivo foi", async () => {
    t.leads = [{ id: "l1", whatsapp: "+5547999998888" }];
    const { caminho, corpo } = comArquivo("principal", PDF, "Lista.pdf", "application/pdf", "Segue a lista");
    expect((await pedir(enviarMensagem, corpo)).status).toBe(201);
    expect(t.meta[0]!.url).toContain("/2017000000000000/media");
    expect(t.passos).toEqual(["heloísa saiu", "gravou", "subiu ao Meta", "Meta mandou"]);
    expect(t.gravadas[0]).toMatchObject({
      conteudo: "📎 [arquivo enviado: Lista.pdf]: Segue a lista",
      metadata: { canal: "whatsapp_ia", client_id: ID, midia: { storagePath: caminho, nome: "Lista.pdf" } },
    });
  });

  it("para número sem cadastro também", async () => {
    const { corpo } = comArquivo("principal", PDF, "Lista.pdf", "application/pdf");
    expect((await pedir(enviarMensagem, corpo)).status).toBe(201);
    expect(t.gravadas[0]).toMatchObject({ numero: "principal", midia: { nome: "Lista.pdf" } });
  });
});

describe("quando não pode sair", () => {
  it.each([MEU, "principal"])("janela de 24h fechada (%s): nada sai e o arquivo é apagado", async (numero) => {
    t.entradaEm = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const { corpo } = comArquivo(numero, PDF, "a.pdf", "application/pdf");
    expect((await pedir(enviarMensagem, corpo)).status).toBe(409);
    expect(t.passos).toEqual([]);
    expect(t.arquivos.size).toBe(0);
  });

  it.each(["media", "messages"] as const)("o Meta recusou (%s): o registro e o arquivo somem", async (etapa) => {
    t.metaRecusa = etapa;
    const { corpo } = comArquivo(MEU, PDF, "a.pdf", "application/pdf");
    const r = await pedir(enviarMensagem, corpo);
    expect(r.status).toBe(502);
    expect((await r.json()).error).toContain("não conseguiu ler esse arquivo");
    expect(t.apagadas).toBe(1);
    expect(t.arquivos.size).toBe(0);
    expect(t.naFicha).toEqual([]);
  });

  it("pedido repetido não manda de novo, nem apaga o arquivo da que já saiu", async () => {
    const { caminho, corpo } = comArquivo(MEU, PDF, "a.pdf", "application/pdf");
    t.pedido = { entrega: "delivered" };
    expect((await pedir(enviarMensagem, corpo)).status).toBe(201);
    t.pedido = { entrega: "enviando" };
    expect((await pedir(enviarMensagem, corpo)).status).toBe(409);
    expect(t.meta).toEqual([]);
    expect(t.arquivos.has(caminho)).toBe(true);
  });

  it("número de outra pessoa é só leitura, para subir e para enviar", async () => {
    const { corpo } = comArquivo(DE_OUTRO, PDF, "a.pdf", "application/pdf");
    expect((await pedir(enviarMensagem, corpo)).status).toBe(403);
    const inicio = { nome: "a.pdf", mime: "application/pdf", tamanho: 10, numero: DE_OUTRO };
    expect((await pedir(iniciarAnexo, inicio)).status).toBe(403);
    expect(t.meta).toEqual([]);
  });

  it("arquivo de outra conversa ou de outro número não vai", async () => {
    for (const caminho of [
      caminhoDoAnexo(MEU, "11112222", ID, "application/pdf"),
      caminhoDoAnexo("principal", CHAVE, ID, "application/pdf"),
      `${ID}/cnh/${ID}.pdf`,
    ]) {
      const corpo = { texto: "", clientId: ID, numero: MEU, anexo: { caminho, nome: "a.pdf" } };
      expect((await pedir(enviarMensagem, corpo)).status).toBe(400);
    }
    expect(t.meta).toEqual([]);
  });

  it("o conteúdo é que manda: um .pdf que não é PDF é recusado sem mexer na conversa", async () => {
    const { corpo } = comArquivo(MEU, new TextEncoder().encode("<html>"), "a.pdf", "application/pdf");
    expect((await pedir(enviarMensagem, corpo)).status).toBe(415);
    expect(t.passos).toEqual([]);
    expect(t.arquivos.size).toBe(0);
  });

  it("legenda longa demais e mensagem vazia sem arquivo", async () => {
    const { corpo } = comArquivo(MEU, PDF, "a.pdf", "application/pdf", "x".repeat(1025));
    expect((await pedir(enviarMensagem, corpo)).status).toBe(400);
    expect((await pedir(enviarMensagem, { texto: "  ", clientId: ID, numero: MEU })).status).toBe(400);
  });
});

describe("foto que o Meta não aceita como está", () => {
  it("WebP vira JPG, e na conversa fica a mesma foto", async () => {
    const webp = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).webp().toBuffer();
    const { caminho, corpo } = comArquivo(MEU, webp, "foto.webp", "image/webp");
    expect((await pedir(enviarMensagem, corpo)).status).toBe(201);
    const { midia } = t.gravadas[0] as { midia: { storagePath: string; mime: string; nome: string } };
    expect(midia).toMatchObject({ mime: "image/jpeg", nome: "foto.jpg" });
    expect(tipoPelosBytes(t.arquivos.get(midia.storagePath)!)).toBe("image/jpeg");
    expect(t.arquivos.has(caminho)).toBe(false);
    expect(ehAnexoDaConversa(midia.storagePath, MEU, CHAVE)).toBe(true);
  });

  it("foto acima de 5 MB é reduzida", async () => {
    const lado = 1600;
    const ruido = Buffer.from(Array.from({ length: lado * lado * 3 }, (_, i) => (i * 7919 + (i >> 3) * 104729) & 255));
    const png = await sharp(ruido, { raw: { width: lado, height: lado, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer();
    expect(png.byteLength).toBeGreaterThan(FOTO_MAXIMA_META);
    const { corpo } = comArquivo(MEU, png, "grande.png", "image/png");
    expect((await pedir(enviarMensagem, corpo)).status).toBe(201);
    const [salvo] = [...t.arquivos.values()];
    expect(salvo!.byteLength).toBeLessThanOrEqual(FOTO_MAXIMA_META);
  });
});

describe("subir o arquivo", () => {
  it("devolve um endereço só desta conversa", async () => {
    const r = await pedir(iniciarAnexo, { nome: "a.pdf", mime: "", tamanho: 10, numero: MEU });
    const { caminho, mime } = await r.json();
    expect(mime).toBe("application/pdf");
    expect(ehAnexoDaConversa(caminho, MEU, CHAVE)).toBe(true);
  });

  it("recusa outros formatos, HEIC, vazio e acima de 25 MB", () => {
    const erro = (nome: string, mime: string, tamanho = 10) => {
      const r = conferirAnexo({ nome, mime, tamanho });
      return "erro" in r ? r.erro : null;
    };
    expect(erro("a.docx", "application/msword")).toContain("foto (JPG ou PNG) ou PDF");
    expect(erro("IMG.HEIC", "image/heic")).toContain("HEIC");
    expect(erro("a.pdf", "application/pdf", 0)).toContain("vazio");
    expect(erro("a.pdf", "application/pdf", 26 * 1024 * 1024)).toContain("25 MB");
    expect(erro("a.pdf", "application/pdf")).toBeNull();
  });
});

describe("nome e texto do arquivo", () => {
  it("o cliente vê um nome limpo, com a extensão certa", () => {
    expect(nomeDoAnexo("Modelo SCR 2026 (1).pdf", "application/pdf")).toBe("Modelo SCR 2026 (1).pdf");
    expect(nomeDoAnexo("../../x\u0000y.png", "image/jpeg")).toBe("xy.jpg");
    expect(nomeDoAnexo(".pdf", "application/pdf")).toBe("Documento.pdf");
  });
  it("na caixa o marcador da ficha some; na lista fica o tipo", () => {
    expect(legendaSemMarcador(marcadorDeAnexo("a [1].pdf", "Segue"))).toBe("Segue");
    expect(legendaSemMarcador(marcadorDeAnexo("a.pdf", ""))).toBeNull();
    expect(previaMensagem(marcadorDeAnexo("a.pdf", "Segue"), "application/pdf")).toBe("📄 PDF · Segue");
  });
  it("tamanho legível", () => {
    expect(tamanhoLegivel(300)).toBe("1 KB");
    expect(tamanhoLegivel(2.4 * 1024 * 1024)).toBe("2,4 MB");
  });
});
