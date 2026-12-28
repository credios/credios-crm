"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";

import { avisarFalha } from "@/components/mensagens/enviar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import {
  type CondicoesCondominio,
  type LimitesValor,
  simularPrazo,
  TAXA_MAX_CONDOMINIO_AM,
  validadeDoLink,
  VALIDADE_LINK_DIAS,
  valorDePartida,
} from "@/lib/condominio/simulacao";
import { dia, dinheiro } from "@/lib/condominio/textos";
import { todayYmdBrt } from "@/lib/datetime/brt";
import { cn } from "@/lib/utils";

type Linha = { meses: number; taxa: string; oferecido: boolean };

/**
 * Um campo por prazo da configuração, mais os que só o link em vigor tem: mudar
 * a configuração não tira prazo nem troca taxa de link já gerado. O que está
 * fora da oferta aparece com a taxa da configuração.
 */
export function linhasDe(atuais: CondicoesCondominio | null, padrao: CondicoesCondominio): Linha[] {
  const doLink = atuais?.prazos ?? [];
  const novos = padrao.prazos.filter((p) => !doLink.some((a) => a.meses === p.meses));
  return [...doLink, ...novos]
    .sort((a, b) => a.meses - b.meses)
    .map(({ meses, taxaAm }) => ({
      meses,
      taxa: taxaAm.toLocaleString("pt-BR", { minimumFractionDigits: 2 }),
      oferecido: !atuais || doLink.some((a) => a.meses === meses),
    }));
}

/** "2,8" ou "2.8" → 2.8; null quando não serve como taxa ao mês. */
export function lerTaxa(texto: string): number | null {
  const taxa = Number(texto.replace(",", "."));
  return taxa > 0 && taxa <= TAXA_MAX_CONDOMINIO_AM ? taxa : null;
}

/** Até duas casas: a taxa cobrada é a taxa escrita. */
const TAXA_EM_DIGITACAO = /^\d{0,2}([.,]\d{0,2})?$/;

