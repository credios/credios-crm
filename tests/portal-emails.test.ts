import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

type Envio = { to: string | string[]; subject: string; html: string };
const { enviados } = vi.hoisted(() => {
  process.env.RESEND_API_KEY = "re_teste";
  process.env.PORTAL_PARCEIRO_URL = "https://parceiros.exemplo.test/portal-parceiro";
  return { enviados: [] as Envio[] };
});
// Nenhum e-mail sai daqui: o Resend é trocado por uma lista.
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (e: Envio) => {
        enviados.push(e);
        return { data: { id: "1" }, error: null };
      },
    };
  },
}));

const email = await import("@/lib/portal-parceiro/email");

const quem = { nome: "Marina <b>Exemplo</b>", email: "marina@exemplo.test" };
const contato = {
  nome: "Gabriel Marinho Meirelles",
  cargo: "Responsável pelo relacionamento com parceiros",
  email: "gabriel@exemplo.test",
  whatsapp: "+5547999990000",
  foto: "/equipe/gabriel.webp",
};
const texto = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ");

beforeEach(() => {
  enviados.length = 0;
});

describe("boas-vindas por e-mail", () => {
  it("traz a foto por endereço completo, o contato e os próximos passos", async () => {
    const r = await email.sendBoasVindasParceiroEmail({ ...quem, produtos: ["CGI", "CONDOMINIO"], contato });
    expect(r.ok).toBe(true);
    const { html, to } = enviados[0]!;
    expect(to).toBe(quem.email);
    // JPG: o Outlook não abre WebP.
    expect(html).toContain('src="https://parceiros.exemplo.test/equipe/gabriel.jpg"');
    expect(html).toContain("https://wa.me/5547999990000");
    expect(html).toContain("mailto:gabriel@exemplo.test");
    expect(html).toContain("https://parceiros.exemplo.test/portal-parceiro/boas-vindas");
    expect(html).toContain("Cadastrar a chave PIX");
  });

  it("sem contato configurado, mostra o e-mail geral e nenhuma foto", async () => {
    await email.sendBoasVindasParceiroEmail({ ...quem, produtos: ["CGI"], contato: null });
    const { html } = enviados[0]!;
    expect(html).toContain("parceiros@credios.com.br");
    expect(html).not.toContain("/equipe/");
    expect(html).not.toContain("wa.me");
  });

  it("nome digitado não vira HTML", async () => {
    await email.sendBoasVindasParceiroEmail({ ...quem, nome: "<img/src=x> Souza", produtos: [], contato: null });
    expect(enviados[0]!.html).not.toContain("<img/src=x>");
  });
});

describe("convite para chamar a Heloísa", () => {
  it("vai no convite, com a mensagem pronta, só enquanto ela atende parceiros", async () => {
    await email.sendConviteParceiroEmail({ ...quem, token: "t", contratoProdutos: ["CGI"], comHeloisa: true });
    await email.sendConviteParceiroEmail({ ...quem, token: "t", contratoProdutos: ["CGI"], comHeloisa: false });
    expect(enviados[0]!.html).toContain("https://wa.me/554720171026?text=");
    expect(texto(enviados[0]!.html)).toContain("Chamar a Heloísa no WhatsApp");
    // O botão principal continua sendo criar a senha.
    expect(texto(enviados[0]!.html)).toContain("Criar minha senha");
    expect(enviados[1]!.html).not.toContain("wa.me");
  });
});

describe("todos os e-mails do portal", () => {
  it("sem travessão, sem percentual de comissão e sem palavra proibida de condomínio", async () => {
    const produtos = ["CGI", "CONDOMINIO"];
    const cliente = { clienteNome: "Condomínio Exemplo", leadId: "lead-1" };
    await email.sendConviteParceiroEmail({ ...quem, token: "t" });
    await email.sendConviteParceiroEmail({ ...quem, token: "t", contratoProdutos: produtos });
    await email.sendConviteParceiroEmail({ ...quem, token: "t", contratoProdutos: produtos, comHeloisa: true });
    await email.sendBoasVindasParceiroEmail({ ...quem, produtos, contato, comHeloisa: true });
    await email.sendBoasVindasParceiroEmail({ ...quem, produtos, contato });
    await email.sendResetSenhaParceiroEmail({ ...quem, token: "t" });
    await email.sendAvisoSegurancaParceiroEmail({ ...quem, oque: "senha" });
    await email.sendAvisoSegurancaParceiroEmail({ ...quem, oque: "pix" });
    await email.sendIndicacaoRecebidaEmail({ ...quem, ...cliente });
    for (const etapa of ["em_credito", "liberada", "nao_aprovada"] as const) {
      await email.sendEtapaIndicacaoEmail({ ...quem, ...cliente, etapa, produto: "CONDOMINIO" });
      await email.sendEtapaIndicacaoEmail({ ...quem, ...cliente, etapa, produto: "CGI" });
    }
    for (const novaVersao of [true, false]) {
      await email.sendNovoContratoParceiroEmail({ ...quem, produtos, novaVersao });
    }
    await email.sendLembreteContratoEmail({ ...quem, produtos, ordem: 1 });
    await email.sendLembreteContratoEmail({ ...quem, produtos, ordem: 2, comHeloisa: true });
    await email.sendLembreteNotaFiscalEmail({ ...quem, clientes: ["Ana", "Bruno"] });
    await email.sendOtpContratoEmail({ ...quem, otp: "123456" });
    await email.sendContratoAssinadoParceiroEmail({ ...quem, codigo: "CRD-1" });
    await email.sendContratoConcluidoEmail({ nome: "Marina", para: [quem.email], codigo: "CRD-1", hash: "ab", pdf: Buffer.from("x") });
    await email.sendPedidoContraAssinaturaEmail({ para: [quem.email], parceiroNome: "Marina", parceiroId: "p" });
    expect(enviados).toHaveLength(24);

    for (const e of enviados) {
      const lido = `${e.subject} ${texto(e.html)}`;
      expect(lido, e.subject).not.toMatch(/—|&mdash;/);
      expect(lido, e.subject).not.toMatch(/\d\s?%/);
      expect(lido, e.subject).not.toMatch(/\b(fundo|FIDC|investidor|financiador|isento|fundador|CEO)\b/i);
      expect(lido, e.subject).not.toMatch(/melhor proposta/i);
    }
  });
});
