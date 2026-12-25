"use client";

import {
  BellRing,
  Check,
  FileDown,
  FileText,
  Gauge,
  Handshake,
  Link2,
  Loader2,
  Mail,
  MoreHorizontal,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { LeadActionBar, useRegistrarContato } from "./lead-action-bar";
import { LeadParceiroDialog } from "./lead-parceiro-editar";
import { PerfilBadge } from "./perfil-badge";
import { PropostaDialog, type PropostaConfig } from "./lead-proposta-card";
import {
  type SimulacaoFundoDefaults,
  SimulacaoFundoDialog,
} from "./simulacao-fundo-dialog";
import { StatusBadge } from "./status-badge";
import { StatusMenu } from "./status-flow";
import { EVENTO_SIMULACAO_FUNDO, EVENTO_TROCAR_CONSULTOR } from "./proximo-passo";
import { WhatsappMenu, type TemplateMenu } from "./whatsapp-menu";
import { useFichaAbas } from "./lead-ficha-abas";
import { Money } from "@/components/shared/money";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatRelative, isEsfriando } from "@/lib/formatters/date";
import {
  interpretarOrigem,
  ORIGEM_PADRAO,
  origemBruta,
  registrarFichaAberta,
} from "@/lib/nav/origem";
import type { TemplateLeadVars } from "@/lib/templates";
import { cn } from "@/lib/utils";

export type LeadHeaderData = {
  id: string;
  nome: string;
  status: string;
  produto: string;
  /** "A1" | "A2" | "padrao" | null (só CGI tem perfil). */
  perfil: string | null;
  whatsapp: string | null;
  email: string | null;
  temCpf: boolean;
  valorCreditoCentavos: number | null;
  valorImovelCentavos: number | null;
  rendaMensalCentavos: number | null;
  /** ISO. */
  ultimoContato: string | null;
  consultorId: string | null;
  consultorNome: string | null;
  /** Só condomínio. */
  condominio: {
    unidades: number | null;
    arrecadacaoMensalCentavos: number | null;
    inadimplenciaBps: number | null;
  } | null;
};

type Props = {
  lead: LeadHeaderData;
  canEdit: boolean;
  canAssign: boolean;
  isAdmin: boolean;
  isMarketing: boolean;
  consultores: { id: string; nome: string }[];
  /** Null = sem "Simulação do fundo" (perfil ou produto não se aplica). */
  simulacaoFundo: SimulacaoFundoDefaults | null;
  /** Null = sem "Gerar proposta" (só CGI, e não para o marketing). */
  proposta: PropostaConfig | null;
  /** Null = quem vê não define parceiro (só admin e gerente). */
  parceiros: {
    atual: string | null;
    lista: {
      id: string;
      nome: string;
      responsavelId?: string | null;
      responsavelNome?: string | null;
    }[];
    consultorAtualId?: string | null;
  } | null;
  /** Link do portal de documentos (só CGI, para quem edita). */
  portalDocs: boolean;
  /** O cliente pediu para não receber mensagens automáticas. */
  mensagensParadas: boolean;
  /** "Consultar score" no menu (só admin, só CGI). */
  consultarScore: boolean;
  whatsappMenu: {
    vars: TemplateLeadVars;
    templates: TemplateMenu[];
    statusRotulo: string;
  };
};

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  if (partes.length === 1) return partes[0]!.slice(0, 2).toUpperCase();
  return (partes[0]![0]! + partes[partes.length - 1]![0]!).toUpperCase();
}

/** "Minha mesa /" — a origem do clique, gravada pelas telas de lista (2.4.9). */
function MigalhaOrigem({ leadId }: { leadId: string }) {
  const router = useRouter();
  // A origem fica no navegador: no servidor vale o padrão ("Leads /").
  const bruto = useSyncExternalStore(
    () => () => {},
    origemBruta,
    () => "",
  );
  const origem = interpretarOrigem(bruto) ?? ORIGEM_PADRAO;
  const outraFicha = useRef(false);

  useEffect(() => {
    outraFicha.current = registrarFichaAberta(leadId).veioDeOutraFicha;
  }, [leadId]);

  function voltar() {
    // Voltar do navegador preserva filtros e rolagem; só vale se a página
    // anterior é a origem (não outra ficha, não uma aba nova).
    if (!outraFicha.current && typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(origem.href);
    }
  }

  return (
    <button
      type="button"
      onClick={voltar}
      className="inline-flex shrink-0 items-center gap-1 rounded-md text-sm text-fg-secondary outline-none hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-ring/60"
    >
      {origem.rotulo}
      <span aria-hidden className="text-fg-faint-2">
        /
      </span>
    </button>
  );
}