export function CondominioLinkDialog({
  onOpenChange,
  leadId,
  atuais,
  padrao,
  valorInicialCentavos,
  valorDoLeadCentavos,
  limites,
}: {
  onOpenChange: (aberto: boolean) => void;
  leadId: string;
  /** Condições do link em vigor; null = ainda não há link. */
  atuais: CondicoesCondominio | null;
  /** Juros da configuração: com eles o formulário abre. */
  padrao: CondicoesCondominio;
  valorInicialCentavos: number | null;
  /** Valor buscado do lead: é com ele que a página abre quando o campo fica vazio. */
  valorDoLeadCentavos: number | null;
  limites: LimitesValor;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [linhas, setLinhas] = useState(() => linhasDe(atuais, padrao));
  const [valorCentavos, setValorCentavos] = useState(valorInicialCentavos);
  // Os avisos de campo aparecem ao salvar, não enquanto a pessoa digita.
  const [tentou, setTentou] = useState(false);

  const valor = valorCentavos ? Math.trunc(valorCentavos / 100) : 0;
  const valorRuim = valor > 0 && (valor < limites.minimo || valor > limites.maximo);
  const valorNaPagina = valor || valorDePartida(valorDoLeadCentavos, limites);
  const semPrazo = linhas.every((l) => !l.oferecido);
  const validaAte = dia(validadeDoLink(todayYmdBrt()));

  const mudar = (meses: number, campos: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l) => (l.meses === meses ? { ...l, ...campos } : l)));

  function salvar(e: FormEvent) {
    e.preventDefault();
    setTentou(true);
    const taxaRuim = linhas.find((l) => l.oferecido && lerTaxa(l.taxa) === null);
    if (valorRuim || taxaRuim) {
      document.getElementById(valorRuim ? "linkc-valor" : `linkc-taxa-${taxaRuim!.meses}`)?.focus();
      return;
    }
    if (semPrazo) return;

    startTransition(async () => {
      const res = await fetch(`/api/leads/${leadId}/link-condominio`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prazos: linhas
            .filter((l) => l.oferecido)
            .map((l) => ({ meses: l.meses, taxaAm: lerTaxa(l.taxa) })),
          valorInicialCentavos: valor ? valor * 100 : null,
        }),
      }).catch(() => null);
      if (!res?.ok) {
        avisarFalha(
          atuais ? "Não foi possível salvar as taxas." : "Não foi possível gerar o link.",
          (await res?.json().catch(() => null)) ?? {},
        );
        return;
      }
      const { novo } = (await res.json().catch(() => ({}))) as { novo?: boolean };
      if (atuais && novo) {
        // Alguém desativou o link enquanto o diálogo estava aberto.
        toast.warning("O link anterior tinha sido desativado. Um endereço novo foi gerado: mande de novo ao síndico.");
      } else {
        toast.success(atuais ? `Taxas salvas. Proposta válida até ${validaAte}.` : "Link gerado.");
      }
      // O diálogo fecha junto com a ficha já atualizada, com o endereço pronto para copiar.
      startTransition(() => {
        router.refresh();
        onOpenChange(false);
      });
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{atuais ? "Mudar taxas" : "Gerar link para o síndico"}</DialogTitle>
          <DialogDescription>
            {atuais
              ? `O endereço continua o mesmo e quem abrir já vê as taxas novas. Ao salvar, a validade recomeça: ${VALIDADE_LINK_DIAS} dias a partir de hoje, até ${validaAte}.`
              : `O síndico escolhe o valor e o prazo e vê as parcelas. A proposta vale ${VALIDADE_LINK_DIAS} dias, até ${validaAte}.`}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={salvar} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="linkc-valor">Valor inicial (opcional)</Label>
            <MoneyInput
              id="linkc-valor"
              className="sm:max-w-52"
              value={valorCentavos}
              onValueChange={setValorCentavos}
              decimals={0}
              disabled={pending}
              aria-invalid={tentou && valorRuim}
              aria-describedby="linkc-valor-ajuda"
            />
            <p
              id="linkc-valor-ajuda"
              className={cn("text-xs", tentou && valorRuim ? "text-danger-fg" : "text-fg-secondary")}
            >
              {tentou && valorRuim
                ? `Use um valor entre ${dinheiro(limites.minimo)} e ${dinheiro(limites.maximo)}.`
                : valor
                  ? "É o valor com que a página abre. O síndico pode mudar."
                  : `Em branco, a página abre com ${dinheiro(valorNaPagina)}${valorDoLeadCentavos ? ", o valor buscado do lead" : ""}. O síndico pode mudar.`}
            </p>
          </div>

          <div>
            <div
              aria-hidden
              className="grid grid-cols-[5.75rem_5rem_1fr] gap-2 border-b border-line-subtle pb-1.5 text-xs text-fg-secondary sm:grid-cols-[8rem_6.5rem_1fr]"
            >
              <span>Prazo</span>
              <span>Taxa ao mês</span>
              <span className="text-right">Parcela</span>
            </div>
            <ul aria-label="Taxa de cada prazo" className="divide-y divide-line-subtle">
              {linhas.map((l) => {
                const taxaAm = lerTaxa(l.taxa);
                const taxaRuim = tentou && l.oferecido && taxaAm === null;
                return (
                  <li
                    key={l.meses}
                    className="grid grid-cols-[5.75rem_5rem_1fr] items-center gap-2 py-1 sm:grid-cols-[8rem_6.5rem_1fr]"
                  >
                    <Label className={cn("h-full font-normal", !l.oferecido && "text-fg-tertiary")}>
                      <Checkbox
                        checked={l.oferecido}
                        onCheckedChange={(v) => mudar(l.meses, { oferecido: v === true })}
                        disabled={pending}
                      />
                      {l.meses} meses
                    </Label>
                    <div className="relative">
                      <Input
                        id={`linkc-taxa-${l.meses}`}
                        aria-label={`Taxa ao mês em ${l.meses} meses`}
                        aria-invalid={taxaRuim}
                        aria-describedby={taxaRuim ? `linkc-erro-${l.meses}` : undefined}
                        inputMode="decimal"
                        autoComplete="off"
                        className="pr-6 text-right tabular-nums"
                        value={l.taxa}
                        onChange={(e) => {
                          const taxa = e.currentTarget.value.replace(/[^\d.,]/g, "");
                          if (TAXA_EM_DIGITACAO.test(taxa)) mudar(l.meses, { taxa });
                        }}
                        disabled={pending || !l.oferecido}
                      />
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-fg-tertiary"
                      >
                        %
                      </span>
                    </div>
                    {taxaRuim ? (
                      <span id={`linkc-erro-${l.meses}`} className="text-right text-xs text-danger-fg">
                        {Number(l.taxa.replace(",", ".")) > TAXA_MAX_CONDOMINIO_AM
                          ? `Máximo de ${TAXA_MAX_CONDOMINIO_AM}%`
                          : "Informe a taxa"}
                      </span>
                    ) : !l.oferecido ? (
                      <span className="text-right text-xs text-fg-tertiary">Fora da oferta</span>
                    ) : (
                      <span className="text-right text-sm font-medium whitespace-nowrap tabular-nums text-fg-primary">
                        {taxaAm && !valorRuim
                          ? dinheiro(simularPrazo({ valor: valorNaPagina, carencia: 30, unidades: null }, { meses: l.meses, taxaAm }).parcela)
                          : "—"}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {tentou && semPrazo && (
              <p role="alert" className="mt-1.5 text-xs text-danger-fg">
                Deixe pelo menos um prazo marcado.
              </p>
            )}
            <p className="mt-2 text-xs text-fg-secondary">
              {valorRuim
                ? `Use um valor entre ${dinheiro(limites.minimo)} e ${dinheiro(limites.maximo)} para ver as parcelas.`
                : `Parcelas para ${dinheiro(valorNaPagina)}, com a primeira em 30 dias.`}
            </p>
            <p className="text-xs text-fg-secondary">
              Sem IOF: contrato de antecipação de receita condominial.
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {atuais ? `Salvar e renovar por ${VALIDADE_LINK_DIAS} dias` : "Gerar link"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
