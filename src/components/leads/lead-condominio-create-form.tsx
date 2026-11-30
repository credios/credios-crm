/* eslint-disable react-hooks/incompatible-library */
// `watch()` no JSX: mesmo trade-off do lead-create-form.tsx.
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronRight, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { FormFooter } from "@/components/shared/form-footer";
import { Section } from "@/components/shared/section";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  ASSEMBLEIA_STATUS,
  ASSEMBLEIA_STATUS_LABEL,
  FINALIDADES_CONDOMINIO,
  type AssembleiaStatus,
} from "@/lib/condominio/constants";
import { UFS } from "@/lib/constants";
import { isValidCnpj, maskCnpj } from "@/lib/formatters/cpf-cnpj";
import {
  montarPayloadCondominio,
  opcoesQuemAtende,
  QUEM_ATENDE_EU,
  SEM_PARCEIRO,
  type PerfilCriador,
} from "@/lib/leads/novo-lead";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";
import { cn } from "@/lib/utils";

const dinheiro = z.number().int().nonnegative().nullable().optional();

const formSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do condomínio (mínimo de 2 letras)."),
  cnpj: z
    .string()
    .optional()
    .refine((v) => !v || v.trim() === "" || isValidCnpj(v), "CNPJ inválido."),
  administradora: z.string().optional(),
  numUnidades: z.string().optional(),
  cep: z.string().optional(),
  logradouro: z.string().optional(),
  numero: z.string().optional(),
  complemento: z.string().optional(),
  bairro: z.string().optional(),
  cidade: z.string().optional(),
  estado: z.string().optional(),

  sindicoNome: z.string().optional(),
  whatsapp: z.string().trim().min(8, "Informe o WhatsApp do síndico com DDD."),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "E-mail inválido.")
    .optional(),
  sindicoProfissional: z.string().optional(),

  valorCredito: dinheiro,
  finalidade: z.string().optional(),
  finalidadeDetalhes: z.string().optional(),
  prazoDesejadoMeses: z.string().optional(),

  arrecadacaoMensal: dinheiro,
  inadimplenciaPct: z.string().optional(),
  assembleiaStatus: z.string().optional(),

  origem: z.string().default("Manual"),
  parceiroId: z.string().optional(),
  quemAtende: z.string().optional(),
});
type FormValues = z.input<typeof formSchema>;

type Props = {
  currentUser: { id: string; nome: string; perfil: PerfilCriador };
  consultores: { id: string; nome: string }[];
  sources: Array<{ source: string; channel: string; displayName: string; ordem: number }>;
  parceiros: { id: string; nome: string }[];
};

