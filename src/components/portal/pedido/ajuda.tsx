import type { DadosDaPagina } from "@/lib/portal/pagina";

import { BOTAO_TEXTO } from "../estilos";
import { linkWhatsApp, numeroLegivel, NUMERO_HELOISA } from "../textos";
import { BOTAO_LINHA } from "./documento";

/** Dúvida: primeiro a Heloísa, depois a pessoa que cuida do caso. */
export function Ajuda({
  consultor,
  comHeloisa,
  semBotao,
}: Pick<DadosDaPagina, "consultor" | "comHeloisa"> & {
  /** A página já tem o botão do WhatsApp em destaque. */
  semBotao?: boolean;
}) {
  const comPessoa = !comHeloisa && consultor;
  const mensagem = "Olá! Estou na página da minha solicitação e fiquei com uma dúvida.";
  return (
    <div className="space-y-9 leading-relaxed text-pretty text-charcoal-500">
      <section aria-labelledby="ajuda-titulo" hidden={semBotao && !(comHeloisa && consultor)}>
        <h2 id="ajuda-titulo" className="text-xl font-bold tracking-tight text-blue-950">
          {semBotao ? "Prefere uma pessoa?" : "Ficou com dúvida?"}
        </h2>
        {!semBotao && (
          <>
            <p className="mt-1.5">
              {comPessoa
                ? `Quem cuida da sua solicitação é ${consultor.nome}. O WhatsApp de trabalho é o ${numeroLegivel(consultor.numero)}.`
                : `Pergunte para a Heloísa pelo WhatsApp, no ${numeroLegivel(NUMERO_HELOISA)}. Ela é a nossa assistente virtual.`}
            </p>
            <a
              href={linkWhatsApp(comPessoa ? consultor.numero : NUMERO_HELOISA, mensagem)}
              target="_blank"
              rel="noopener noreferrer"
              className={`mt-4 ${BOTAO_LINHA}`}
            >
              {comPessoa ? `Falar com ${consultor.nome}` : "Perguntar para a Heloísa"}
            </a>
          </>
        )}
        {comHeloisa && consultor && (
          <p className={semBotao ? "mt-1.5" : "mt-4"}>
            {!semBotao && "Prefere uma pessoa? "}
            {consultor.nome} cuida da sua solicitação e atende no{" "}
            <a href={linkWhatsApp(consultor.numero, mensagem)} target="_blank" rel="noopener noreferrer" className={BOTAO_TEXTO}>
              {numeroLegivel(consultor.numero)}
            </a>
            .
          </p>
        )}
      </section>
      <section aria-labelledby="seguranca-titulo">
        <h2 id="seguranca-titulo" className="text-xl font-bold tracking-tight text-blue-950">
          Quem vê os seus documentos
        </h2>
        <p className="mt-1.5">
          Só a equipe da Credios e as instituições que analisam a sua solicitação. Você pode remover por
          aqui o que mandou.
        </p>
        <p className="mt-2">A Credios nunca pede senha, código nem pagamento.</p>
      </section>
    </div>
  );
}