function Destaque({
  rotulo,
  children,
  principal,
}: {
  rotulo: string;
  children: React.ReactNode;
  principal?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-secondary">{rotulo}</dt>
      <dd
        className={cn(
          "mt-0.5 tabular-nums text-fg-primary",
          principal ? "text-base font-semibold" : "text-sm font-medium",
        )}
      >
        {children}
      </dd>
    </div>
  );
}

export function LeadDetailHeader({
  lead,
  canEdit,
  canAssign,
  isAdmin,
  isMarketing,
  consultores,
  simulacaoFundo,
  proposta,
  parceiros,
  portalDocs,
  mensagensParadas,
  consultarScore,
  whatsappMenu,
}: Props) {
  const router = useRouter();
  const statuses = useStatusConfig();
  const { irPara } = useFichaAbas();
  const { registrar, pending: registrando } = useRegistrarContato(lead.id);
  const [dialogo, setDialogo] = useState<
    "trocar" | "excluir" | "simulacao" | "proposta" | "parceiro" | "liberar" | null
  >(null);
  const [portalOcupado, setPortalOcupado] = useState<"link" | "email" | null>(null);

  const encerrado = statuses.find((s) => s.key === lead.status)?.eTerminal ?? false;
  const fechado = lead.status === "fechado";
  const statusTravado = fechado && !isAdmin;
  const condominio = lead.condominio;

  const ltv =
    lead.valorCreditoCentavos && lead.valorImovelCentavos
      ? Math.round((lead.valorCreditoCentavos / lead.valorImovelCentavos) * 100)
      : null;
  const atrasado = !encerrado && isEsfriando(lead.ultimoContato);
  const inadimplencia =
    condominio?.inadimplenciaBps != null
      ? `${(condominio.inadimplenciaBps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`
      : null;

  async function gerarLinkPortal(enviarEmail: boolean) {
    setPortalOcupado(enviarEmail ? "email" : "link");
    try {
      const res = await fetch(`/api/leads/${lead.id}/portal`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enviarEmail }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        url?: string;
        emailSent?: boolean;
        emailError?: string;
        error?: string;
      };
      if (!res.ok || !json.url) {
        toast.error("Não foi possível gerar o link.", { description: json.error });
        return;
      }
      if (enviarEmail) {
        if (json.emailSent) toast.success("E-mail enviado ao cliente com o link do portal.");
        else toast.error("O link foi gerado, mas o e-mail não saiu.", { description: json.emailError });
      } else {
        await navigator.clipboard.writeText(json.url).catch(() => {});
        toast.success("Link do portal copiado.");
      }
    } catch {
      toast.error("Não foi possível gerar o link. Confira a conexão e tente de novo.");
    } finally {
      setPortalOcupado(null);
    }
  }

  const temMenuMais =
    !isMarketing &&
    (proposta || simulacaoFundo || portalDocs || mensagensParadas || canAssign || parceiros || consultarScore || isAdmin);

  // O "Próximo passo" pede "Atribuir consultor" e "Simulação do fundo" por evento:
  // os diálogos moram aqui, no cabeçalho.
  useEffect(() => {
    const trocar = () => canAssign && setDialogo("trocar");
    const simular = () => simulacaoFundo && setDialogo("simulacao");
    window.addEventListener(EVENTO_TROCAR_CONSULTOR, trocar);
    window.addEventListener(EVENTO_SIMULACAO_FUNDO, simular);
    return () => {
      window.removeEventListener(EVENTO_TROCAR_CONSULTOR, trocar);
      window.removeEventListener(EVENTO_SIMULACAO_FUNDO, simular);
    };
  }, [canAssign, simulacaoFundo]);

  return (
    <>
      {/* Faixa 1: fixa sob o cabeçalho do app (no celular, rola com a página). */}
      <div className="border-b border-line-subtle bg-background pb-2 md:sticky md:top-12 md:z-20 md:-mx-6 md:-mt-5 md:[[data-faixa-reuniao]~&]:mt-0 md:flex md:h-[52px] md:items-center md:px-6 md:pb-0 2xl:-mx-8 2xl:px-8">
        <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 md:flex-nowrap">
          <div className="order-1 md:order-1">
            <MigalhaOrigem leadId={lead.id} />
          </div>
          <h1 className="order-2 min-w-0 flex-1 truncate text-xl font-semibold tracking-tight text-fg-primary md:order-2 md:flex-none md:max-w-[40%]">
            {lead.nome}
          </h1>
          {lead.perfil && (
            <span className="order-6 md:order-3">
              <PerfilBadge perfil={lead.perfil} />
            </span>
          )}
          <span className="order-5 md:order-4">
            {canEdit ? (
              <StatusMenu
                leadId={lead.id}
                leadNome={lead.nome}
                produto={lead.produto}
                status={lead.status}
                podeFechar={isAdmin}
                disabled={statusTravado}
                disabledMotivo="Só o admin reabre"
                variant="control"
                dataAtalho="status"
              />
            ) : (
              <StatusBadge status={lead.status} variant="pill" />
            )}
          </span>
          {fechado && (
            <Badge variant="gold" className="order-7 md:order-5">
              Operação concluída
            </Badge>
          )}

          <span className="order-4 basis-full md:hidden" aria-hidden />
          <span className="hidden flex-1 md:order-6 md:block" aria-hidden />

          {!isMarketing && (
            <div className="hidden items-center gap-2 md:order-7 md:flex">
              <WhatsappMenu
                leadId={lead.id}
                whatsapp={lead.whatsapp}
                lead={whatsappMenu.vars}
                templates={whatsappMenu.templates}
                statusRotulo={whatsappMenu.statusRotulo}
                podeRegistrar={canEdit}
                isAdmin={isAdmin}
              />
              {canEdit && (
                <Button variant="outline" onClick={() => void registrar()} disabled={registrando}>
                  {registrando ? <Loader2 className="animate-spin" /> : <Check />}
                  Registrar contato
                </Button>
              )}
            </div>
          )}

          {temMenuMais && (
            <div className="order-3 md:order-8">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="outline" size="icon" aria-label="Mais ações" title="Mais ações" />
                  }
                >
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  {proposta && (
                    <DropdownMenuItem onClick={() => setDialogo("proposta")}>
                      <FileText />
                      Gerar proposta em PDF
                    </DropdownMenuItem>
                  )}
                  {simulacaoFundo && (
                    <DropdownMenuItem onClick={() => setDialogo("simulacao")}>
                      <FileDown />
                      Simulação do fundo
                    </DropdownMenuItem>
                  )}
                  {portalDocs && (
                    <>
                      <DropdownMenuItem
                        disabled={portalOcupado !== null}
                        onClick={() => void gerarLinkPortal(false)}
                      >
                        <Link2 />
                        Copiar link do portal de documentos
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={portalOcupado !== null || !lead.email}
                        onClick={() => void gerarLinkPortal(true)}
                      >
                        <Mail />
                        {lead.email ? "Enviar o link por e-mail" : "Enviar o link por e-mail (falta o e-mail)"}
                      </DropdownMenuItem>
                    </>
                  )}
                  {mensagensParadas && (
                    <DropdownMenuItem onClick={() => setDialogo("liberar")}>
                      <BellRing />
                      Voltar a permitir mensagens automáticas
                    </DropdownMenuItem>
                  )}
                  {canAssign && (
                    <DropdownMenuItem onClick={() => setDialogo("trocar")}>
                      <UserPlus />
                      Trocar consultor
                    </DropdownMenuItem>
                  )}
                  {parceiros && (
                    <DropdownMenuItem onClick={() => setDialogo("parceiro")}>
                      <Handshake />
                      Definir parceiro que indicou
                    </DropdownMenuItem>
                  )}
                  {consultarScore && (
                    <DropdownMenuItem
                      disabled={!lead.temCpf}
                      onClick={() => irPara("credito")}
                    >
                      <Gauge />
                      {lead.temCpf ? "Consultar score" : "Consultar score (falta o CPF)"}
                    </DropdownMenuItem>
                  )}
                  {isAdmin && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-danger-fg focus:text-danger-fg"
                        onClick={() => setDialogo("excluir")}
                      >
                        <Trash2 />
                        Excluir lead
                      </DropdownMenuItem>
                    </>
                  )}
                  {!proposta && !simulacaoFundo && !portalDocs && !mensagensParadas && !canAssign && !parceiros && !consultarScore && !isAdmin && (
                    <DropdownMenuLabel>Nenhuma ação disponível</DropdownMenuLabel>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </div>

      {/* Faixa 2: seis destaques; rola com a página. Campo vazio não aparece. */}
      <dl className="hidden flex-wrap gap-x-10 gap-y-2 py-2 md:flex">
        <Destaque rotulo="Valor buscado" principal>
          <Money centavos={lead.valorCreditoCentavos} variant="inteiro" />
        </Destaque>
        {condominio ? (
          <>
            {condominio.unidades != null && (
              <Destaque rotulo="Unidades">{condominio.unidades}</Destaque>
            )}
            {condominio.arrecadacaoMensalCentavos != null && (
              <Destaque rotulo="Arrecadação mensal">
                <Money centavos={condominio.arrecadacaoMensalCentavos} variant="inteiro" />
              </Destaque>
            )}
            {inadimplencia && <Destaque rotulo="Inadimplência">{inadimplencia}</Destaque>}
          </>
        ) : (
          <>
            {lead.valorImovelCentavos != null && (
              <Destaque rotulo="Valor do imóvel">
                <Money centavos={lead.valorImovelCentavos} variant="inteiro" />
              </Destaque>
            )}
            {ltv != null && <Destaque rotulo="LTV">{ltv}%</Destaque>}
            {lead.rendaMensalCentavos != null && (
              <Destaque rotulo="Renda mensal">
                <Money centavos={lead.rendaMensalCentavos} variant="inteiro" />
              </Destaque>
            )}
          </>
        )}
        <Destaque rotulo="Consultor">
          {canAssign ? (
            <button
              type="button"
              onClick={() => setDialogo("trocar")}
              className="inline-flex items-center gap-1.5 rounded-md outline-none hover:text-text-link focus-visible:ring-2 focus-visible:ring-ring/60"
              title="Trocar consultor"
            >
              <ConsultorNome nome={lead.consultorNome} />
            </button>
          ) : (
            <ConsultorNome nome={lead.consultorNome} />
          )}
        </Destaque>
        <Destaque rotulo="Último contato">
          {lead.ultimoContato ? (
            <span className={cn("inline-flex items-center gap-1.5", atrasado && "text-danger-fg")}>
              {atrasado && <span aria-hidden className="size-1.5 rounded-full bg-danger" />}
              {formatRelative(lead.ultimoContato)}
            </span>
          ) : (
            <span className="font-normal text-fg-tertiary">sem contato</span>
          )}
        </Destaque>
      </dl>

      {/* Celular: uma linha com o que importa. */}
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 py-2.5 text-sm text-fg-secondary md:hidden">
        <Money centavos={lead.valorCreditoCentavos} variant="curto" className="font-medium text-fg-primary" />
        {ltv != null && <span>· LTV {ltv}%</span>}
        <span className={cn(atrasado && "text-danger-fg")}>
          · {lead.ultimoContato ? formatRelative(lead.ultimoContato) : "sem contato"}
        </span>
      </p>

      {!isMarketing && (
        <LeadActionBar
          lead={{
            id: lead.id,
            nome: lead.nome,
            produto: lead.produto,
            status: lead.status,
            whatsapp: lead.whatsapp,
          }}
          canEdit={canEdit}
          isAdmin={isAdmin}
          statusTravado={statusTravado}
          whatsappMenu={whatsappMenu}
        />
      )}

      {simulacaoFundo && dialogo === "simulacao" && (
        <SimulacaoFundoDialog
          open
          onOpenChange={(o) => !o && setDialogo(null)}
          leadId={lead.id}
          leadNome={lead.nome}
          defaults={simulacaoFundo}
        />
      )}
      {proposta && dialogo === "proposta" && (
        <PropostaDialog
          leadId={lead.id}
          {...proposta}
          open
          onOpenChange={(o) => !o && setDialogo(null)}
        />
      )}
      {parceiros && dialogo === "parceiro" && (
        <LeadParceiroDialog
          open
          onOpenChange={(o) => !o && setDialogo(null)}
          leadId={lead.id}
          parceiroId={parceiros.atual}
          parceiros={parceiros.lista}
          consultorAtualId={parceiros.consultorAtualId ?? null}
        />
      )}
      {dialogo === "trocar" && (
        <ReassignDialog
          open
          onOpenChange={(o) => !o && setDialogo(null)}
          leadId={lead.id}
          leadNome={lead.nome}
          consultores={consultores}
          onSuccess={() => {
            setDialogo(null);
            router.refresh();
          }}
        />
      )}
      {dialogo === "liberar" && (
        <LiberarMensagensDialog
          onOpenChange={(o) => !o && setDialogo(null)}
          leadId={lead.id}
          leadNome={lead.nome}
        />
      )}
      {dialogo === "excluir" && (
        <DeleteLeadDialog
          open
          onOpenChange={(o) => !o && setDialogo(null)}
          leadId={lead.id}
          leadNome={lead.nome}
        />
      )}
    </>
  );
}

function ConsultorNome({ nome }: { nome: string | null }) {
  if (!nome) return <span className="font-normal text-fg-tertiary">Sem dono</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Avatar size="sm">
        <AvatarFallback className="text-2xs font-medium">{iniciais(nome)}</AvatarFallback>
      </Avatar>
      {nome}
    </span>
  );
}