export function LeadCondominioCreateForm({ currentUser, consultores, sources, parceiros }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [maisAberto, setMaisAberto] = useState(false);
  const escolheQuemAtende = currentUser.perfil === "admin" || currentUser.perfil === "gerente";
  const opcoesAtende = opcoesQuemAtende(currentUser.id, currentUser.nome, consultores);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      nome: "",
      whatsapp: "",
      email: "",
      origem: "Manual",
      quemAtende: QUEM_ATENDE_EU,
      valorCredito: null,
      arrecadacaoMensal: null,
    },
  });
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = form;

  // Erro dentro de "Mais dados": abre a seção para a pessoa ver onde é.
  const maisVisivel = maisAberto || Boolean(errors.cnpj || errors.email);

  async function onSubmit(values: FormValues) {
    setServerError(null);
    setPending(true);

    const payload = montarPayloadCondominio(values, {
      perfil: currentUser.perfil,
      userId: currentUser.id,
    });

    let res: Response;
    try {
      res = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      setPending(false);
      const msg = naoFoiPossivel("cadastrar o condomínio", "Verifique a conexão e tente de novo.");
      setServerError(msg);
      toast.error(msg);
      return;
    }
    const json = (await res.json().catch(() => ({}))) as {
      data?: { id?: string };
      error?: string | unknown;
    };
    setPending(false);

    if (!res.ok) {
      const msg = mensagemDeErro(json, "cadastrar o condomínio");
      setServerError(msg);
      toast.error(msg);
      return;
    }

    toast.success("Condomínio cadastrado.");
    const newId = json.data?.id;
    router.push(newId ? `/leads/${newId}` : "/leads");
    router.refresh();
  }

  const origemSelecionada = watch("origem") ?? "Manual";

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      {serverError && (
        <Alert variant="danger" className="mb-4">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <Section title="O essencial" bare>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Campo id="nome" rotulo="Nome do condomínio" obrigatorio erro={errors.nome?.message}>
              <Input
                id="nome"
                className="h-9"
                placeholder="Condomínio Edifício…"
                disabled={pending}
                aria-invalid={Boolean(errors.nome)}
                {...register("nome")}
              />
            </Campo>
          </div>
          <Campo
            id="whatsapp"
            rotulo="WhatsApp do síndico"
            obrigatorio
            erro={errors.whatsapp?.message}
          >
            <Input
              id="whatsapp"
              className="h-9"
              type="tel"
              placeholder="(47) 99999-9999"
              disabled={pending}
              aria-invalid={Boolean(errors.whatsapp)}
              {...register("whatsapp")}
            />
          </Campo>
          <Campo id="valorCredito" rotulo="Valor buscado">
            <MoneyInput
              id="valorCredito"
              className="h-9"
              decimals={0}
              placeholder="300.000"
              value={watch("valorCredito") ?? null}
              onValueChange={(v) => setValue("valorCredito", v)}
              disabled={pending}
            />
          </Campo>
          <Campo rotulo="Finalidade do crédito">
            <SelectSimples
              valor={watch("finalidade")}
              opcoes={FINALIDADES_CONDOMINIO}
              onChange={(v) => setValue("finalidade", v)}
              desabilitado={pending}
            />
          </Campo>
          {escolheQuemAtende && (
            <Campo rotulo="Quem atende">
              <Select
                value={watch("quemAtende") ?? QUEM_ATENDE_EU}
                onValueChange={(v) => setValue("quemAtende", v ?? QUEM_ATENDE_EU)}
                disabled={pending}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue>
                    {(v: unknown) =>
                      opcoesAtende.find((o) => o.valor === v)?.rotulo ?? `Eu (${currentUser.nome})`
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {opcoesAtende.map((o) => (
                    <SelectItem key={o.valor} value={o.valor}>
                      {o.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>
          )}
          <Campo rotulo="Origem">
            <Select
              value={origemSelecionada}
              onValueChange={(v) => setValue("origem", v ?? "Manual")}
              disabled={pending}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue placeholder="Manual">
                  {(v: unknown) =>
                    sources.find((s) => s.source === v)?.displayName ?? String(v ?? "Manual")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {sources.map((s) => (
                  <SelectItem key={s.source} value={s.source}>
                    {s.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          <Campo
            rotulo="Parceiro que indicou (opcional)"
            dica={
              parceiros.length === 0
                ? "Nenhum parceiro habilitado para condomínio ainda."
                : undefined
            }
          >
            <Select
              value={watch("parceiroId") ?? SEM_PARCEIRO}
              onValueChange={(v) => setValue("parceiroId", v ?? SEM_PARCEIRO)}
              disabled={pending}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue>
                  {(v: unknown) =>
                    typeof v === "string" && v && v !== SEM_PARCEIRO
                      ? (parceiros.find((p) => p.id === v)?.nome ?? "Parceiro")
                      : "Nenhum"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_PARCEIRO}>Nenhum</SelectItem>
                {parceiros.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
        </div>
      </Section>

      <div className="mt-6 border-t border-line-subtle pt-4">
        <button
          type="button"
          onClick={() => setMaisAberto((a) => !a)}
          aria-expanded={maisVisivel}
          className="inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap text-fg-primary"
        >
          <ChevronRight
            aria-hidden
            className={cn("size-4 text-fg-tertiary transition-transform", maisVisivel && "rotate-90")}
          />
          Mais dados (opcional)
          {!maisVisivel && (
            <span className="hidden font-normal text-fg-tertiary sm:inline">CNPJ, endereço, síndico, assembleia</span>
          )}
        </button>
      </div>

      {/* Fica montado, só escondido, para não perder o que foi digitado. */}
      <div hidden={!maisVisivel}>
        <Section title="Condomínio" bare className="mt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="cnpj" rotulo="CNPJ" erro={errors.cnpj?.message}>
              <Input
                id="cnpj"
                className="h-9"
                autoComplete="off"
                placeholder="00.000.000/0000-00"
                disabled={pending}
                aria-invalid={Boolean(errors.cnpj)}
                {...register("cnpj", {
                  onChange: (e) =>
                    setValue("cnpj", maskCnpj(e.currentTarget.value), { shouldValidate: true }),
                })}
              />
            </Campo>
            <Campo id="numUnidades" rotulo="Número de unidades">
              <Input
                id="numUnidades"
                className="h-9"
                inputMode="numeric"
                disabled={pending}
                {...register("numUnidades")}
              />
            </Campo>
            <div className="sm:col-span-2">
              <Campo id="administradora" rotulo="Administradora">
                <Input
                  id="administradora"
                  className="h-9"
                  disabled={pending}
                  {...register("administradora")}
                />
              </Campo>
            </div>
            <Campo id="cep" rotulo="CEP">
              <Input
                id="cep"
                className="h-9"
                inputMode="numeric"
                placeholder="00000-000"
                disabled={pending}
                {...register("cep")}
              />
            </Campo>
            <Campo id="bairro" rotulo="Bairro">
              <Input id="bairro" className="h-9" disabled={pending} {...register("bairro")} />
            </Campo>
            <div className="sm:col-span-2">
              <Campo id="logradouro" rotulo="Logradouro">
                <Input
                  id="logradouro"
                  className="h-9"
                  disabled={pending}
                  {...register("logradouro")}
                />
              </Campo>
            </div>
            <Campo id="numero" rotulo="Número">
              <Input id="numero" className="h-9" disabled={pending} {...register("numero")} />
            </Campo>
            <Campo id="complemento" rotulo="Complemento">
              <Input
                id="complemento"
                className="h-9"
                disabled={pending}
                {...register("complemento")}
              />
            </Campo>
            <Campo id="cidade" rotulo="Cidade">
              <Input id="cidade" className="h-9" disabled={pending} {...register("cidade")} />
            </Campo>
            <Campo rotulo="UF">
              <SelectSimples
                valor={watch("estado")}
                opcoes={UFS}
                onChange={(v) => setValue("estado", v)}
                desabilitado={pending}
                placeholder="UF"
              />
            </Campo>
          </div>
        </Section>

        <Section title="Síndico">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="sindicoNome" rotulo="Nome do síndico">
              <Input
                id="sindicoNome"
                className="h-9"
                autoComplete="off"
                disabled={pending}
                {...register("sindicoNome")}
              />
            </Campo>
            <Campo rotulo="Síndico profissional">
              <Select
                value={watch("sindicoProfissional") ?? ""}
                onValueChange={(v) => setValue("sindicoProfissional", v ?? "")}
                disabled={pending}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="Escolha">
                    {(v: unknown) => (v === "true" ? "Sim" : v === "false" ? "Não" : null)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">Sim</SelectItem>
                  <SelectItem value="false">Não</SelectItem>
                </SelectContent>
              </Select>
            </Campo>
            <Campo id="email" rotulo="E-mail do síndico" erro={errors.email?.message}>
              <Input
                id="email"
                className="h-9"
                type="email"
                disabled={pending}
                aria-invalid={Boolean(errors.email)}
                {...register("email")}
              />
            </Campo>
          </div>
        </Section>

        <Section title="Crédito">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="prazoDesejadoMeses" rotulo="Prazo desejado (meses)">
              <Input
                id="prazoDesejadoMeses"
                className="h-9"
                inputMode="numeric"
                disabled={pending}
                {...register("prazoDesejadoMeses")}
              />
            </Campo>
            <div className="sm:col-span-2">
              <Campo id="finalidadeDetalhes" rotulo="Detalhes da finalidade">
                <Textarea
                  id="finalidadeDetalhes"
                  rows={3}
                  maxLength={2000}
                  disabled={pending}
                  placeholder="O que será feito, se já há orçamento, urgência"
                  {...register("finalidadeDetalhes")}
                />
              </Campo>
            </div>
          </div>
        </Section>

        <Section title="Saúde financeira e assembleia">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="arrecadacaoMensal" rotulo="Arrecadação mensal">
              <MoneyInput
                id="arrecadacaoMensal"
                className="h-9"
                decimals={0}
                value={watch("arrecadacaoMensal") ?? null}
                onValueChange={(v) => setValue("arrecadacaoMensal", v)}
                disabled={pending}
              />
            </Campo>
            <Campo id="inadimplenciaPct" rotulo="Inadimplência (%)">
              <Input
                id="inadimplenciaPct"
                className="h-9"
                inputMode="decimal"
                placeholder="0,0"
                disabled={pending}
                {...register("inadimplenciaPct")}
              />
            </Campo>
            <Campo rotulo="Assembleia">
              <Select
                value={watch("assembleiaStatus") ?? ""}
                onValueChange={(v) => setValue("assembleiaStatus", v ?? "")}
                disabled={pending}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="Escolha">
                    {(v: unknown) =>
                      typeof v === "string" && v
                        ? (ASSEMBLEIA_STATUS_LABEL[v as AssembleiaStatus] ?? v)
                        : null
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ASSEMBLEIA_STATUS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {ASSEMBLEIA_STATUS_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>
          </div>
        </Section>
      </div>

      <FormFooter>
        <Button
          type="button"
          variant="outline"
          className="h-9"
          onClick={() => router.back()}
          disabled={pending}
        >
          Cancelar
        </Button>
        <Button type="submit" className="h-9" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          Cadastrar condomínio
        </Button>
      </FormFooter>
    </form>
  );
}

/** Campo de formulário: rótulo em cima, controle, dica ou erro embaixo. */
function Campo({
  id,
  rotulo,
  obrigatorio,
  erro,
  dica,
  children,
}: {
  id?: string;
  rotulo: string;
  obrigatorio?: boolean;
  erro?: string;
  dica?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        <span>
          {rotulo}
          {obrigatorio && <span className="ml-0.5 text-danger-fg">*</span>}
        </span>
      </Label>
      {children}
      {erro ? (
        <p className="text-xs text-danger-fg">{erro}</p>
      ) : dica ? (
        <p className="text-xs text-fg-tertiary">{dica}</p>
      ) : null}
    </div>
  );
}

/** Select de lista de textos (o valor é o próprio rótulo). */
function SelectSimples({
  valor,
  opcoes,
  onChange,
  desabilitado,
  placeholder = "Escolha",
}: {
  valor: string | undefined;
  opcoes: readonly string[];
  onChange: (v: string) => void;
  desabilitado?: boolean;
  placeholder?: string;
}) {
  return (
    <Select value={valor ?? ""} onValueChange={(v) => onChange(v ?? "")} disabled={desabilitado}>
      <SelectTrigger className="h-9 w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {opcoes.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
