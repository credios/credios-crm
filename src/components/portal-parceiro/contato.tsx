import { Mail, MessageCircle } from "lucide-react";
import Image from "next/image";

import { buttonVariants } from "@/components/ui/button";
import {
  linkWhatsAppContato,
  primeiroNomeDe,
  type ContatoRelacionamento,
} from "@/lib/portal-parceiro/contato";
import { CREDIOS } from "@/lib/portal-parceiro/contrato/modelo";
import { cn } from "@/lib/utils";

const iniciais = (nome: string) =>
  nome
    .trim()
    .split(/\s+/)
    .filter((_, i, partes) => i === 0 || i === partes.length - 1)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");

/**
 * Quem cuida da parceria: foto, cargo e os dois jeitos de falar com a pessoa.
 * Sem ninguém configurado, mostra o e-mail geral.
 * `compacto`: Início, Dúvidas e rodapé. `parceiro: false`: página aberta, muda a
 * mensagem pronta do WhatsApp.
 */
export function CartaoContato({
  contato,
  compacto = false,
  parceiro = true,
  className,
}: {
  contato: ContatoRelacionamento | null;
  compacto?: boolean;
  parceiro?: boolean;
  className?: string;
}) {
  const wa = contato ? linkWhatsAppContato(contato, { parceiro }) : null;
  const email = contato?.email ?? CREDIOS.emailParcerias;
  const lado = compacto ? 56 : 112;
  return (
    <section
      aria-label="Seu contato na Credios"
      data-contato
      className={cn(
        "flex flex-wrap items-center rounded-xl border bg-card",
        compacto ? "gap-x-4 gap-y-3 p-4" : "gap-5 p-5 sm:p-6",
        className,
      )}
    >
      {contato?.foto ? (
        <Image
          src={contato.foto}
          // O nome vem escrito ao lado: lido duas vezes, atrapalha.
          alt=""
          width={lado}
          height={lado}
          className={cn("shrink-0 rounded-full object-cover", compacto ? "size-14" : "size-20 sm:size-28")}
        />
      ) : contato ? (
        <span
          aria-hidden
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full bg-muted font-semibold text-muted-foreground",
            compacto ? "size-14" : "size-20 text-2xl sm:size-28",
          )}
        >
          {iniciais(contato.nome)}
        </span>
      ) : null}

      {/* Largura mínima menor que a sobra ao lado da foto em 375 px. */}
      <div className="min-w-44 flex-1">
        <p className={cn("font-semibold", !compacto && "text-lg leading-snug")}>
          {contato?.nome ?? "Fale com a Credios"}
        </p>
        <p className="text-sm text-muted-foreground">
          {contato?.cargo ?? "Dúvidas sobre o portal, um cliente ou uma comissão? Escreva para a gente."}
        </p>
      </div>

      <div className="flex w-full flex-col items-center gap-1 sm:w-auto sm:items-end">
        {wa && contato && (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({
              variant: compacto ? "outline" : "tonal",
              className: "w-full gap-2 px-4 sm:w-auto",
            }))}
          >
            <MessageCircle className="size-4" aria-hidden />
            Chamar {primeiroNomeDe(contato.nome)} no WhatsApp
          </a>
        )}
        <a
          href={`mailto:${email}`}
          className="inline-flex min-h-11 max-w-full items-center gap-1.5 text-sm text-primary hover:underline sm:min-h-7"
        >
          <Mail className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-all">{email}</span>
        </a>
      </div>
    </section>
  );
}
