import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// Telas internas de parceiros contra um Postgres descartável com as migrations.
// Só roda quando alguém aponta para um banco LOCAL (apaga os dados dele):
//   PARCEIROS_TESTE_DB=postgres://postgres@127.0.0.1:54336/postgres npx vitest run tests/parceiros-telas-banco.test.ts
const BANCO = vi.hoisted(() => {
  const url = process.env.PARCEIROS_TESTE_DB ?? "";
  const local = /^postgres(ql)?:\/\/[^@/]*@127\.0\.0\.1:\d+\//.test(url) ? url : null;
  if (local) {
    process.env.DATABASE_URL = local;
    delete process.env.DATABASE_POOLER_URL;
  }
  // Nenhum e-mail de verdade, em nenhuma hipótese.
  delete process.env.RESEND_API_KEY;
  return local;
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("@/lib/portal-parceiro/email", async (original) => ({
  ...(await original<typeof import("@/lib/portal-parceiro/email")>()),
  sendConviteParceiroEmail: vi.fn(async () => ({ ok: true })),
  sendNovoContratoParceiroEmail: vi.fn(async () => ({ ok: true })),
}));
const sessao = vi.hoisted(() => ({ getAppUser: vi.fn() }));
vi.mock("@/lib/auth/get-app-user", () => sessao);

import { NextRequest } from "next/server";

import {
  auditLog,
  interacoes,
  leads,
  parceiroComissoes,
  parceiroContratos,
  parceiroConversas,
  parceiroInteracoes,
  parceiros,
  parceirosConfig,
  users,
  whatsappAvulsas,
} from "../db/schema";
import { comissoesDaFicha, conversaComHeloisa } from "@/app/(app)/parceiros/[id]/dados";
import { GET as sugestaoGET } from "@/app/api/parceiros/[id]/comissoes/sugestao/route";
import { POST as contratoPOST } from "@/app/api/parceiros/[id]/contratos/route";
import { PATCH as parceiroPATCH } from "@/app/api/parceiros/[id]/route";
import { PATCH as configPATCH } from "@/app/api/parceiros/configuracoes/route";
import { db } from "@/lib/db";
import { alertasDeParceiros, escopoDoUsuario } from "@/lib/parceiros/alertas";
import { TABELA_VIGENTE } from "@/lib/parceiros/comissao-regras";

const U = {
  admin: { id: "00000000-0000-4000-8000-000000000001", perfil: "admin", moduloParceiros: true },
  gerente: { id: "00000000-0000-4000-8000-000000000002", perfil: "gerente", moduloParceiros: true },
  dono: { id: "00000000-0000-4000-8000-000000000003", perfil: "consultor", moduloParceiros: true },
  outro: { id: "00000000-0000-4000-8000-000000000004", perfil: "consultor", moduloParceiros: true },
  semModulo: { id: "00000000-0000-4000-8000-000000000005", perfil: "consultor", moduloParceiros: false },
  marketing: { id: "00000000-0000-4000-8000-000000000006", perfil: "marketing", moduloParceiros: false },
} as const;
type Quem = keyof typeof U;
const entrar = (q: Quem | null) =>
  sessao.getAppUser.mockResolvedValue(q ? { ...U[q], nome: q, email: `${q}@x.test`, ativo: true } : null);

const pedido = (corpo: unknown, method = "POST") =>
  new NextRequest("http://x.test/api", { method, body: JSON.stringify(corpo) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const dias = (n: number) => new Date(Date.now() - n * 86_400_000);
const dataIso = (n: number) => dias(n).toISOString().slice(0, 10);

const CPF = "52998224725";
const CNPJ = "11222333000181";
let n = 0;
async function parceiro(v: Partial<typeof parceiros.$inferInsert> = {}) {
  n++;
  const [p] = await db
    .insert(parceiros)
    .values({
      nome: `Parceiro ${n}`,
      email: `p${n}@exemplo.test`,
      cpfCnpj: CPF,
      consultorId: U.dono.id,
      status: "ativo",
      ativoEm: dias(5),
      ultimoContato: dias(1),
      produtosHabilitados: ["CGI", "CONDOMINIO"],
      ...v,
    })
    .returning();
  return p!;
}
async function lead(parceiroId: string, v: Partial<typeof leads.$inferInsert> = {}) {
  const [l] = await db
    .insert(leads)
    .values({ nome: "Cliente", produto: "CGI", status: "fechado", parceiroId, dataFechamento: dataIso(10), ...v })
    .returning();
  return l!;
}
const assinado = (parceiroId: string, v: Partial<typeof parceiroContratos.$inferInsert>) => {
  n++;
  return db.insert(parceiroContratos).values({
    parceiroId,
    versaoModelo: 6,
    status: "concluido",
    corpoHtml: "<p>x</p>",
    codigoVerificacao: `CRD-T-${n}`,
    assinadoEm: dias(100),
    ...v,
  } as typeof parceiroContratos.$inferInsert);
};
const alertas = async (q: Quem) => alertasDeParceiros(escopoDoUsuario(U[q]));

describe.skipIf(!BANCO)("telas internas de parceiros (banco)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await db.execute(sql`ALTER TABLE auth.users DISABLE TRIGGER ALL`);
    await db.execute(sql`TRUNCATE public.parceiros, public.leads, public.parceiro_conversas,
      public.whatsapp_avulsas, public.whatsapp_conversas, public.audit_log CASCADE`);
    for (const [q, u] of Object.entries(U)) {
      await db.execute(sql`INSERT INTO auth.users (id) VALUES (${u.id}::uuid) ON CONFLICT DO NOTHING`);
      await db
        .insert(users)
        .values({ id: u.id, nome: q, email: `${q}@x.test`, perfil: u.perfil, moduloParceiros: u.moduloParceiros })
        .onConflictDoNothing();
    }
    await db.delete(parceirosConfig);
    await db.insert(parceirosConfig).values({ id: 1 });
  });
  afterAll(async () => {
    if (BANCO) await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  describe("emitir contrato", () => {
    it("admin pela tabela: cadastro fica sem percentual e o contrato leva a regra por faixa", async () => {
      const p = await parceiro({ comissaoPadraoBps: 300, status: "em_contato" });
      entrar("admin");
      const res = await contratoPOST(pedido({ produtos: ["CGI"], comissaoCgiBps: null }), ctx(p.id));
      expect(res.status).toBe(200);
      const [depois] = await db.select().from(parceiros).where(eq(parceiros.id, p.id));
      expect(depois!.comissaoPadraoBps).toBeNull();
      const [c] = await db.select().from(parceiroContratos).where(eq(parceiroContratos.parceiroId, p.id));
      expect(c!.comissoesRegras).toEqual({ CGI: TABELA_VIGENTE.CGI });
    });

    it("quem não é admin emite com o que está no cadastro e não troca a comissão", async () => {
      const combinado = await parceiro({ comissaoPadraoBps: 300 });
      const tabela = await parceiro();
      for (const quem of ["gerente", "dono"] as const) {
        entrar(quem);
        const troca = (id: string, bps: number | null) =>
          contratoPOST(pedido({ produtos: ["CGI"], comissaoCgiBps: bps }), ctx(id)).then((r) => r.status);
        expect(await troca(combinado.id, null)).toBe(403);
        expect(await troca(tabela.id, 300)).toBe(403);
        // Igual ao que já vale passa: a tabela para um, os 3% para o outro.
        expect(await troca(tabela.id, null)).toBe(200);
        expect(await troca(combinado.id, 300)).toBe(200);
      }
      entrar("dono");
      expect((await contratoPOST(pedido({ produtos: ["CGI"] }), ctx(combinado.id))).status).toBe(200);
      const [d] = await db.select().from(parceiros).where(eq(parceiros.id, combinado.id));
      expect(d!.comissaoPadraoBps).toBe(300);
    });

    it("fora da carteira, sem módulo e marketing: não encontrado", async () => {
      const p = await parceiro();
      for (const quem of ["outro", "semModulo", "marketing"] as const) {
        entrar(quem);
        expect((await contratoPOST(pedido({ produtos: ["CGI"] }), ctx(p.id))).status).toBe(404);
      }
    });
  });

  describe("sugestão de comissão", () => {
    const sugestao = async (parceiroId: string, leadId: string) => {
      const res = await sugestaoGET(
        new NextRequest(`http://x.test/api?leadId=${leadId}`),
        ctx(parceiroId),
      );
      return { status: res.status, corpo: (await res.json()) as Record<string, unknown> };
    };

    it("contrato antigo sugere 3%; a tabela sugere a faixa do valor liberado", async () => {
      entrar("admin");
      const antigo = await parceiro();
      await assinado(antigo.id, { produtos: ["CGI"], comissoesBps: { CGI: 300 } });
      const a = await lead(antigo.id, { valorLiberadoCentavos: 120_000_000 });
      expect((await sugestao(antigo.id, a.id)).corpo).toMatchObject({
        conferir: false,
        data: { bps: 300, valorCentavos: 3_600_000, descricao: "Contrato: 3%" },
      });
      const novo = await parceiro();
      const b = await lead(novo.id, { valorLiberadoCentavos: 120_000_000 });
      expect((await sugestao(novo.id, b.id)).corpo).toMatchObject({
        data: { bps: 200, valorCentavos: 2_400_000 },
      });
    });

    it("contrato que não se lê pede conferência; produto sem comissão, não", async () => {
      entrar("admin");
      const p = await parceiro();
      await assinado(p.id, { produtos: ["CGI"], comissoesBps: { CGI: "três" } });
      const l = await lead(p.id, { valorLiberadoCentavos: 100 });
      expect((await sugestao(p.id, l.id)).corpo).toEqual({ data: null, conferir: true });
      const f = await lead(p.id, { produto: "FINANCIAMENTO" });
      expect((await sugestao(p.id, f.id)).corpo).toEqual({ data: null, conferir: false });
    });

    it("só admin, e só operação deste parceiro", async () => {
      const p = await parceiro();
      const l = await lead(p.id, { valorLiberadoCentavos: 100 });
      for (const quem of ["gerente", "dono", "marketing"] as const) {
        entrar(quem);
        expect(await sugestao(p.id, l.id)).toEqual({ status: 403, corpo: { error: "forbidden" } });
      }
      entrar(null);
      expect((await sugestao(p.id, l.id)).status).toBe(401);
      entrar("admin");
      const outro = await parceiro();
      expect((await sugestao(outro.id, l.id)).status).toBe(404);
      expect((await sugestao(p.id, "nada")).status).toBe(404);
    });
  });

  describe("ficha", () => {
    it("percentual só sai para o admin", async () => {
      const p = await parceiro({ comissaoPadraoBps: 275 });
      await assinado(p.id, { produtos: ["CGI"], comissoesBps: { CGI: 300 } });
      const admin = await comissoesDaFicha(p, true);
      expect(admin.emVigor!.CGI).toEqual({ descricao: "3%", origem: "contrato", proximo: "2,75%" });
      expect(admin.emVigor!.CONDOMINIO).toEqual({ descricao: "3,5%", origem: "tabela", proximo: null });
      expect(admin.emissao.CGI).toEqual({ combinado: true, bps: 275, contratoAtual: "3%" });
      const demais = await comissoesDaFicha(p, false);
      expect(demais.emVigor).toBeNull();
      expect(JSON.stringify(demais)).not.toMatch(/\d/);
      expect(demais.emissao.CGI.combinado).toBe(true);
      expect(demais.emissao.CONDOMINIO.combinado).toBe(false);
    });

    it("conversa com a Heloísa: situação e data para todos, link só para o admin", async () => {
      const p = await parceiro();
      expect(await conversaComHeloisa(p.id, true)).toBeNull();
      await db.insert(parceiroConversas).values({
        fone: "4799990001",
        telefone: "5547999990001",
        chave: "99990001",
        parceiroId: p.id,
        situacao: "humano",
        ultimaRecebidaEm: dias(1),
        humanoMotivo: "pediu uma pessoa",
      });
      const doAdmin = await conversaComHeloisa(p.id, true);
      expect(doAdmin).toMatchObject({ situacao: "humano", link: "/admin/whatsapp?c=99990001" });
      const doDono = await conversaComHeloisa(p.id, false);
      expect(Object.keys(doDono!).sort()).toEqual(["link", "situacao", "ultimaRecebidaEm"]);
      expect(doDono!.link).toBeNull();
    });

    it("atividade de intermediação: quem edita o cadastro muda; CPF não guarda", async () => {
      const p = await parceiro({ cpfCnpj: CNPJ });
      const mudar = (corpo: unknown) => parceiroPATCH(pedido(corpo, "PATCH"), ctx(p.id)).then((r) => r.status);
      const atual = () =>
        db.select().from(parceiros).where(eq(parceiros.id, p.id)).then((r) => r[0]!.atividadeIntermediacao);
      entrar("dono");
      expect(await mudar({ atividadeIntermediacao: "nao" })).toBe(200);
      expect(await atual()).toBe("nao");
      expect(await mudar({ atividadeIntermediacao: "talvez" })).toBe(400);
      expect(await mudar({ comissaoPadraoBps: null })).toBe(403);
      entrar("outro");
      expect(await mudar({ atividadeIntermediacao: "sim" })).toBe(404);
      entrar("admin");
      expect(await mudar({ cpfCnpj: CPF, atividadeIntermediacao: "sim" })).toBe(200);
      expect(await atual()).toBeNull();
    });
  });

  describe("alertas", () => {
    const conversa = (v: Partial<typeof parceiroConversas.$inferInsert> = {}) => {
      n++;
      const chave = String(90000000 + n);
      return db
        .insert(parceiroConversas)
        .values({
          fone: `47${chave}`,
          telefone: `55479${chave}`,
          chave,
          situacao: "humano",
          humanoDesde: dias(0.1),
          ...v,
        })
        .returning()
        .then((r) => r[0]!);
    };
    const daEquipe = async (q: Quem) =>
      (await alertas(q)).filter((a) => a.tipo === "heloisa_com_equipe").map((a) => a.parceiroId);

    it("conversa com a equipe aparece para quem cuida do parceiro até alguém responder", async () => {
      const p = await parceiro();
      const c = await conversa({ parceiroId: p.id });
      for (const quem of ["admin", "gerente", "dono"] as const) expect(await daEquipe(quem)).toEqual([p.id]);
      expect(await daEquipe("outro")).toEqual([]);

      const msg = { chave: c.chave, telefone: c.telefone, conteudo: "oi" };
      // Automática, que falhou ou anterior à passagem: ninguém respondeu.
      await db.insert(whatsappAvulsas).values([
        { ...msg, direcao: "enviada", automatica: true },
        { ...msg, direcao: "enviada", entrega: "failed" },
        { ...msg, direcao: "enviada", criadoEm: dias(2) },
        { ...msg, direcao: "recebida" },
      ]);
      expect(await daEquipe("dono")).toEqual([p.id]);
      await db.insert(whatsappAvulsas).values({ ...msg, direcao: "enviada", autorId: U.admin.id });
      expect(await daEquipe("dono")).toEqual([]);
    });

    it("contato registrado na ficha ou resposta pelo lead também encerra", async () => {
      const p = await parceiro();
      await conversa({ parceiroId: p.id });
      expect(await daEquipe("dono")).toEqual([p.id]);
      await db.update(parceiros).set({ ultimoContato: new Date() }).where(eq(parceiros.id, p.id));
      expect(await daEquipe("dono")).toEqual([]);

      const q = await parceiro();
      const c = await conversa({ parceiroId: q.id });
      const l = await lead(q.id, { status: "novo", whatsapp: `+${c.telefone}`, dataFechamento: null });
      await db.insert(interacoes).values({ leadId: l.id, tipo: "whatsapp_enviado", autorId: U.admin.id });
      expect(await daEquipe("dono")).toEqual([]);
    });

    it("quem não tem cadastro só aparece para o admin, com o caminho da caixa", async () => {
      const c = await conversa({ dados: { nome: "Marina Exemplo" } });
      expect(await daEquipe("gerente")).toEqual([]);
      expect(await daEquipe("dono")).toEqual([]);
      const [a] = await alertas("admin");
      expect(a).toEqual({
        parceiroId: null,
        nome: "Marina Exemplo",
        tipo: "heloisa_com_equipe",
        rotulo: "Responder no WhatsApp",
        href: `/admin/whatsapp?c=${c.chave}`,
      });
    });

    it("volume em CPF: desligado sem limite, soma 12 meses e só o admin vê o valor", async () => {
      const cpf = await parceiro();
      const cnpj = await parceiro({ cpfCnpj: CNPJ });
      for (const p of [cpf, cnpj]) {
        await lead(p.id, { valorLiberadoCentavos: 60_000_000 });
        await lead(p.id, { valorLiberadoCentavos: 50_000_000 });
        await lead(p.id, { valorLiberadoCentavos: 900_000_000, dataFechamento: dataIso(400) });
        await lead(p.id, { valorLiberadoCentavos: 900_000_000, status: "perdido" });
      }
      const volume = async (q: Quem) => (await alertas(q)).filter((a) => a.tipo === "volume_cpf");
      expect(await volume("admin")).toEqual([]);
      const limite = (v: number) => db.update(parceirosConfig).set({ limiteVolumeCpfCentavos: v });
      await limite(110_000_000);
      expect(await volume("admin")).toEqual([]);
      await limite(109_999_999);
      const [doAdmin] = await volume("admin");
      expect(doAdmin).toMatchObject({ parceiroId: cpf.id });
      expect(doAdmin!.rotulo.replace(/\s/g, " ")).toBe(
        "R$ 1.100.000 em 12 meses no CPF",
      );
      for (const quem of ["gerente", "dono"] as const) {
        const r = await volume(quem);
        expect(r).toHaveLength(1);
        expect(JSON.stringify(r)).not.toContain("1.100");
        expect(r[0]!.rotulo).toBe("Volume alto no CPF");
      }
      expect(await volume("outro")).toEqual([]);
    });

    it("comissão a conferir: só admin, até a comissão ser registrada", async () => {
      const p = await parceiro();
      const l = await lead(p.id, { produto: "CONDOMINIO", valorLiberadoCentavos: 100 });
      await db.insert(parceiroInteracoes).values({
        parceiroId: p.id,
        tipo: "evento_sistema",
        conteudo: "x",
        metadata: { kind: "comissao_a_conferir", leadId: l.id },
      });
      const conferir = async (q: Quem) =>
        (await alertas(q)).filter((a) => a.tipo === "comissao_a_conferir").map((a) => a.parceiroId);
      expect(await conferir("admin")).toEqual([p.id]);
      expect(await conferir("gerente")).toEqual([]);
      expect(await conferir("dono")).toEqual([]);
      await db.insert(parceiroComissoes).values({ parceiroId: p.id, leadId: l.id, valorCentavos: 4 });
      expect(await conferir("admin")).toEqual([]);
    });
  });

  describe("configurações", () => {
    const salvar = async (corpo: unknown) => {
      const res = await configPATCH(pedido(corpo, "PATCH"));
      return { status: res.status, corpo: (await res.json()) as { error?: string; data?: Record<string, unknown> } };
    };

    it("admin salva o bloco novo, com telefones normalizados e registro na Auditoria", async () => {
      entrar("admin");
      const r = await salvar({
        relacionamentoUserId: U.dono.id,
        relacionamentoCargo: " Parcerias ",
        heloisaParceiros: "(47) 99999-0001\n47 99999-0002",
        cadastroPublico: true,
        limiteVolumeCpfCentavos: 50_000_000,
      });
      expect(r.status).toBe(200);
      expect(r.corpo.data).toMatchObject({
        relacionamentoUserId: U.dono.id,
        relacionamentoCargo: "Parcerias",
        heloisaParceiros: "5547999990001,5547999990002",
        cadastroPublico: true,
        limiteVolumeCpfCentavos: 50_000_000,
        condominioParaResponsavel: true,
        distribuirTriagem: false,
      });
      // A linha existe mesmo: `recurso_id` é uuid e um texto ali falha calado.
      const [registro] = await db
        .select()
        .from(auditLog)
        .where(eq(auditLog.acao, "parceiros_config_editada"));
      expect(registro).toMatchObject({
        usuarioId: U.admin.id,
        recursoTipo: "configuracao",
        metadata: { heloisaParceiros: "5547999990001,5547999990002", cadastroPublico: true },
      });
      // As opções de sempre não mexem no resto.
      const depois = await salvar({ distribuirTriagem: true });
      expect(depois.corpo.data).toMatchObject({ distribuirTriagem: true, cadastroPublico: true });
    });

    it("recusa pessoa inativa, telefone errado e quem não é admin, sem gravar", async () => {
      entrar("admin");
      await db.update(users).set({ ativo: false }).where(eq(users.id, U.semModulo.id));
      expect(await salvar({ relacionamentoUserId: U.semModulo.id })).toMatchObject({
        status: 400,
        corpo: { error: "Escolha uma pessoa ativa no CRM." },
      });
      await db.update(users).set({ ativo: true }).where(eq(users.id, U.semModulo.id));
      expect((await salvar({ heloisaParceiros: "999", cadastroPublico: true })).status).toBe(400);
      for (const quem of ["gerente", "dono", "marketing"] as const) {
        entrar(quem);
        expect((await salvar({ heloisaParceiros: "on" })).status).toBe(403);
      }
      const [c] = await db.select().from(parceirosConfig);
      expect(c).toMatchObject({ heloisaParceiros: "off", cadastroPublico: false });
    });
  });
});
