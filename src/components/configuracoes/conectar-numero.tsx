"use client";

import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  CONEXAO_APP_ID,
  CONEXAO_CONFIG_ID,
  CONEXAO_VERSAO_SDK,
  lerAvisoDoMeta,
  type AvisoDoMeta,
} from "@/lib/whatsapp/conexao";

type FacebookSdk = {
  init: (o: Record<string, unknown>) => void;
  login: (cb: (r: unknown) => void, o: Record<string, unknown>) => void;
};
const sdk = () => (window as unknown as { FB?: FacebookSdk }).FB;

type Numero = {
  id: string;
  telefone: string | null;
  nome: string | null;
  ligado: boolean;
  naCaixa: boolean;
};

type Estado =
  | { fase: "parado" }
  | { fase: "janela" }
  | { fase: "ligando" }
  | { fase: "pronto"; contaId: string; numeros: Numero[] }
  | { fase: "falhou"; titulo: string; detalhe: string | null; contaId?: string };

/**
 * Abre a janela do Meta para ligar um número do WhatsApp Business ao CRM. A
 * senha, o número e o QR code ficam todos na janela do Meta; o CRM só recebe
 * o identificador da conta conectada.
 */
export function ConectarNumero() {
  const [sdkPronto, setSdkPronto] = useState(false);
  const [sdkFalhou, setSdkFalhou] = useState(false);
  const [estado, setEstado] = useState<Estado>({ fase: "parado" });
  // O aviso da janela e o retorno do login chegam em qualquer ordem.
  const recebeu = useRef(false);

  const ligar = useCallback(async (contaId: string) => {
    setEstado({ fase: "ligando" });
    try {
      const res = await fetch("/api/admin/whatsapp/conexao", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ contaId }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; numeros?: Numero[] };
      if (res.ok) return setEstado({ fase: "pronto", contaId, numeros: json.numeros ?? [] });
      setEstado({
        fase: "falhou",
        titulo: json.error ?? "Não foi possível terminar a ligação com o CRM.",
        detalhe: `Conta no Meta: ${contaId}`,
        contaId,
      });
    } catch {
      setEstado({
        fase: "falhou",
        titulo: "Sem conexão com o CRM. O número já foi conectado no Meta: tente de novo.",
        detalhe: `Conta no Meta: ${contaId}`,
        contaId,
      });
    }
  }, []);

  useEffect(() => {
    const tratar = (a: AvisoDoMeta) => {
      recebeu.current = true;
      if (a.tipo === "concluido") return void ligar(a.contaId);
      if (a.tipo === "cancelado") {
        return setEstado({
          fase: "falhou",
          titulo: "A conexão foi interrompida antes do fim.",
          detalhe: a.etapa ? `Etapa: ${a.etapa}` : null,
        });
      }
      setEstado({
        fase: "falhou",
        titulo: "O Meta não aceitou a conexão.",
        detalhe: [a.mensagem, a.codigo ? `Código ${a.codigo}` : null].filter(Boolean).join(" · ") || null,
      });
    };
    const ouvir = (e: MessageEvent) => {
      const aviso = lerAvisoDoMeta(e.origin, e.data);
      if (aviso) tratar(aviso);
    };
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, [ligar]);

  const iniciar = useCallback(() => {
    const fb = sdk();
    if (!fb) return;
    fb.init({ appId: CONEXAO_APP_ID, autoLogAppEvents: false, xfbml: false, version: CONEXAO_VERSAO_SDK });
    setSdkPronto(true);
  }, []);

  function abrir() {
    const fb = sdk();
    if (!fb) return;
    recebeu.current = false;
    setEstado({ fase: "janela" });
    fb.login(
      () => {
        // Fechou a janela sem aviso nenhum: volta ao começo.
        window.setTimeout(() => {
          if (!recebeu.current) setEstado((s) => (s.fase === "janela" ? { fase: "parado" } : s));
        }, 1500);
      },
      {
        config_id: CONEXAO_CONFIG_ID,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      },
    );
  }

  const ocupado = estado.fase === "janela" || estado.fase === "ligando";

  return (
    <div className="max-w-2xl space-y-3">
      <Script
        src="https://connect.facebook.net/pt_BR/sdk.js"
        strategy="afterInteractive"
        onReady={iniciar}
        onError={() => setSdkFalhou(true)}
      />
      <p className="text-sm text-fg-secondary">
        Tenha o celular com o WhatsApp Business por perto. Na janela do Meta, escolha a empresa Credios, digite o
        número e leia o QR code que chega pelo aplicativo.
      </p>
      {estado.fase !== "pronto" && (
        <Button onClick={abrir} disabled={!sdkPronto || ocupado}>
          {ocupado && <Loader2 className="animate-spin" aria-hidden />}
          {estado.fase === "janela"
            ? "Continue na janela do Meta"
            : estado.fase === "ligando"
              ? "Ligando ao CRM"
              : "Conectar WhatsApp"}
        </Button>
      )}

      {sdkFalhou && (
        <Alert variant="warning">
          <AlertTriangle aria-hidden />
          <AlertTitle>A janela do Meta não carregou.</AlertTitle>
          <AlertDescription>
            Um bloqueador de anúncios pode estar impedindo. Libere o CRM no bloqueador e recarregue a página.
          </AlertDescription>
        </Alert>
      )}

      {estado.fase === "falhou" && (
        <Alert variant="danger">
          <AlertTriangle aria-hidden />
          <AlertTitle>{estado.titulo}</AlertTitle>
          {estado.detalhe && <AlertDescription>{estado.detalhe}</AlertDescription>}
          {estado.contaId && (
            <div className="mt-2">
              <Button size="sm" variant="outline" onClick={() => void ligar(estado.contaId!)}>
                Tentar de novo
              </Button>
            </div>
          )}
        </Alert>
      )}

      {estado.fase === "pronto" && (
        <Alert variant="info">
          <CheckCircle2 aria-hidden />
          <AlertTitle>Número conectado. O CRM já pode receber as mensagens.</AlertTitle>
          <AlertDescription>
            {estado.numeros.length === 0
              ? `Conta no Meta: ${estado.contaId}`
              : estado.numeros
                  .map((n) =>
                    [
                      n.telefone ?? n.nome ?? "Número",
                      `identificador ${n.id}`,
                      n.naCaixa ? "já aparece na caixa de entrada" : "falta incluir na caixa de entrada",
                    ].join(" · "),
                  )
                  .join(" | ")}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
