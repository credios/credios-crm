import { sql } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shared/page-header";
import { Section } from "@/components/shared/section";
import { Stat, StatGroup } from "@/components/shared/stat";
import { buttonVariants } from "@/components/ui/button";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Agg = {
  proativo_24: number;
  env_24: number;
  entregue_24: number;
  lido_24: number;
  falhou_24: number;
  pend_24: number;
  rec_24: number;
  proativo_7d: number;
  entregue_7d: number;
  falhou_7d: number;
  rec_7d: number;
};

function haQuanto(min: number | null): string {
  if (min == null) return "nunca";
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h}h`;
  return `há ${Math.floor(h / 24)}d`;
}

function taxa(entregue: number, falhou: number): string {
  const tot = entregue + falhou;
  if (tot === 0) return "—";
  return `${Math.round((entregue / tot) * 100)}%`;
}

export default async function WhatsappSaudePage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  const aggRows = (await db.execute(sql`
    SELECT
      count(*) FILTER (WHERE tipo='whatsapp_enviado' AND (metadata->>'proativo')='true' AND criado_em > now()-interval '24 hours')::int AS proativo_24,
      count(*) FILTER (WHERE tipo='whatsapp_enviado' AND criado_em > now()-interval '24 hours')::int AS env_24,
      count(*) FILTER (WHERE tipo='whatsapp_enviado' AND metadata->>'entrega' IN ('delivered','read') AND criado_em > now()-interval '24 hours')::int AS entregue_24,
      count(*) FILTER (WHERE tipo='whatsapp_enviado' AND metadata->>'entrega'='read' AND criado_em > now()-interval '24 hours')::int AS lido_24,
      count(*) FILTER (WHERE tipo='whatsapp_enviado' AND metadata->>'entrega'='failed' AND criado_em > now()-interval '24 hours')::int AS falhou_24,
      count(*) FILTER (WHERE tipo='whatsapp_enviado' AND metadata->>'wamid' IS NOT NULL AND metadata->>'entrega' IS NULL AND criado_em > now()-interval '24 hours')::int AS pend_24,
      count(*) FILTER (WHERE tipo='whatsapp_recebido' AND metadata->>'canal'='whatsapp_ia' AND criado_em > now()-interval '24 hours')::int AS rec_24,
      count(*) FILTER (WHERE tipo='whatsapp_enviado' AND (metadata->>'proativo')='true' AND criado_em > now()-interval '7 days')::int AS proativo_7d,
      count(*) FILTER (WHERE tipo='whatsapp_enviado' AND metadata->>'entrega' IN ('delivered','read') AND criado_em > now()-interval '7 days')::int AS entregue_7d,
      count(*) FILTER (WHERE tipo='whatsapp_enviado' AND metadata->>'entrega'='failed' AND criado_em > now()-interval '7 days')::int AS falhou_7d,
      count(*) FILTER (WHERE tipo='whatsapp_recebido' AND metadata->>'canal'='whatsapp_ia' AND criado_em > now()-interval '7 days')::int AS rec_7d
    FROM interacoes
    WHERE criado_em > now() - interval '7 days'
  `)) as unknown as Agg[];
  const a = aggRows[0];

  const motivos = (await db.execute(sql`
    SELECT coalesce(metadata->>'entrega_erro','(sem detalhe)') AS motivo, count(*)::int AS n
    FROM interacoes
    WHERE tipo='whatsapp_enviado' AND metadata->>'entrega'='failed' AND criado_em > now()-interval '7 days'
    GROUP BY 1 ORDER BY n DESC LIMIT 8
  `)) as unknown as { motivo: string; n: number }[];

  const markRows = (await db.execute(sql`
    SELECT
      (SELECT round(extract(epoch from (now()-max(criado_em)))/60)::int FROM interacoes WHERE tipo='whatsapp_enviado' AND (metadata->>'proativo')='true') AS min_proativo,
      (SELECT round(extract(epoch from (now()-max(criado_em)))/60)::int FROM interacoes WHERE tipo='whatsapp_enviado') AS min_enviado,
      (SELECT round(extract(epoch from (now()-max(criado_em)))/60)::int FROM interacoes WHERE tipo='whatsapp_recebido') AS min_recebido
  `)) as unknown as { min_proativo: number | null; min_enviado: number | null; min_recebido: number | null }[];
  const m = markRows[0];

  // "Saudável" se houve proativo nas últimas 6h (proxy simples; volume de lead varia).
  const minProativo = m.min_proativo;
  const sinal =
    minProativo == null ? "alerta" : minProativo < 360 ? "ok" : minProativo < 720 ? "atencao" : "alerta";

  return (
    <>
      <PageHeader
        title="WhatsApp"
        description="Como está o atendimento automático da Heloísa: envios, entregas e falhas em tempo real."
        actions={
          <Link href="/configuracoes/whatsapp/conectar" className={buttonVariants({ variant: "outline" })}>
            Conectar um número
          </Link>
        }
      />

      {/* Sinal de frescor */}
      <div className="mb-6 flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl border border-line bg-card px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn(
              "inline-block size-2 rounded-full",
              sinal === "ok" && "bg-success",
              sinal === "atencao" && "bg-warning",
              sinal === "alerta" && "bg-danger",
            )}
          />
          <span className="text-sm font-medium text-fg-primary">
            {sinal === "ok"
              ? "Funcionando normalmente"
              : sinal === "atencao"
                ? "Sem envios há algumas horas"
                : "Sem envios há mais de 12 horas. Vale conferir."}
          </span>
        </div>
        <Marco label="Última mensagem proativa" v={haQuanto(minProativo)} />
        <Marco label="Último envio" v={haQuanto(m.min_enviado)} />
        <Marco label="Última resposta de cliente" v={haQuanto(m.min_recebido)} />
      </div>

      <Section title="Últimas 24 horas" bare>
        <StatGroup>
          <Stat label="Proativas enviadas" value={a.proativo_24} />
          <Stat label="Entregues" value={a.entregue_24} hint={`${a.lido_24} lidas`} />
          <Stat
            label="Taxa de entrega"
            value={taxa(a.entregue_24, a.falhou_24)}
            hint="entregues entre as definitivas"
          />
          <Stat
            label="Falhas de entrega"
            value={a.falhou_24}
            tone={a.falhou_24 > 0 ? "danger" : undefined}
          />
          <Stat label="Respostas de clientes" value={a.rec_24} />
        </StatGroup>
        {a.pend_24 > 0 && (
          <p className="mt-2 text-xs text-fg-secondary">
            {a.pend_24} mensagem(ns) aguardando a confirmação de entrega do Meta, que chega em segundos.
          </p>
        )}
      </Section>

      <Section title="Últimos 7 dias">
        <StatGroup>
          <Stat label="Proativas enviadas" value={a.proativo_7d} />
          <Stat label="Entregues" value={a.entregue_7d} />
          <Stat label="Taxa de entrega" value={taxa(a.entregue_7d, a.falhou_7d)} />
          <Stat
            label="Falhas de entrega"
            value={a.falhou_7d}
            tone={a.falhou_7d > 0 ? "danger" : undefined}
          />
        </StatGroup>
      </Section>

      {/* Motivos de falha */}
      {motivos.length > 0 && (
        <Section title="Por que não entregou (7 dias)">
          <p className="mb-3 text-sm text-fg-secondary">
            Motivos informados pelo Meta. O código <strong>131026</strong> quer dizer que o
            número não tem WhatsApp: o lead informou um telefone inválido e vale ligar. Códigos de
            conta ou limite (13104x) indicam problema no Meta.
          </p>
          <ul className="space-y-1.5">
            {motivos.map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-4 text-sm">
                <span className="min-w-0 truncate text-fg-secondary">{r.motivo}</span>
                <span className="shrink-0 tabular-nums text-fg-primary">{r.n}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="mt-6 text-xs text-fg-tertiary">
        O acompanhamento de entrega está ativo desde 28/06/2026: só entram mensagens enviadas a
        partir daí. Enviar não é entregar: o Meta pode aceitar a mensagem e não entregar (número
        inválido, cliente que bloqueou). Uma queda real de envios também dispara um alerta por
        e-mail.
      </p>
    </>
  );
}

function Marco({ label, v }: { label: string; v: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-fg-secondary">{label}</span>
      <span className="text-sm font-medium text-fg-primary">{v}</span>
    </div>
  );
}
