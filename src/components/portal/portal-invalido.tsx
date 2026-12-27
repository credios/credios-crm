import { PortalShell } from "./portal-shell";
import { LINK_WHATSAPP_CREDIOS } from "./textos";

/** Link inexistente, vencido ou revogado: diz o que houve e como resolver. */
export function PortalInvalido() {
  return (
    <PortalShell
      topo={
        <h1 className="text-3xl leading-tight font-bold tracking-tight sm:text-5xl">Este link não está mais ativo</h1>
      }
    >
      <main className="mx-auto max-w-6xl px-5 py-9 sm:px-8 sm:py-12">
        <p className="max-w-2xl text-lg leading-relaxed text-charcoal-500">
          Por segurança, o link para enviar documentos tem prazo de validade. O que você já mandou continua guardado.
          Para receber um link novo, é só pedir pelo WhatsApp.
        </p>
        <a
          href={LINK_WHATSAPP_CREDIOS}
          className="mt-8 inline-flex min-h-12 items-center rounded-xl bg-blue-600 px-6 font-semibold text-white hover:bg-blue-700 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          Pedir um link novo
        </a>
      </main>
    </PortalShell>
  );
}
