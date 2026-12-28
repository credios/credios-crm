"use client";

import { FileSignature, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { maskCpf, maskCpfCnpj } from "@/lib/formatters/cpf-cnpj";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";
import type { ProdutoContrato } from "@/lib/portal-parceiro/contrato/modelo";

import {
  descricaoDaTabela,
  escolhaInicial,
  mudancaDeComissao,
  parametroDaPrevia,
  percentuaisDaEmissao,
  type EscolhaComissao,
  type Escolhas,
} from "./comissao-tela";

// "Emitir contrato" (plano de 04/12/2026, 4.5): marca CGI, condomínio ou os
// dois; o texto se monta sozinho. Os dados que faltam aparecem aqui mesmo.
// A comissão é a tabela da Credios ou um percentual combinado, que só o admin
// define. Envia convite + contrato num e-mail só para quem ainda não tem login.

/** A comissão de um produto, como a tela pode mostrar. */
export type ComissaoNaEmissao = {
  /** Há percentual combinado no cadastro (sem ele, vale a tabela). */
  combinado: boolean;
  /** O percentual combinado. Só o admin recebe; para os demais, sempre null. */
  bps: number | null;
  /** O que o contrato assinado hoje paga ("3%"). Só o admin recebe. */
  contratoAtual: string | null;
};

export type EmitirContratoParceiro = {
  id: string;
  nome: string;
  email: string | null;
  cpfCnpj: string | null;
  empresa: string | null;
  representanteNome: string | null;
  representanteCpf: string | null;
  produtosHabilitados: string[];
  produtosContratados: string[];
  comissoes: Record<ProdutoContrato, ComissaoNaEmissao>;
  /** Já tem acesso ao portal: e-mail e documento travam para quem não é admin. */
  temAcessoPortal: boolean;
};

const PRODUTOS = [
  { id: "CGI", rotulo: "Crédito com garantia de imóvel (CGI)" },
  { id: "CONDOMINIO", rotulo: "Crédito para condomínio" },
] as const;

const soDocumento = (v: string | null) => (v ?? "").replace(/[^0-9A-Za-z]/g, "");

export function ParceiroEmitirContrato({
  parceiro,
  admin,
  rotulo = "Emitir contrato",
  variant = "outline",
}: {
  parceiro: EmitirContratoParceiro;
  /** Admin escolhe a comissão e muda a identidade depois do convite. */
  admin: boolean;
  rotulo?: string;
  variant?: "outline" | "default";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <FileSignature className="size-4" /> {rotulo}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl">
          {open && (
            <Formulario parceiro={parceiro} admin={admin} onFechar={() => setOpen(false)} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Formulario({
  parceiro: p,
  admin,
  onFechar,
}: {
  parceiro: EmitirContratoParceiro;
  admin: boolean;
  onFechar: () => void;
}) {
  const router = useRouter();
  const inicial = p.produtosHabilitados.filter((x) => x === "CGI" || x === "CONDOMINIO");
  const [produtos, setProdutos] = useState<string[]>(inicial.length ? inicial : ["CGI"]);
  const [escolhas, setEscolhas] = useState<Escolhas>({
    CGI: escolhaInicial(p.comissoes.CGI.bps),
    CONDOMINIO: escolhaInicial(p.comissoes.CONDOMINIO.bps),
  });
  const [email, setEmail] = useState(p.email ?? "");
  const [doc, setDoc] = useState(maskCpfCnpj(p.cpfCnpj ?? ""));
  const [empresa, setEmpresa] = useState(p.empresa ?? "");
  const [repNome, setRepNome] = useState(p.representanteNome ?? "");
  const [repCpf, setRepCpf] = useState(maskCpf(p.representanteCpf ?? ""));
  const [previa, setPrevia] = useState<string | null>(null);
  const [carregandoPrevia, setCarregandoPrevia] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const travado = p.temAcessoPortal && !admin;
  const pj = soDocumento(doc).length === 14;
  // Quem não é admin não escolhe: a prévia e a emissão usam o que está no cadastro.
  const previaCgi = admin ? parametroDaPrevia(escolhas.CGI) : undefined;
  const previaCond = admin ? parametroDaPrevia(escolhas.CONDOMINIO) : undefined;

  // Prévia do texto, refeita (com pequeno atraso) a cada mudança.
  useEffect(() => {
    if (produtos.length === 0) return;
    const t = setTimeout(async () => {
      setCarregandoPrevia(true);
      const q = new URLSearchParams({ produtos: produtos.join(",") });
      if (previaCgi) q.set("cgi", previaCgi);
      if (previaCond) q.set("cond", previaCond);
      if (soDocumento(doc)) q.set("doc", soDocumento(doc));
      if (email) q.set("email", email);
      if (empresa) q.set("empresa", empresa);
      if (repNome) q.set("repNome", repNome);
      if (repCpf) q.set("repCpf", repCpf.replace(/\D/g, ""));
      try {
        const res = await fetch(`/api/parceiros/${p.id}/contratos/previa?${q}`);
        const json = (await res.json().catch(() => ({}))) as { html?: string };
        setPrevia(json.html ?? null);
      } catch {
        setPrevia(null);
      }
      setCarregandoPrevia(false);
    }, 400);
    return () => clearTimeout(t);
  }, [p.id, produtos, previaCgi, previaCond, doc, email, empresa, repNome, repCpf]);

  const falta: string[] = [];
  if (!email.trim()) falta.push("e-mail");
  if (![11, 14].includes(soDocumento(doc).length)) falta.push("CPF ou CNPJ");
  if (pj && !empresa.trim()) falta.push("razão social");
  if (pj && !repNome.trim()) falta.push("quem assina pela empresa");
  if (pj && repCpf.replace(/\D/g, "").length !== 11) falta.push("CPF de quem assina");

  const novoProduto = produtos.some((x) => !p.produtosContratados.includes(x));
  const temContrato = p.produtosContratados.length > 0;

  function alternar(id: string, marcado: boolean) {
    setProdutos((atual) =>
      marcado ? [...new Set([...atual, id])] : atual.filter((x) => x !== id),
    );
  }

  async function emitir() {
    setErro(null);
    if (produtos.length === 0) return setErro("Marque pelo menos um produto.");
    if (falta.length > 0) return setErro(`Falta preencher: ${falta.join(", ")}.`);
    const percentuais = percentuaisDaEmissao(produtos, escolhas);
    if (admin && percentuais.invalido) {
      return setErro("Informe o percentual combinado, entre 0 e 100, ou escolha a tabela da Credios.");
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/parceiros/${p.id}/contratos`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          produtos,
          // Tabela vai como null; quem não é admin não manda percentual.
          ...(admin && !percentuais.invalido ? percentuais.corpo : {}),
          dados: travado
            ? undefined
            : {
                email: email.trim() || null,
                cpfCnpj: soDocumento(doc) || null,
                empresa: empresa.trim() || null,
                representanteNome: pj ? repNome.trim() || null : null,
                representanteCpf: pj ? repCpf.replace(/\D/g, "") || null : null,
              },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        avisado?: "convite" | "novo_contrato" | "nenhum";
      };
      if (!res.ok) {
        setErro(mensagemDeErro(json, "emitir o contrato"));
        setBusy(false);
        return;
      }
      toast.success(
        json.avisado === "convite"
          ? "Contrato emitido. O parceiro recebeu o convite do portal com o contrato."
          : json.avisado === "novo_contrato"
            ? "Contrato emitido. O parceiro recebeu um e-mail para assinar."
            : "Contrato emitido. O e-mail ao parceiro não saiu. Avise por WhatsApp.",
      );
      onFechar();
      router.refresh();
    } catch {
      setErro(naoFoiPossivel("emitir o contrato", "Verifique a conexão e tente de novo."));
    }
    setBusy(false);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Emitir contrato: {p.nome}</DialogTitle>
        <DialogDescription>
          Marque o que o parceiro vai indicar. O contrato traz só as cláusulas desses produtos.
          {temContrato
            ? " Ele substitui o atual depois de assinado; até lá, o atual continua valendo."
            : ""}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-4">
          {erro && (
            <Alert variant="danger">
              <AlertDescription>{erro}</AlertDescription>
            </Alert>
          )}

          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Produtos</legend>
            {PRODUTOS.map((x) => {
              const coberto = p.produtosContratados.includes(x.id);
              const marcado = produtos.includes(x.id);
              return (
                <div key={x.id} className="rounded-lg border border-line-subtle p-3">
                  <label className="flex cursor-pointer items-start gap-2 text-sm">
                    <Checkbox
                      checked={marcado}
                      onCheckedChange={(v) => alternar(x.id, v === true)}
                      disabled={busy}
                      className="mt-0.5"
                      aria-label={x.rotulo}
                    />
                    <span className="flex-1">
                      {x.rotulo}
                      {coberto && (
                        <span className="ml-1 text-xs text-fg-secondary">· já no contrato</span>
                      )}
                    </span>
                  </label>
                  {marcado && (
                    <Comissao
                      produto={x.id}
                      comissao={p.comissoes[x.id]}
                      escolha={escolhas[x.id]}
                      admin={admin}
                      disabled={busy}
                      onMudar={(e) => setEscolhas((atual) => ({ ...atual, [x.id]: e }))}
                    />
                  )}
                </div>
              );
            })}
          </fieldset>

          <fieldset className="space-y-2.5">
            <legend className="mb-1 text-sm font-medium">Dados do contrato</legend>
            {travado && (
              <p className="text-xs text-fg-secondary">
                O parceiro já tem acesso ao portal: e-mail, documento e representante só o
                administrador altera.
              </p>
            )}
            <Campo id="em-email" rotulo="E-mail (login do portal)" falta={!email.trim()}>
              <Input
                id="em-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={travado || busy}
              />
            </Campo>
            <Campo id="em-doc" rotulo="CPF ou CNPJ" falta={![11, 14].includes(soDocumento(doc).length)}>
              <Input
                id="em-doc"
                value={doc}
                onChange={(e) => setDoc(maskCpfCnpj(e.target.value))}
                disabled={travado || busy}
              />
            </Campo>
            {pj && (
              <>
                <Campo id="em-empresa" rotulo="Razão social" falta={!empresa.trim()}>
                  <Input
                    id="em-empresa"
                    value={empresa}
                    onChange={(e) => setEmpresa(e.target.value)}
                    disabled={travado || busy}
                  />
                </Campo>
                <Campo id="em-rep" rotulo="Quem assina pela empresa" falta={!repNome.trim()}>
                  <Input
                    id="em-rep"
                    value={repNome}
                    onChange={(e) => setRepNome(e.target.value)}
                    disabled={travado || busy}
                  />
                </Campo>
                <Campo
                  id="em-repcpf"
                  rotulo="CPF de quem assina"
                  falta={repCpf.replace(/\D/g, "").length !== 11}
                >
                  <Input
                    id="em-repcpf"
                    inputMode="numeric"
                    value={repCpf}
                    onChange={(e) => setRepCpf(maskCpf(e.target.value))}
                    disabled={travado || busy}
                  />
                </Campo>
              </>
            )}
          </fieldset>
        </div>

        <div className="min-w-0">
          <p className="mb-1.5 text-sm font-medium">
            Prévia do contrato
            {carregandoPrevia && <Loader2 className="ml-2 inline size-3.5 animate-spin" />}
          </p>
          <div
            className="max-h-[55vh] overflow-y-auto rounded-lg border border-line-subtle bg-sunken p-4 text-xs leading-relaxed [&_h1]:mb-3 [&_h1]:text-sm [&_h1]:font-semibold [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:font-semibold [&_p]:mb-2"
            // Texto gerado pelo próprio sistema; dados do parceiro escapados (mescla.ts).
            dangerouslySetInnerHTML={{
              __html:
                produtos.length > 0 && previa
                  ? previa
                  : "<p>Marque um produto para ver o contrato.</p>",
            }}
          />
        </div>
      </div>

      <DialogFooter className="sm:items-center sm:justify-between">
        <p className="text-xs text-fg-secondary">
          {novoProduto || !temContrato
            ? "O parceiro recebe por e-mail o link para ler e assinar no portal."
            : "Nova versão com os mesmos produtos: use para mudar a comissão ou corrigir dados."}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onFechar} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void emitir()} disabled={busy || produtos.length === 0}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            Emitir e enviar
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}

/** Tabela da Credios ou percentual combinado. Quem não é admin só vê qual vale. */
function Comissao({
  produto,
  comissao,
  escolha,
  admin,
  disabled,
  onMudar,
}: {
  produto: ProdutoContrato;
  comissao: ComissaoNaEmissao;
  escolha: EscolhaComissao;
  admin: boolean;
  disabled: boolean;
  onMudar: (e: EscolhaComissao) => void;
}) {
  const tabela = descricaoDaTabela(produto);
  if (!admin) {
    return (
      <p className="mt-2 pl-6 text-xs text-fg-secondary">
        {comissao.combinado
          ? "Comissão: percentual combinado com o administrador."
          : `Comissão pela tabela da Credios: ${tabela}.`}
      </p>
    );
  }
  const mudanca = mudancaDeComissao(produto, comissao.contratoAtual, escolha);
  const comTabela = mudancaDeComissao(produto, comissao.contratoAtual, { ...escolha, modo: "tabela" });
  return (
    <div className="mt-3 space-y-2 pl-6">
      <RadioGroup
        value={escolha.modo}
        onValueChange={(v) => onMudar({ ...escolha, modo: v as EscolhaComissao["modo"] })}
        disabled={disabled}
        aria-label="Comissão"
        className="gap-2.5"
      >
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <RadioGroupItem value="tabela" className="mt-0.5" />
          <span className="grid gap-0.5">
            Tabela da Credios
            <span className="text-xs text-fg-secondary">
              {tabela}
              {comTabela && !mudanca && `. Muda a comissão das próximas indicações, hoje de ${comTabela.de}.`}
            </span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex cursor-pointer items-center gap-2">
            <RadioGroupItem value="combinado" />
            Percentual combinado
          </label>
          {escolha.modo === "combinado" && (
            <span className="flex items-center gap-1.5">
              <Input
                aria-label="Percentual combinado"
                inputMode="decimal"
                value={escolha.texto}
                onChange={(e) => onMudar({ ...escolha, texto: e.target.value })}
                disabled={disabled}
                className="h-8 w-20 text-right tabular-nums"
              />
              <span className="text-fg-secondary">%</span>
            </span>
          )}
        </div>
      </RadioGroup>
      {mudanca && (
        <Alert variant="warning">
          <AlertDescription>
            O contrato assinado paga {mudanca.de}. Com este, as próximas indicações passam a pagar{" "}
            {mudanca.para}, a partir da assinatura. As anteriores continuam como estão.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function Campo({
  id,
  rotulo,
  falta,
  children,
}: {
  id: string;
  rotulo: string;
  falta: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {rotulo}
        {falta && <span className="ml-1 text-danger-fg">· falta</span>}
      </Label>
      {children}
    </div>
  );
}
