"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayYmdBrt } from "@/lib/datetime/brt";
import { semExpediente } from "@/lib/horario-comercial";
import { EVENTO_MUDAR_HORARIO, type ReuniaoMarcada } from "@/lib/reunioes/evento";
import { diaEHora } from "@/lib/reunioes/horario";

/**
 * "Mudar horário" de uma reunião marcada (owner, 28/12/2026): aberta da ficha ou
 * da Minha mesa, montada uma vez no layout. O padrão é o silêncio: quem muda já
 * está falando com o cliente.
 */
export function MudarHorarioReuniao() {
  const [reuniao, setReuniao] = useState<ReuniaoMarcada | null>(null);
  const [gravando, setGravando] = useState(false);

  useEffect(() => {
    const abrir = (e: Event) => {
      const r = (e as CustomEvent<ReuniaoMarcada>).detail;
      if (r?.reuniaoId) setReuniao(r);
    };
    window.addEventListener(EVENTO_MUDAR_HORARIO, abrir);
    return () => window.removeEventListener(EVENTO_MUDAR_HORARIO, abrir);
  }, []);

  return (
    <Dialog open={reuniao !== null} onOpenChange={(abre) => !abre && !gravando && setReuniao(null)}>
      {reuniao && (
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="pr-8">Mudar o horário da reunião com {reuniao.leadNome}</DialogTitle>
            <DialogDescription>
              Está marcada para {reuniao.quando}. O link da videochamada continua o mesmo.
            </DialogDescription>
          </DialogHeader>
          <Formulario
            key={reuniao.reuniaoId}
            reuniao={reuniao}
            onGravando={setGravando}
            onFechar={() => setReuniao(null)}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}

function Formulario({
  reuniao,
  onGravando,
  onFechar,
}: {
  reuniao: ReuniaoMarcada;
  onGravando: (v: boolean) => void;
  onFechar: () => void;
}) {
  const id = useId();
  const router = useRouter();
  const atual = diaEHora(new Date(reuniao.inicio));
  const [dia, setDia] = useState(atual.dia);
  const [hora, setHora] = useState(atual.hora);
  const [avisar, setAvisar] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const mudou = Boolean(dia && hora) && (dia !== atual.dia || hora !== atual.hora);
  const fechado = dia ? semExpediente(new Date(`${dia}T12:00:00-03:00`)) : false;

  async function mudar() {
    if (!mudou) return;
    setErro(null);
    setGravando(true);
    onGravando(true);
    try {
      const res = await fetch(`/api/reunioes/${reuniao.reuniaoId}/horario`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ novoInicio: `${dia}T${hora}:00-03:00`, avisarCliente: avisar }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        quando?: string;
        avisado?: boolean;
        temEmail?: boolean;
        linkNovo?: string | null;
      };
      if (!res.ok) return setErro(json.error ?? "Não foi possível mudar o horário. Tente de novo.");
      toast.success(`Reunião mudada para ${json.quando}.`, {
        description: [
          !json.avisado
            ? "Nada foi enviado ao cliente."
            : json.temEmail
              ? "O cliente recebe o convite atualizado por e-mail."
              : "Este cliente não tem e-mail cadastrado: avise-o pelo WhatsApp.",
          json.linkNovo ? "O link da videochamada mudou: mande o novo, que está na ficha." : null,
        ]
          .filter(Boolean)
          .join(" "),
      });
      onFechar();
      router.refresh();
    } catch {
      setErro("Sem conexão. O horário não mudou.");
    } finally {
      setGravando(false);
      onGravando(false);
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void mudar();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-dia`}>Dia</Label>
          <Input
            id={`${id}-dia`}
            type="date"
            min={todayYmdBrt()}
            value={dia}
            onChange={(e) => setDia(e.target.value)}
            disabled={gravando}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-hora`}>Novo horário</Label>
          <Input
            id={`${id}-hora`}
            type="time"
            autoFocus
            value={hora}
            onChange={(e) => setHora(e.target.value)}
            disabled={gravando}
          />
        </div>
      </div>
      {fechado && <p className="text-xs text-warning-fg">Nesse dia a Credios não abre.</p>}
      <AvisarCliente avisar={avisar} aoMudar={setAvisar} disabled={gravando} />
      {erro && (
        <Alert variant="danger">
          <AlertTitle>{erro}</AlertTitle>
        </Alert>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onFechar} disabled={gravando}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!mudou || gravando}>
          {gravando && <Loader2 className="animate-spin" />}
          {gravando ? "Mudando…" : "Mudar horário"}
        </Button>
      </div>
    </form>
  );
}

/** A mesma escolha ao mudar o horário e ao remarcar no registro da reunião. */
export function AvisarCliente({
  avisar,
  aoMudar,
  disabled,
}: {
  avisar: boolean;
  aoMudar: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5">
      <Checkbox
        checked={avisar}
        onCheckedChange={(v) => aoMudar(v === true)}
        disabled={disabled}
        className="mt-0.5"
      />
      <span className="grid gap-0.5">
        <span className="text-sm font-medium text-fg-primary">Avisar o cliente do novo horário</span>
        <span className="text-xs text-fg-secondary">
          {avisar
            ? "Ele recebe o convite por e-mail e, se faltar mais de 1h30, o lembrete no WhatsApp."
            : "Ele não recebe nada: nem convite, nem lembrete. Use quando vocês já combinaram."}
        </span>
      </span>
    </label>
  );
}
