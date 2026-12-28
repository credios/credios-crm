"use client";

import { Loader2, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { UFS } from "@/lib/constants";
import { limparDocumento, maskCnpj, maskCpf } from "@/lib/formatters/cpf-cnpj";
import {
  PARCEIRO_SEGMENTO_LABEL,
  PARCEIRO_SEGMENTOS,
  type AtividadeIntermediacao,
  type ParceiroSegmento,
} from "@/lib/parceiros/constants";
import { linkHeloisa } from "@/lib/portal-parceiro/heloisa";
import { PRODUTO_LABEL } from "@/lib/produtos";
import { cn } from "@/lib/utils";
import {
  comNonoDigito,
  conferirCadastro,
  telefoneNacional,
  type CadastroBruto,
  type CampoCadastro,
  type DadosCadastro,
  type ProdutoCadastro,
} from "@/lib/validators/cadastro-parceiro";

import { mascaraTelefone } from "./campos";

// Cadastro de parceiro em etapas curtas. Cada etapa é conferida aqui com a
// mesma função do servidor. Nenhum percentual de comissão nesta página: ela é
// aberta (decisão do owner, 28/12/2026).

const ROTA = "/api/portal-parceiro/cadastro";
const EMAIL_PARCERIAS = "parceiros@credios.com.br";

type CampoTela = CampoCadastro | "aceite";

const ETAPAS: { titulo: string; campos: CampoTela[] }[] = [
  { titulo: "Com o que você quer trabalhar?", campos: ["produtos"] },
  { titulo: "Qual documento vai no contrato?", campos: ["documento"] },
  {
    titulo: "Quem vai ser o parceiro?",
    campos: ["nome", "empresa", "representanteNome", "representanteCpf", "atividadeIntermediacao"],
  },
  { titulo: "Como falamos com você?", campos: ["email", "whatsapp", "cidade", "estado", "segmento"] },
  { titulo: "Está tudo certo?", campos: ["aceite"] },
];
const REVISAO = ETAPAS.length - 1;

const PRODUTOS: { valor: ProdutoCadastro; texto: string }[] = [
  {
    valor: "CGI",
    texto: "O seu cliente usa um imóvel como garantia e compara condições de mais de 30 instituições com um só atendimento.",
  },
  {
    valor: "CONDOMINIO",
    texto: "Crédito da própria Credios, sem garantia e sem aval do síndico. O dinheiro vai direto para a conta do condomínio.",
  },
];

const ATIVIDADES: { valor: AtividadeIntermediacao; texto: string }[] = [
  { valor: "sim", texto: "Sim" },
  { valor: "nao", texto: "Ainda não" },
  { valor: "nao_sei", texto: "Não sei" },
];

type Tela = {
  produtos: ProdutoCadastro[];
  tipo: "cnpj" | "cpf";
  /** Os dois ficam guardados: trocar de opção não apaga o que já foi digitado. */
  cnpj: string;
  cpf: string;
  nome: string;
  empresa: string;
  representanteNome: string;
  representanteCpf: string;
  atividade: AtividadeIntermediacao | "";
  email: string;
  whatsapp: string;
  cidade: string;
  estado: string;
  segmento: string;
};

function telaInicial(link?: LinkDaConversa): Tela {
  const d = link?.dados ?? {};
  const doc = limparDocumento(d.documento);
  const cpf = doc.length === 11 && !/[A-Z]/.test(doc);
  return {
    produtos: d.produtos ?? [],
    tipo: cpf ? "cpf" : "cnpj",
    cnpj: cpf ? "" : maskCnpj(doc),
    cpf: cpf ? maskCpf(doc) : "",
    nome: d.nome ?? "",
    empresa: d.empresa ?? "",
    representanteNome: d.representanteNome ?? d.nome ?? "",
    representanteCpf: maskCpf(d.representanteCpf ?? ""),
    atividade: d.atividadeIntermediacao ?? "",
    email: d.email ?? "",
    whatsapp: mascaraTelefone(comNonoDigito(telefoneNacional(link?.telefone) ?? "")),
    cidade: d.cidade ?? "",
    estado: (d.estado ?? "").toUpperCase(),
    segmento: d.segmento ?? "",
  };
}

/** O que vai para o servidor: só os campos do caminho escolhido (CNPJ ou CPF). */
function corpo(f: Tela): CadastroBruto {
  const pj = f.tipo === "cnpj";
  return {
    produtos: f.produtos,
    documento: pj ? f.cnpj : f.cpf,
    nome: pj ? f.representanteNome : f.nome,
    empresa: pj ? f.empresa : null,
    representanteNome: pj ? f.representanteNome : null,
    representanteCpf: pj ? f.representanteCpf : null,
    atividadeIntermediacao: pj ? f.atividade || null : null,
    email: f.email,
    whatsapp: f.whatsapp,
    cidade: f.cidade || null,
    estado: f.estado || null,
    segmento: f.segmento || null,
  };
}

function conferir(f: Tela): Partial<Record<CampoTela, string>> {
  const erros: Partial<Record<CampoTela, string>> = { ...conferirCadastro(corpo(f)).erros };
  const digitado = limparDocumento(f.tipo === "cnpj" ? f.cnpj : f.cpf);
  if (!digitado) erros.documento = f.tipo === "cnpj" ? "Informe o CNPJ." : "Informe o seu CPF.";
  else if (f.tipo === "cnpj" && digitado.length !== 14) {
    erros.documento = "O CNPJ tem 14 posições. Se você ainda não tem, marque a outra opção.";
  } else if (f.tipo === "cpf" && digitado.length !== 11) {
    erros.documento = "O CPF tem 11 números.";
  }
  return erros;
}

const etapaDoCampo = (campo: string) => ETAPAS.findIndex((e) => (e.campos as string[]).includes(campo));

function Campo({
  id,
  rotulo,
  erro,
  dica,
  children,
}: {
  id: string;
  rotulo: string;
  erro?: string;
  dica?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5" data-erro={erro ? "true" : undefined}>
      <Label htmlFor={id}>{rotulo}</Label>
      {children}
      <TextoDoCampo id={id} erro={erro} dica={dica} />
    </div>
  );
}

function TextoDoCampo({ id, erro, dica }: { id: string; erro?: string; dica?: string }) {
  if (erro) {
    return (
      <p id={`${id}-texto`} className="text-xs text-destructive">
        {erro}
      </p>
    );
  }
  return dica ? (
    <p id={`${id}-texto`} className="text-xs text-muted-foreground">
      {dica}
    </p>
  ) : null;
}

const CARTAO =
  "flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm leading-snug transition-colors hover:bg-muted/50 has-data-checked:border-primary";

export type LinkDaConversa = {
  token: string;
  telefone: string;
  dados: Partial<DadosCadastro>;
};

export function CadastroForm({
  link,
  linkVencido = false,
  comHeloisa = false,
}: {
  link?: LinkDaConversa;
  linkVencido?: boolean;
  /** A Heloísa atende parceiros: a tela final leva para a conversa com ela. */
  comHeloisa?: boolean;
}) {
  const [f, setF] = useState<Tela>(() => telaInicial(link));
  const [etapa, setEtapa] = useState(0);
  const [jaRevisou, setJaRevisou] = useState(false);
  const [aceite, setAceite] = useState(false);
  const [assunto, setAssunto] = useState("");
  const [erros, setErros] = useState<Partial<Record<CampoTela, string>>>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [enviado, setEnviado] = useState(false);
  // Sobe a cada conferência recusada: leva o foco ao primeiro erro.
  const [recusa, setRecusa] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const chegou = useRef(false);

  // O "voltar" do celular volta uma etapa, em vez de sair e perder tudo.
  useEffect(() => {
    const aoVoltar = (e: PopStateEvent) => {
      setErros({});
      setErroGeral(null);
      setEtapa(Math.min(Number((e.state as { etapaCadastro?: number } | null)?.etapaCadastro) || 0, REVISAO));
    };
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
  }, []);

  // Etapa nova: o foco vai para o título, para o leitor de tela anunciar.
  useEffect(() => {
    if (!chegou.current) {
      chegou.current = true;
      return;
    }
    tituloRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [etapa, enviado]);

  useEffect(() => {
    if (recusa === 0) return;
    const alvo =
      formRef.current?.querySelector<HTMLElement>('[data-erro="true"]') ??
      formRef.current?.querySelector<HTMLElement>("[data-erro-geral]");
    alvo?.scrollIntoView({ block: "center" });
    const controle = alvo?.querySelector<HTMLElement>(
      'input:not([aria-hidden="true"]), button, [role="checkbox"], [role="radio"]',
    );
    (controle ?? alvo)?.focus({ preventScroll: true });
  }, [recusa]);

  const pj = f.tipo === "cnpj";
  const mudar = <K extends keyof Tela>(campo: K, valor: Tela[K]) => {
    setF((p) => ({ ...p, [campo]: valor }));
    // Mexeu no campo, a marca de erro dele sai.
    const marcado = campo === "cnpj" || campo === "cpf" ? "documento" : campo;
    setErros((p) => ({ ...p, [marcado]: undefined }));
  };

  /** Atributos de acessibilidade do controle: inválido e descrito pelo texto abaixo dele. */
  const aria = (id: string, campo: CampoTela, temDica = false) => ({
    "aria-invalid": erros[campo] ? (true as const) : undefined,
    "aria-describedby": erros[campo] || temDica ? `${id}-texto` : undefined,
  });

  function irPara(n: number) {
    setErros({});
    setErroGeral(null);
    if (n === etapa) return;
    window.history.pushState({ etapaCadastro: n }, "");
    setEtapa(n);
  }

  function recusar(novos: Partial<Record<CampoTela, string>>, geral: string | null = null) {
    setErros(novos);
    setErroGeral(geral);
    setRecusa((r) => r + 1);
  }

  function continuar() {
    const todos = conferir(f);
    const daqui = Object.fromEntries(Object.entries(todos).filter(([campo]) => etapaDoCampo(campo) === etapa));
    if (Object.keys(daqui).length > 0) return recusar(daqui);
    if (!jaRevisou && etapa + 1 === REVISAO) setJaRevisou(true);
    if (!jaRevisou) return irPara(etapa + 1);
    // Voltou da revisão para corrigir: retorna a ela, ou para onde ainda falta algo.
    const falta = Object.keys(todos).map(etapaDoCampo).filter((n) => n >= 0);
    irPara(falta.length ? Math.min(...falta) : REVISAO);
  }

  async function enviar() {
    if (!aceite) return recusar({ aceite: "Marque esta autorização para enviar o cadastro." });
    setErros({});
    setErroGeral(null);
    setPending(true);
    try {
      const res = await fetch(ROTA, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...corpo(f), aceite: true, assunto, link: link?.token ?? null }),
      });
      if (res.ok) {
        setEnviado(true);
        return;
      }
      const json = (await res.json().catch(() => ({}))) as { error?: string; campos?: Record<string, string> };
      const geral = json.error ?? "Não conseguimos concluir agora. Tente de novo em instantes.";
      const primeira = Math.min(
        ...Object.keys(json.campos ?? {}).map(etapaDoCampo).filter((n) => n >= 0),
        ETAPAS.length,
      );
      if (primeira < REVISAO) irPara(primeira);
      recusar(json.campos ?? {}, geral);
    } catch {
      recusar({}, "Falha de conexão. Confira a internet e tente de novo. O que você digitou continua aqui.");
    } finally {
      setPending(false);
    }
  }

  function aoEnviar(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (etapa === REVISAO) void enviar();
    else continuar();
  }

  if (enviado) {
    return (
      <div className="space-y-4">
        <h1 ref={tituloRef} tabIndex={-1} className="text-lg font-semibold outline-none">
          {comHeloisa ? "Cadastro recebido. Agora chame a Heloísa" : "Enviamos um e-mail com o próximo passo"}
        </h1>
        {comHeloisa && (
          <>
            <p className="text-sm">
              Ela é a assistente virtual da Credios. Tira as suas dúvidas sobre a parceria e ajuda você até a assinatura
              do contrato.
            </p>
            <div className="space-y-2">
              <a
                href={linkHeloisa("cadastro")}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants(), "h-11 w-full")}
              >
                <MessageCircle aria-hidden="true" />
                Chamar a Heloísa no WhatsApp
              </a>
              <p className="text-xs text-muted-foreground">
                A mensagem já vai escrita. Use o mesmo número que você informou no cadastro.
              </p>
            </div>
            <h2 className="pt-2 text-sm font-semibold">Também enviamos um e-mail com o próximo passo</h2>
          </>
        )}
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>Abra o e-mail e crie a sua senha do portal.</li>
          <li>Leia o contrato de parceria e assine pelo próprio portal, com um código enviado ao seu e-mail.</li>
          <li>Pronto. Você já pode indicar clientes e acompanhar tudo por lá.</li>
        </ol>
        <p className="text-sm text-muted-foreground">
          Não chegou em alguns minutos? Olhe a caixa de spam ou escreva para{" "}
          <a href={`mailto:${EMAIL_PARCERIAS}`} className="text-primary hover:underline">
            {EMAIL_PARCERIAS}
          </a>
          .
        </p>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={aoEnviar} className="space-y-5" noValidate>
      <div className="space-y-3">
        <h1 className="text-sm text-muted-foreground">Cadastro de parceiro</h1>
        <div className="flex gap-1" aria-hidden="true">
          {ETAPAS.map((e, i) => (
            <span key={e.titulo} className={cn("h-1 flex-1 rounded-full", i <= etapa ? "bg-primary" : "bg-muted")} />
          ))}
        </div>
        <h2 ref={tituloRef} tabIndex={-1} className="text-lg font-semibold outline-none">
          <span className="sr-only">{`Etapa ${etapa + 1} de ${ETAPAS.length}. `}</span>
          {ETAPAS[etapa]!.titulo}
        </h2>
      </div>

      {linkVencido && etapa === 0 && (
        <Alert>
          <AlertDescription>
            O link que você abriu não vale mais. Se ainda não enviou o cadastro, pode preencher aqui.
          </AlertDescription>
        </Alert>
      )}
      {erroGeral && (
        <Alert variant="danger" data-erro-geral="" tabIndex={-1}>
          <AlertDescription>{erroGeral}</AlertDescription>
        </Alert>
      )}

      {/* Campo-isca: fora da tela, do teclado e do leitor. Só robô preenche. */}
      <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
        <label htmlFor="cad-assunto">Assunto</label>
        <input
          id="cad-assunto"
          name="assunto"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={assunto}
          onChange={(e) => setAssunto(e.target.value)}
        />
      </div>

      {etapa === 0 && (
        <fieldset
          className="space-y-3"
          data-erro={erros.produtos ? "true" : undefined}
          aria-describedby="cad-produtos-texto"
        >
          <legend className="sr-only">Produtos</legend>
          {PRODUTOS.map((p) => (
            <label key={p.valor} className={CARTAO}>
              <Checkbox
                aria-labelledby={`cad-${p.valor}-nome`}
                aria-describedby={`cad-${p.valor}-sobre${erros.produtos ? " cad-produtos-texto" : ""}`}
                aria-invalid={erros.produtos ? true : undefined}
                checked={f.produtos.includes(p.valor)}
                onCheckedChange={(v) =>
                  mudar(
                    "produtos",
                    PRODUTOS.map((x) => x.valor).filter((x) => (x === p.valor ? v === true : f.produtos.includes(x))),
                  )
                }
                className="mt-0.5"
              />
              <span className="space-y-1">
                <span id={`cad-${p.valor}-nome`} className="block font-medium">
                  {PRODUTO_LABEL[p.valor]}
                </span>
                <span id={`cad-${p.valor}-sobre`} className="block text-muted-foreground">
                  {p.texto}
                </span>
              </span>
            </label>
          ))}
          <TextoDoCampo id="cad-produtos" erro={erros.produtos} dica="Pode marcar os dois." />
        </fieldset>
      )}

      {etapa === 1 && (
        <div className="space-y-4">
          <RadioGroup
            aria-label="Documento"
            value={f.tipo}
            onValueChange={(v) => {
              setErros({});
              mudar("tipo", v === "cpf" ? "cpf" : "cnpj");
            }}
          >
            <label className={CARTAO}>
              <RadioGroupItem value="cnpj" aria-labelledby="cad-tem" aria-describedby="cad-tem-sobre" className="mt-0.5" />
              <span className="space-y-1">
                <span id="cad-tem" className="block font-medium">Tenho CNPJ</span>
                <span id="cad-tem-sobre" className="block text-muted-foreground">
                  Preferimos CNPJ de prestação de serviço, com a atividade de intermediação.
                </span>
              </span>
            </label>
            <label className={CARTAO}>
              <RadioGroupItem value="cpf" aria-labelledby="cad-sem" className="mt-0.5" />
              <span id="cad-sem" className="font-medium">Ainda não tenho CNPJ</span>
            </label>
          </RadioGroup>
          {pj ? (
            <Campo id="cad-cnpj" rotulo="CNPJ" erro={erros.documento}>
              <Input
                id="cad-cnpj"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="00.000.000/0000-00"
                value={f.cnpj}
                onChange={(e) => mudar("cnpj", maskCnpj(e.target.value))}
                {...aria("cad-cnpj", "documento")}
              />
            </Campo>
          ) : (
            <>
              <Alert>
                <AlertDescription>
                  Você pode começar com o CPF. Se o volume de operações se tornar considerável, vamos pedir um CNPJ
                  para a emissão da nota fiscal.
                </AlertDescription>
              </Alert>
              <Campo id="cad-cpf" rotulo="CPF" erro={erros.documento}>
                <Input
                  id="cad-cpf"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="000.000.000-00"
                  value={f.cpf}
                  onChange={(e) => mudar("cpf", maskCpf(e.target.value))}
                  {...aria("cad-cpf", "documento")}
                />
              </Campo>
            </>
          )}
        </div>
      )}

      {etapa === 2 && !pj && (
        <Campo id="cad-nome" rotulo="Nome completo" erro={erros.nome} dica="Como está no seu documento. Ele vai para o contrato.">
          <Input
            id="cad-nome"
            autoComplete="name"
            maxLength={160}
            value={f.nome}
            onChange={(e) => mudar("nome", e.target.value)}
            {...aria("cad-nome", "nome", true)}
          />
        </Campo>
      )}
      {etapa === 2 && pj && (
        <div className="space-y-4">
          <Campo id="cad-empresa" rotulo="Razão social" erro={erros.empresa} dica="Como está no cartão do CNPJ.">
            <Input
              id="cad-empresa"
              autoComplete="organization"
              maxLength={160}
              value={f.empresa}
              onChange={(e) => mudar("empresa", e.target.value)}
              {...aria("cad-empresa", "empresa", true)}
            />
          </Campo>
          <Campo id="cad-rep" rotulo="Nome completo de quem assina" erro={erros.representanteNome}>
            <Input
              id="cad-rep"
              autoComplete="name"
              maxLength={160}
              value={f.representanteNome}
              onChange={(e) => mudar("representanteNome", e.target.value)}
              {...aria("cad-rep", "representanteNome")}
            />
          </Campo>
          <Campo id="cad-rep-cpf" rotulo="CPF de quem assina" erro={erros.representanteCpf}>
            <Input
              id="cad-rep-cpf"
              inputMode="numeric"
              autoComplete="off"
              placeholder="000.000.000-00"
              value={f.representanteCpf}
              onChange={(e) => mudar("representanteCpf", maskCpf(e.target.value))}
              {...aria("cad-rep-cpf", "representanteCpf")}
            />
          </Campo>
          <div className="space-y-2">
            <p id="cad-atividade" className="text-sm font-medium">
              O CNPJ já tem a atividade de intermediação?
            </p>
            <RadioGroup
              aria-labelledby="cad-atividade"
              aria-describedby="cad-atividade-texto"
              value={f.atividade}
              onValueChange={(v) => mudar("atividade", v as AtividadeIntermediacao)}
              className="grid-cols-3"
            >
              {ATIVIDADES.map((a) => (
                <label key={a.valor} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <RadioGroupItem value={a.valor} aria-labelledby={`cad-atividade-${a.valor}`} />
                  <span id={`cad-atividade-${a.valor}`}>{a.texto}</span>
                </label>
              ))}
            </RadioGroup>
            <TextoDoCampo id="cad-atividade" dica="A resposta não impede o cadastro." />
          </div>
        </div>
      )}

      {etapa === 3 && (
        <div className="space-y-4">
          <Campo id="cad-email" rotulo="E-mail" erro={erros.email} dica="É por ele que você cria a senha e assina o contrato.">
            <Input
              id="cad-email"
              type="email"
              autoComplete="email"
              maxLength={160}
              value={f.email}
              onChange={(e) => mudar("email", e.target.value)}
              {...aria("cad-email", "email", true)}
            />
          </Campo>
          <Campo
            id="cad-whatsapp"
            rotulo="WhatsApp"
            erro={erros.whatsapp}
            dica={link ? "É o número da sua conversa com a Credios." : undefined}
          >
            <Input
              id="cad-whatsapp"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="(00) 00000-0000"
              readOnly={!!link}
              className={link ? "bg-muted" : undefined}
              value={f.whatsapp}
              onChange={(e) => mudar("whatsapp", mascaraTelefone(telefoneNacional(e.target.value) ?? e.target.value))}
              {...aria("cad-whatsapp", "whatsapp", !!link)}
            />
          </Campo>
          <Campo id="cad-cidade" rotulo="Cidade (opcional)" erro={erros.cidade}>
            <Input
              id="cad-cidade"
              autoComplete="address-level2"
              maxLength={120}
              value={f.cidade}
              onChange={(e) => mudar("cidade", e.target.value)}
              {...aria("cad-cidade", "cidade")}
            />
          </Campo>
          <Campo id="cad-uf" rotulo="UF (opcional)" erro={erros.estado}>
            <Select value={f.estado} onValueChange={(v) => mudar("estado", v ?? "")}>
              <SelectTrigger id="cad-uf" className="w-full" {...aria("cad-uf", "estado")}>
                <SelectValue placeholder="Selecione" />
              </SelectTrigger>
              <SelectContent>
                {UFS.map((u) => (
                  <SelectItem key={u} value={u}>
                    {u}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          <Campo id="cad-area" rotulo="Área de atuação (opcional)" erro={erros.segmento}>
            <Select value={f.segmento} onValueChange={(v) => mudar("segmento", v ?? "")}>
              <SelectTrigger id="cad-area" className="w-full" {...aria("cad-area", "segmento")}>
                <SelectValue placeholder="Selecione">
                  {(v: unknown) => PARCEIRO_SEGMENTO_LABEL[v as ParceiroSegmento] ?? "Selecione"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {PARCEIRO_SEGMENTOS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {PARCEIRO_SEGMENTO_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
        </div>
      )}

      {etapa === REVISAO && (
        <div className="space-y-4">
          <Resumo
            titulo="Produtos"
            aoCorrigir={() => irPara(0)}
            linhas={f.produtos.map((p) => [null, PRODUTO_LABEL[p]])}
          />
          <Resumo
            titulo="Documento"
            aoCorrigir={() => irPara(1)}
            linhas={[pj ? ["CNPJ", f.cnpj] : ["CPF", f.cpf]]}
          />
          <Resumo
            titulo={pj ? "Empresa" : "Você"}
            aoCorrigir={() => irPara(2)}
            linhas={
              pj
                ? [
                    ["Razão social", f.empresa],
                    ["Quem assina", f.representanteNome],
                    ["CPF de quem assina", f.representanteCpf],
                    ["Atividade de intermediação", ATIVIDADES.find((a) => a.valor === f.atividade)?.texto ?? ""],
                  ]
                : [["Nome", f.nome]]
            }
          />
          <Resumo
            titulo="Contato"
            aoCorrigir={() => irPara(3)}
            linhas={[
              ["E-mail", f.email],
              ["WhatsApp", f.whatsapp],
              ["Cidade", [f.cidade, f.estado].filter(Boolean).join("/")],
              ["Área de atuação", PARCEIRO_SEGMENTO_LABEL[f.segmento as ParceiroSegmento] ?? ""],
            ]}
          />
          <div className="space-y-1.5" data-erro={erros.aceite ? "true" : undefined}>
            <label className="flex cursor-pointer items-start gap-2 text-sm leading-snug">
              <Checkbox
                aria-labelledby="cad-aceite-rotulo"
                {...aria("cad-aceite", "aceite")}
                checked={aceite}
                onCheckedChange={(v) => {
                  setAceite(v === true);
                  setErros((p) => ({ ...p, aceite: undefined }));
                }}
                disabled={pending}
                className="mt-0.5"
              />
              <span id="cad-aceite-rotulo">
                Autorizo a Credios a usar estes dados para o meu cadastro de parceiro e para falar comigo, conforme o{" "}
                <Link href="/portal-parceiro/privacidade" target="_blank" className="text-primary hover:underline">
                  aviso de privacidade
                </Link>
                .
              </span>
            </label>
            <TextoDoCampo id="cad-aceite" erro={erros.aceite} />
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Button type="submit" className="h-11 w-full" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {etapa === REVISAO ? "Enviar cadastro" : jaRevisou ? "Salvar e voltar à revisão" : "Continuar"}
        </Button>
        {etapa > 0 ? (
          <Button
            type="button"
            variant="ghost"
            className="h-11 w-full"
            disabled={pending}
            onClick={() => window.history.back()}
          >
            Voltar
          </Button>
        ) : (
          <p className="text-center text-sm">
            <Link
              href="/portal-parceiro/entrar"
              className="inline-flex min-h-11 items-center text-primary hover:underline"
            >
              Já sou parceiro e quero entrar
            </Link>
          </p>
        )}
      </div>
    </form>
  );
}

function Resumo({
  titulo,
  linhas,
  aoCorrigir,
}: {
  titulo: string;
  linhas: [rotulo: string | null, valor: string][];
  aoCorrigir: () => void;
}) {
  const preenchidas = linhas.filter(([, valor]) => valor);
  return (
    <section className="border-b pb-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{titulo}</h3>
        <Button
          type="button"
          variant="link"
          className="h-11 px-0"
          aria-label={`Corrigir ${titulo.toLowerCase()}`}
          onClick={aoCorrigir}
        >
          Corrigir
        </Button>
      </div>
      <dl className="space-y-1 text-sm">
        {preenchidas.map(([rotulo, valor]) => (
          <div key={rotulo ?? valor}>
            <dt className={rotulo ? "text-xs text-muted-foreground" : "sr-only"}>{rotulo ?? titulo}</dt>
            <dd className="break-words">{valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
