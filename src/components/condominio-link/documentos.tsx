import { linkWhatsApp, numeroLegivel } from "@/components/portal/textos";
import type { PaginaCondominio } from "@/lib/condominio/link";
import { doCondominio, ORDEM_DOS_DOCUMENTOS, PASSOS } from "@/lib/condominio/textos";

import { BOTAO_LINHA, PAINEL } from "./estilos";

/** O que juntar, em dois momentos, e para quem mandar. Esta página não recebe arquivos. */
export function Documentos({ nome, contato }: { nome: string; contato: PaginaCondominio["contato"] }) {
  const quem = contato.nome ?? "a Credios";
  return (
    <section aria-labelledby="documentos">
      <h2 id="documentos" className="scroll-mt-8 text-2xl font-bold tracking-tight">
        Documentos
      </h2>
      <p className="mt-1.5 leading-relaxed text-pretty text-charcoal-500">
        {ORDEM_DOS_DOCUMENTOS} Mande para {quem} pelo WhatsApp, no {numeroLegivel(contato.numero)}.
      </p>
      {[PASSOS.aprovacao, PASSOS.assinatura].map((b) => (
        <div key={b.titulo} className="mt-7">
          <h3 className="text-xl font-bold tracking-tight">{b.titulo}</h3>
          <p className="mt-1 leading-relaxed text-pretty text-charcoal-500">{b.apoio}</p>
          <ul className={`@container mt-4 divide-y divide-ivory-subtle ${PAINEL}`}>
            {b.documentos.map((d) => (
              <li key={d.id} className="gap-x-8 px-5 py-4.5 sm:px-7 @xl:grid @xl:grid-cols-[15rem_1fr]">
                <h4 className="text-lg leading-snug font-semibold text-balance">{d.nome}</h4>
                <p className="mt-1 leading-relaxed text-pretty text-charcoal-500 @xl:mt-0">{d.detalhe}</p>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <a
        href={linkWhatsApp(contato.numero, `Olá! Vou mandar por aqui os documentos ${doCondominio(nome)} para a análise do crédito.`)}
        target="_blank"
        rel="noopener noreferrer"
        className={`mt-6 w-full sm:w-auto ${BOTAO_LINHA}`}
      >
        Mandar os documentos
      </a>
    </section>
  );
}
