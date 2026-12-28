import { PortalShell } from "@/components/portal/portal-shell";
import { linkWhatsApp, NUMERO_HELOISA, numeroLegivel } from "@/components/portal/textos";
import type { PaginaCondominio } from "@/lib/condominio/link";
import { dia, oCondominio } from "@/lib/condominio/textos";

import { Abertura } from "./abertura";
import { BOTAO_CHEIO } from "./estilos";

const TITULO = "text-[min(1.875rem,13vw)] leading-tight font-bold tracking-tight text-balance wrap-break-word sm:text-4xl sm:leading-[1.15]";
const PAGINA = "mx-auto max-w-6xl px-5 py-9 sm:px-8 sm:py-12";
const TEXTO = "max-w-2xl text-lg leading-relaxed text-pretty text-charcoal-500";

/** Passou da validade: nenhuma parcela aparece, só o caminho para condições novas. */
export function CondominioVencido({
  token,
  nome,
  validaAte,
  contato,
}: {
  token: string;
  nome: string;
  validaAte: string;
  contato: PaginaCondominio["contato"];
}) {
  const quem = oCondominio(nome);
  return (
    <PortalShell
      baixo
      topo={
        <>
          <h1 className={TITULO}>Crédito para {quem}</h1>
          <p className="mt-3 text-lg leading-relaxed font-semibold">Estas condições valeram até {dia(validaAte)}</p>
        </>
      }
    >
      <main className={PAGINA}>
        <p className={TEXTO}>
          As taxas precisam ser atualizadas antes de uma nova simulação. Peça pelo WhatsApp: quando estiver pronto,{" "}
          {contato.nome ?? "a nossa equipe"} avisa você.
        </p>
        <a
          href={linkWhatsApp(contato.numero, `Olá! A simulação de crédito para ${quem} venceu. Pode me mandar condições novas?`)}
          target="_blank"
          rel="noopener noreferrer"
          className={`mt-8 w-full sm:w-auto ${BOTAO_CHEIO}`}
        >
          Pedir condições novas
        </a>
        <p className="mt-4 text-charcoal-500">
          {contato.nome ? `WhatsApp de ${contato.nome}` : "WhatsApp da Credios"}: {numeroLegivel(contato.numero)}
        </p>
      </main>
      <Abertura token={token} />
    </PortalShell>
  );
}

/** Não existe ou foi desativado: a mesma tela, sem dizer qual dos dois. */
export function CondominioIndisponivel() {
  return (
    <PortalShell baixo topo={<h1 className={TITULO}>Este link não está disponível</h1>}>
      <main className={PAGINA}>
        <p className={TEXTO}>
          Confira se o endereço foi copiado inteiro. Se foi, peça um link novo a quem mandou este ou fale com a gente
          pelo WhatsApp.
        </p>
        <a
          href={linkWhatsApp(NUMERO_HELOISA, "Olá! O link da simulação de crédito do meu condomínio não abre. Pode me ajudar?")}
          target="_blank"
          rel="noopener noreferrer"
          className={`mt-8 w-full sm:w-auto ${BOTAO_CHEIO}`}
        >
          Falar com a Credios
        </a>
        <p className="mt-4 text-charcoal-500">WhatsApp da Credios: {numeroLegivel(NUMERO_HELOISA)}</p>
      </main>
    </PortalShell>
  );
}

/** Falha nossa (banco fora, por exemplo): dizer isso, deixar tentar de novo e dar o contato. */
export function CondominioFalhou({ onTentar }: { onTentar: () => void }) {
  return (
    <PortalShell baixo topo={<h1 className={TITULO}>A página não carregou</h1>}>
      <main className={PAGINA}>
        <p className={TEXTO}>Foi uma falha nossa. Espere alguns segundos e tente de novo.</p>
        <button type="button" onClick={onTentar} className={`mt-8 w-full sm:w-auto ${BOTAO_CHEIO}`}>
          Tentar de novo
        </button>
        <p className="mt-4 text-charcoal-500">
          Se continuar, fale com a Credios pelo WhatsApp:{" "}
          <a
            href={linkWhatsApp(NUMERO_HELOISA, "Olá! O link da simulação de crédito do meu condomínio não abre. Pode me ajudar?")}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-blue-600 underline underline-offset-4"
          >
            {numeroLegivel(NUMERO_HELOISA)}
          </a>
        </p>
      </main>
    </PortalShell>
  );
}