/** O cliente tinha pedido para parar e agora quer voltar a receber. */
function LiberarMensagensDialog({
  onOpenChange,
  leadId,
  leadNome,
}: {
  onOpenChange: (o: boolean) => void;
  leadId: string;
  leadNome: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function liberar() {
    setPending(true);
    const res = await fetch(`/api/leads/${leadId}/perfil-acoes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ acao: "liberar_mensagens" }),
    }).catch(() => null);
    setPending(false);
    if (!res?.ok) {
      toast.error("Não foi possível concluir.", { description: "Tente de novo." });
      return;
    }
    toast.success("Mensagens automáticas permitidas de novo.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Voltar a permitir mensagens automáticas</DialogTitle>
          <DialogDescription>
            <strong className="font-medium text-fg-primary">{leadNome}</strong> pediu para não receber
            mensagens automáticas. Só continue se o cliente disse que quer voltar a receber.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={pending} onClick={() => void liberar()}>
            {pending && <Loader2 className="animate-spin" />}
            Voltar a permitir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteLeadDialog({
  open,
  onOpenChange,
  leadId,
  leadNome,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  leadId: string;
  leadNome: string;
}) {
  const router = useRouter();
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);

  const matches = confirmation.trim().toLowerCase() === "excluir";

  async function handleConfirm() {
    if (!matches) return;
    setPending(true);
    const res = await fetch(`/api/leads/${leadId}`, { method: "DELETE" });
    setPending(false);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error("Não foi possível excluir o lead.", {
        description: typeof json.error === "string" ? json.error : undefined,
      });
      return;
    }
    toast.success(`Lead "${leadNome}" excluído.`);
    onOpenChange(false);
    router.push("/leads");
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!pending) onOpenChange(o);
        if (!o) setConfirmation("");
      }}
    >
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Excluir lead permanentemente</DialogTitle>
          <DialogDescription>
            Você vai excluir <strong className="font-medium text-fg-primary">{leadNome}</strong>. Não dá para desfazer.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-fg-secondary">Também serão removidos:</p>
          <ul className="list-disc space-y-0.5 pl-5 text-fg-secondary">
            <li>Todo o histórico de interações</li>
            <li>Os bancos vinculados</li>
            <li>Os alertas de prazo e as duplicidades</li>
          </ul>
          <p className="text-fg-secondary">
            Para confirmar, digite <strong className="font-medium text-fg-primary">excluir</strong>:
          </p>
          <Input
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            placeholder="excluir"
            disabled={pending}
            autoFocus
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button variant="destructive-solid" onClick={handleConfirm} disabled={pending || !matches}>
            {pending && <Loader2 className="animate-spin" />}
            Excluir permanentemente
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReassignDialog({
  open,
  onOpenChange,
  leadId,
  leadNome,
  consultores,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  leadId: string;
  leadNome: string;
  consultores: { id: string; nome: string }[];
  onSuccess: () => void;
}) {
  // Sem valor inicial: confirmar sem escolher devolvia o lead para "sem dono".
  const [consultorId, setConsultorId] = useState<string>("");
  const [pending, setPending] = useState(false);

  async function handleConfirm() {
    setPending(true);
    const targetId = consultorId === "__pool__" ? null : consultorId;
    const res = await fetch(`/api/leads/${leadId}/atribuicao`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ consultorId: targetId }),
    });
    setPending(false);
    if (!res.ok) {
      toast.error("Não foi possível trocar o consultor. Tente de novo.");
      return;
    }
    toast.success(`Consultor de "${leadNome}" atualizado.`);
    onSuccess();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Trocar consultor</DialogTitle>
        </DialogHeader>
        <Select value={consultorId} onValueChange={(v) => setConsultorId(v ?? "")} disabled={pending}>
          <SelectTrigger className="w-full">
            <SelectValue>
              {(v: unknown) => {
                if (!v) return "Escolha quem atende";
                if (v === "__pool__") return "Sem dono";
                return consultores.find((c) => c.id === v)?.nome ?? String(v);
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__pool__">Sem dono</SelectItem>
            {consultores.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={pending || !consultorId}>
            {pending && <Loader2 className="animate-spin" />}
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
