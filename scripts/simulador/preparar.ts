import { vi } from "vitest";

// Tudo o que sai do código é interceptado em mundo.ts. Aqui ficam as chaves
// falsas e o que o Next faria (after, calendário).
process.env.DATABASE_POOLER_URL = `postgres://postgres:postgres@127.0.0.1:${process.env.PORTA_SIMULADOR}/postgres`;
process.env.DATABASE_URL = process.env.DATABASE_POOLER_URL;
Object.assign(process.env, {
  WHATSAPP_ACCESS_TOKEN: "teste",
  WHATSAPP_PHONE_NUMBER_ID: "111",
  SDR_AGENDAMENTO: "on",
  PILOTO_IA: "on",
  RESEND_API_KEY: "teste",
  EMAIL_FROM: "crm@teste.local",
  NEXT_PUBLIC_APP_URL: "https://crm.credios.com.br",
  NEXT_PUBLIC_SUPABASE_URL: "http://storage.teste",
  SUPABASE_SERVICE_ROLE_KEY: "teste",
  AGENDA_TOKEN_SECRET: "segredo-de-teste-1234567890",
});
for (const k of ["GROQ_API_KEY", "DIRECTD_TOKEN", "GADS_REFRESH_TOKEN", "META_ACCESS_TOKEN", "GOOGLE_SA_CLIENT_EMAIL"]) {
  delete process.env[k];
}

const pendentes: Promise<unknown>[] = [];
(globalThis as Record<string, unknown>).__pendentes = pendentes;

vi.mock("next/server", async (original) => ({
  ...((await original()) as object),
  after: (f: unknown) => {
    pendentes.push(
      Promise.resolve()
        .then(typeof f === "function" ? (f as () => unknown) : () => f)
        .catch((e: unknown) => console.error("after()", e)),
    );
  },
}));
vi.mock("@/lib/calendar/google", async (original) => ({
  ...((await original()) as object),
  getAccessToken: async () => "x",
  freeBusy: async () => [],
  criarEvento: async () => ({ eventId: "ev1", meetLink: "https://meet.google.com/abc", htmlLink: null }),
  atualizarHorarioEvento: async () => {},
  moverEvento: async () => {},
  deletarEvento: async () => {},
}));

// As esperas de propósito (juntar mensagens, "gravar" o áudio) não contam aqui.
const esperar = globalThis.setTimeout;
globalThis.setTimeout = ((f: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) =>
  esperar(f, ms === 3_000 || (ms != null && ms >= 40_000 && ms < 59_000) ? 5 : ms, ...a)) as typeof setTimeout;
