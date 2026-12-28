import { beforeEach, describe, expect, it, vi } from "vitest";

// Os e-mails da conversa com o Resend simulado: nada sai daqui.
vi.mock("server-only", () => ({}));
const resend = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({ Resend: class { emails = resend; } }));
vi.mock("@/lib/parceiros/cadastro", () => ({ emailsDosAdmins: async () => ["equipe@exemplo.com.br"], erroSemDados: String }));
const banco = vi.hoisted(() => ({ eventoDoParceiro: vi.fn(async () => {}) }));
vi.mock("@/lib/whatsapp/parceiros/banco", () => banco);

import { avisarEquipe, enviarLembretePorEmail } from "@/lib/whatsapp/parceiros/avisos";
import type { EstadoConversa } from "@/lib/whatsapp/parceiros/tipos";

const enviado = () => resend.send.mock.calls[0]![0] as { to: string[]; subject: string; html: string };

describe("e-mails da conversa", () => {
  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "chave-de-teste");
    resend.send.mockReset().mockResolvedValue({ error: null });
  });

  it.each([
    ["cadastro", "Seu cadastro de parceiro ficou pela metade"],
    ["senha", "Falta criar a sua senha do portal de parceiros"],
  ] as const)("lembrete de %s: não promete que é o último nem fala em assinatura pendente", async (falta, assunto) => {
    expect(await enviarLembretePorEmail("m@exemplo.com.br", falta)).toBe(true);
    expect(enviado()).toMatchObject({ to: ["m@exemplo.com.br"], subject: assunto });
    expect(enviado().html).not.toMatch(/mandar outro|falta só a sua assinatura/i);
    expect(enviado().html).toContain("https://wa.me/554720171026?text=");
  });

  it.each([
    ["nao_saiu", "Resposta ao parceiro não saiu"],
    ["parada", "Pedido de parada não gravado"],
  ] as const)("aviso %s chega à equipe com o caminho da conversa", async (tipo, titulo) => {
    const e = { id: "c", fone: "4799990000", telefone: "5547999990000", parceiroId: null, dados: {} } as unknown as EstadoConversa;
    await avisarEquipe(e, { tipo, motivo: "Motivo", trecho: "" });
    expect(enviado().subject).toContain(titulo);
    expect(enviado().html).toContain("/admin/whatsapp?c=99990000");
  });
});
