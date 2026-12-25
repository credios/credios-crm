/**
 * Mensagens prontas, cadências e fila de janeiro de 2027 (CLAUDE.md §22).
 *
 * Numa transação só:
 *   1. insere os textos novos (R1 e R2 desativados) e desativa os antigos.
 *      Nenhum é excluído: o CRM ainda reconhece o texto antigo que sair do
 *      celular. A mensagem 1 troca de texto no lugar; o anterior vira uma cópia
 *      desativada;
 *   2. troca as tarefas das 4 cadências;
 *   3. reagenda as tarefas atrasadas: 5 clientes por dia útil para cada
 *      consultor a partir de 05/01/2027. Não muda consultor nem etapa, não
 *      encerra ninguém e não envia nada.
 *
 * Quem mantém a data (tarefa futura, ou vencida há até 3 dias) passa para a
 * tarefa do mesmo tipo na cadência nova. Os valores anteriores ficam na
 * Auditoria e no arquivo de cópia, criado só ao gravar. Rodar depois do deploy.
 *
 *   node --env-file=.env.local --import tsx scripts/mensagens-2027.ts                                                # ensaio
 *   node --env-file=.env.local --import tsx scripts/mensagens-2027.ts --copia=<arquivo.json> --executar              # grava
 *   node --env-file=.env.local --import tsx scripts/mensagens-2027.ts --copia=<arquivo.json> --desfazer              # ensaio da volta
 *   node --env-file=.env.local --import tsx scripts/mensagens-2027.ts --copia=<arquivo.json> --desfazer --executar   # volta
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import postgres from "postgres";

import { CADENCIAS_PADRAO } from "@/lib/cadencia/padrao";
import { addDaysYmd, startOfDayBrt, todayYmdBrt } from "@/lib/datetime/brt";
import { CATALOGO, porCodigo } from "@/lib/mensagens/catalogo";
import { INATIVAS, TEXTOS } from "@/lib/mensagens/catalogo-textos";

import {
  distribuirFila,
  passoEquivalente,
  vagaDe,
  type ClienteDaFila,
  type LugarNaFila,
} from "./recomeco-fila";

const EXECUTAR = process.argv.includes("--executar");
const DESFAZER = process.argv.includes("--desfazer");
const COPIA = process.argv.find((a) => a.startsWith("--copia="))?.slice(8);
const LISTA = process.argv.find((a) => a.startsWith("--lista="))?.slice(8);

const INICIO = "2027-01-05";
const POR_DIA = 5;
/** Vencida há menos que isso é tarefa de agora, não atraso: fica com a data dela. */
const DIAS_DE_ATRASO = 3;
const TERMINAIS = ["fechado", "perdido", "desqualificado"];
const ACAO = "mensagens_2027_aplicadas";
const ACAO_DESFEITA = "mensagens_2027_desfeitas";

type Tx = postgres.TransactionSql;
type Passos = postgres.JSONValue;
type Modelo = { id: string; ativa: boolean; ordem: number; conteudo: string; nome: string; status_aplicavel: string[] | null };
type Cadencia = { id: string; status_key: string; produto: string; ativa: boolean; passos: Passos };
type Copia = {
  em: string;
  novos: string[];
  modelos: Modelo[];
  modelosDepois: Modelo[];
  cadencias: Cadencia[];
  cadenciasDepois: Cadencia[];
  leads: {
    id: string;
    passo: number;
    proxima: string;
    inicio: string | null;
    adiamentos: number;
    pulos: number;
    novoPasso: number;
    novaProxima: string;
  }[];
};
const lerModelos = (tx: Tx) =>
  tx<Modelo[]>`select id, ativa, ordem, conteudo, nome, status_aplicavel from mensagens_template order by id`;
const lerCadencias = (tx: Tx) =>
  tx<Cadencia[]>`select id, status_key, produto, ativa, passos from cadencia_config order by id`;

function conectar() {
  const url = process.env.DATABASE_POOLER_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ausente");
  // Host direto da Supabase é IPv6-only: localmente só o pooler responde.
  const m = url.match(/^postgres(?:ql)?:\/\/([^:]+):([^@]+)@db\.([a-z0-9]+)\.supabase\.co:(\d+)\/(\S+)$/);
  if (!m) return postgres(url, { prepare: false, max: 1 });
  return postgres({
    host: `aws-1-${process.env.DATABASE_POOLER_REGION ?? "sa-east-1"}.pooler.supabase.com`,
    port: 6543,
    username: `${m[1]}.${m[3]}`,
    password: decodeURIComponent(m[2]!),
    database: m[5]!.split("?")[0],
    ssl: "require",
    prepare: false,
    max: 1,
  });
}

const sql = conectar();
class Ensaio extends Error {}

function confere(certo: boolean, oQue: string): void {
  if (!certo) throw new Error(`Conferência falhou: ${oQue}. Nada foi gravado.`);
}

async function lerFila(tx: Tx, agora: Date): Promise<ClienteDaFila[]> {
  const limite = new Date(agora.getTime() - DIAS_DE_ATRASO * 86_400_000).toISOString();
  const linhas = await tx`
    with base as (
      select l.*, right(regexp_replace(coalesce(l.whatsapp, ''), '\\D', '', 'g'), 8) as chave
      from leads l
      where l.cadencia_passo is not null
        and l.cadencia_proxima_em < ${limite}::timestamptz
        and l.status not in ${tx(TERMINAIS)}
    )
    select b.id, b.consultor_id, b.status, b.perfil_lead,
      coalesce(b.valor_credito_centavos, 0)::float8 as valor,
      greatest(
        (select max(i.criado_em) from interacoes i where i.lead_id = b.id and i.tipo = 'whatsapp_recebido'),
        (select max(a.criado_em) from whatsapp_avulsas a
          where a.direcao = 'recebida' and length(b.chave) = 8 and a.chave = b.chave)
      ) as cliente_em,
      greatest(
        (select max(i.criado_em) from interacoes i where i.lead_id = b.id
          and i.tipo in ('whatsapp_enviado', 'email', 'reuniao', 'contato', 'ligacao')),
        (select max(a.criado_em) from whatsapp_avulsas a
          where a.direcao = 'enviada' and length(b.chave) = 8 and a.chave = b.chave)
      ) as nosso_em,
      (exists (select 1 from reunioes r where r.lead_id = b.id and r.status = 'realizada')
        or exists (select 1 from interacoes i where i.lead_id = b.id and i.tipo = 'reuniao')
        or exists (select 1 from lead_documentos d where d.lead_id = b.id)) as avancou
    from base b`;
  return linhas.map((l) => ({
    id: l.id,
    consultorId: l.consultor_id,
    status: l.status,
    valorCentavos: l.valor,
    perfilA: l.perfil_lead === "A1" || l.perfil_lead === "A2",
    teveReuniaoOuDocumento: l.avancou,
    clienteFalouEm: l.cliente_em,
    nosFalamosEm: l.nosso_em,
  }));
}

async function trocarTextos(tx: Tx, copia: Copia): Promise<void> {
  const ids = CATALOGO.map((c) => c.id);
  const umId = porCodigo("1").id;
  const [antiga] = await tx`select * from mensagens_template where id = ${umId}`;
  if (antiga && antiga.conteudo !== TEXTOS["1"]) {
    const copiaId = randomUUID();
    await tx`
      insert into mensagens_template (id, nome, ordem, status_aplicavel, produto, conteudo, ativa)
      values (${copiaId}, ${`${antiga.nome} (texto anterior)`}, 900, ${antiga.status_aplicavel}, ${antiga.produto}, ${antiga.conteudo}, false)`;
    copia.novos.push(copiaId);
  }
  for (const [i, item] of CATALOGO.entries()) {
    const ordem = (i + 1) * 10;
    const ativa = !INATIVAS.includes(item.codigo);
    if (item.id === umId && antiga) {
      await tx`
        update mensagens_template set nome = ${item.nome}, conteudo = ${TEXTOS["1"]}, ordem = ${ordem},
          status_aplicavel = ${item.etapas}, ativa = true
        where id = ${umId}`;
      continue;
    }
    // Aplicado, desfeito e aplicado de novo: a linha já existe, desativada.
    const [nova] = await tx`
      insert into mensagens_template (id, nome, ordem, status_aplicavel, produto, conteudo, ativa)
      values (${item.id}, ${item.nome}, ${ordem}, ${item.etapas}, ${item.produto}, ${TEXTOS[item.codigo]}, ${ativa})
      on conflict (id) do update set nome = excluded.nome, ordem = excluded.ordem,
        status_aplicavel = excluded.status_aplicavel, conteudo = excluded.conteudo, ativa = excluded.ativa
        where not mensagens_template.ativa
      returning id`;
    confere(!!nova, `a mensagem ${item.codigo} já está em uso`);
    copia.novos.push(item.id);
  }
  const saiu = await tx`
    update mensagens_template set ativa = false, ordem = 900 + ordem
    where ativa and id not in ${tx(ids)} returning nome`;
  console.log(`Textos: ${copia.novos.length} inseridos, ${saiu.length} antigos desativados.`);
}

async function trocarCadencias(tx: Tx): Promise<void> {
  for (const c of CADENCIAS_PADRAO) {
    const mudou = await tx`
      update cadencia_config set passos = ${tx.json(c.passos as unknown as Passos)}, ativa = true, updated_at = now()
      where status_key = ${c.statusKey} and produto = ${c.produto} returning id`;
    confere(mudou.length === 1, `cadência de ${c.statusKey}/${c.produto} não encontrada`);
  }
  console.log(`Cadências: ${CADENCIAS_PADRAO.length} trocadas.`);
}

/** 8h de Brasília, como o "Adiar" da tela. */
const horaDaTarefa = (dia: string) => new Date(startOfDayBrt(dia).getTime() + 8 * 3_600_000).toISOString();

async function reagendar(tx: Tx, fila: LugarNaFila[], agora: Date): Promise<void> {
  const linhas = fila.map((l) => ({ id: l.cliente.id, passo: l.passo, em: horaDaTarefa(l.dia) }));
  const mudou = await tx`
    update leads l set cadencia_passo = n.passo, cadencia_proxima_em = n.em, cadencia_inicio_em = ${agora.toISOString()}::timestamptz,
      cadencia_adiamentos = 0, cadencia_pulos = 0
    from (
      select * from unnest(${tx.array(linhas.map((l) => l.id))}::uuid[], ${tx.array(linhas.map((l) => l.passo))}::int[],
        ${tx.array(linhas.map((l) => l.em))}::timestamptz[]) as t(id, passo, em)
    ) n
    where l.id = n.id returning l.id`;
  confere(mudou.length === fila.length, `reagendados ${mudou.length} de ${fila.length}`);
}

async function conferir(tx: Tx, antes: { id: string; consultor_id: string | null; status: string }[]): Promise<void> {
  const depois = await tx`select id, consultor_id, status from leads where id in ${tx(antes.map((l) => l.id))}`;
  const chave = (l: { id: string; consultor_id: string | null; status: string }) => `${l.id}|${l.consultor_id}|${l.status}`;
  const iguais = new Set(antes.map(chave));
  confere(
    depois.length === antes.length && depois.every((l) => iguais.has(chave(l as never))),
    "consultor ou etapa mudou",
  );
  const [r] = await tx`
    select
      (select count(*)::int from leads l where l.cadencia_passo is not null and not exists (
        select 1 from cadencia_config c where c.status_key = l.status and c.produto = l.produto and c.ativa
          and l.cadencia_passo < jsonb_array_length(c.passos))) as sem_tarefa,
      (select count(*)::int from leads where cadencia_passo is not null
        and cadencia_proxima_em < now() - make_interval(days => ${DIAS_DE_ATRASO})) as atrasados,
      (select count(*)::int from cadencia_config where jsonb_typeof(passos) <> 'array') as passos_errados,
      (select count(*)::int from cadencia_config c, jsonb_array_elements(c.passos) p
        where c.ativa and p ->> 'templateId' is not null and not exists (
          select 1 from mensagens_template m where m.id::text = p ->> 'templateId' and m.ativa and m.produto = c.produto)) as sem_texto,
      (select count(*)::int from mensagens_template where ativa) as ativas,
      (select count(*)::int from (
        select 1 from leads where cadencia_passo is not null and cadencia_proxima_em >= ${startOfDayBrt(INICIO).toISOString()}::timestamptz
        group by consultor_id, (cadencia_proxima_em at time zone 'America/Sao_Paulo')::date having count(*) > ${POR_DIA}) x) as dias_cheios`;
  console.log("Conferência:", JSON.stringify(r));
  confere(r!.sem_tarefa === 0, `${r!.sem_tarefa} clientes em tarefa que não existe`);
  confere(r!.atrasados === 0, `${r!.atrasados} tarefas ainda atrasadas`);
  confere(r!.passos_errados === 0, "cadência gravada fora do formato");
  confere(r!.sem_texto === 0, "tarefa apontando para mensagem desativada");
  confere(r!.ativas === CATALOGO.length - INATIVAS.length, `${r!.ativas} mensagens ativas`);
}

const GRUPO_NOME = ["", "respondeu por último", "Perfil A", "teve reunião ou documento", "conversa recente", "parado"];

async function resumo(tx: Tx, fila: LugarNaFila[]): Promise<void> {
  const donos = await tx`select id, nome from users`;
  const nome = (id: string | null) => donos.find((d) => d.id === id)?.nome ?? "sem consultor";
  for (const dono of new Set(fila.map((l) => l.cliente.consultorId))) {
    const minha = fila.filter((l) => l.cliente.consultorId === dono);
    const grupos = [1, 2, 3, 4, 5].map((g) => `${GRUPO_NOME[g]} ${minha.filter((l) => l.grupo === g).length}`);
    console.log(`${nome(dono)}: ${minha.length} clientes, de ${minha[0]!.dia} a ${minha.at(-1)!.dia} (${grupos.join(", ")})`);
  }
  if (!LISTA) return;
  const parados = fila.filter((l) => l.grupo === 5);
  const ids = parados.map((l) => l.cliente.id);
  const dados = await tx`select id, nome, created_at from leads where id = any(${tx.array(ids)}::uuid[])`;
  const data = (d: Date | null) => (d ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "nunca");
  const linhas = parados.map((l) => {
    const d = dados.find((x) => x.id === l.cliente.id)!;
    const valor = Math.round(l.cliente.valorCentavos / 100).toLocaleString("pt-BR");
    return `| [${String(d.nome).trim()}](https://crm.credios.com.br/leads/${d.id}) | ${nome(l.cliente.consultorId)} | R$ ${valor} | ${data(d.created_at)} | ${data(l.cliente.clienteFalouEm)} | ${data(l.cliente.nosFalamosEm)} | ${data(startOfDayBrt(l.dia))} |`;
  });
  writeFileSync(
    LISTA,
    `# Clientes parados que o plano sugere encerrar (${parados.length})\n\nLista privada: tem nome de cliente. Nenhum foi encerrado. Sem o seu ok, cada um volta para a fila no dia da última coluna.\n\n| Cliente | Consultor | Crédito | Chegou em | Última mensagem dele | Último contato nosso | Volta para a fila em |\n|---|---|---|---|---|---|---|\n${linhas.join("\n")}\n`,
    { mode: 0o600 },
  );
}

async function aplicar(): Promise<void> {
  if (EXECUTAR && !COPIA) throw new Error("Diga onde guardar a cópia: --copia=<arquivo.json>");
  if (EXECUTAR && existsSync(COPIA!)) throw new Error(`Já existe uma cópia em ${COPIA}; escolha outro nome`);
  const agora = new Date();
  // Rodando depois da data combinada, começa amanhã: nada nasce atrasado.
  const hoje = todayYmdBrt(agora);
  const inicio = hoje >= INICIO ? addDaysYmd(hoje, 1) : INICIO;
  await sql.begin(async (tx) => {
    const [ultima] = await tx`
      select acao from audit_log where acao in ${tx([ACAO, ACAO_DESFEITA])} order by criado_em desc limit 1`;
    confere(ultima?.acao !== ACAO, "este script já foi aplicado");
    await tx`select id from leads where cadencia_passo is not null for update`;
    const antes = await tx<
      {
        id: string;
        consultor_id: string | null;
        status: string;
        produto: string;
        cadencia_passo: number;
        cadencia_proxima_em: Date;
        cadencia_inicio_em: Date | null;
        cadencia_adiamentos: number;
        cadencia_pulos: number;
      }[]
    >`
      select id, consultor_id, status, produto, cadencia_passo, cadencia_proxima_em, cadencia_inicio_em,
        cadencia_adiamentos, cadencia_pulos
      from leads where cadencia_passo is not null`;
    const cadencias = await lerCadencias(tx);

    const atrasados = await lerFila(tx, agora);
    const naFila = new Set(atrasados.map((c) => c.id));
    const mantem = antes.filter((l) => !naFila.has(l.id));
    const ocupados = new Map<string, number>();
    for (const l of mantem) {
      const vaga = vagaDe(l.consultor_id, todayYmdBrt(l.cadencia_proxima_em));
      ocupados.set(vaga, (ocupados.get(vaga) ?? 0) + 1);
    }
    const fila = distribuirFila(atrasados, { inicio, porDia: POR_DIA, agora, ocupados });

    const trocadas = mantem.flatMap((l) => {
      const nova = CADENCIAS_PADRAO.find((c) => c.statusKey === l.status && c.produto === l.produto);
      if (!nova) return [];
      const antiga = cadencias.find((c) => c.status_key === l.status && c.produto === l.produto);
      const tipo = (antiga?.passos as { tipo?: string }[] | undefined)?.[l.cadencia_passo]?.tipo;
      return [{ id: l.id, de: l.cadencia_passo, para: passoEquivalente(tipo, nova.passos), tipo }];
    });

    const novoDe = new Map<string, { passo: number; proxima: string }>([
      ...fila.map((l) => [l.cliente.id, { passo: l.passo, proxima: horaDaTarefa(l.dia) }] as const),
      ...trocadas.map((t) => {
        const l = antes.find((x) => x.id === t.id)!;
        return [t.id, { passo: t.para, proxima: l.cadencia_proxima_em.toISOString() }] as const;
      }),
    ]);
    const copia: Copia = {
      em: agora.toISOString(),
      novos: [],
      modelos: await lerModelos(tx),
      modelosDepois: [],
      cadencias,
      cadenciasDepois: [],
      leads: antes.flatMap((e) => {
        const novo = novoDe.get(e.id);
        if (!novo) return [];
        return [
          {
            id: e.id,
            passo: e.cadencia_passo,
            proxima: e.cadencia_proxima_em.toISOString(),
            inicio: e.cadencia_inicio_em?.toISOString() ?? null,
            adiamentos: e.cadencia_adiamentos,
            pulos: e.cadencia_pulos,
            novoPasso: novo.passo,
            novaProxima: novo.proxima,
          },
        ];
      }),
    };

    console.log(`Na fila hoje: ${antes.length}. Reagendados: ${fila.length}. Mantêm a data: ${mantem.length}.`);
    for (const t of trocadas) console.log(`  mantém a data: ${t.tipo ?? "?"}, tarefa ${t.de + 1} → ${t.para + 1}`);
    await resumo(tx, fila);
    await trocarTextos(tx, copia);
    await trocarCadencias(tx);
    await reagendar(tx, fila, agora);
    for (const t of trocadas) await tx`update leads set cadencia_passo = ${t.para} where id = ${t.id}`;
    await conferir(tx, antes);

    copia.modelosDepois = await lerModelos(tx);
    copia.cadenciasDepois = await lerCadencias(tx);
    await tx`
      insert into audit_log (acao, recurso_tipo, metadata)
      values (${ACAO}, 'mensagem', ${tx.json({ em: copia.em, novos: copia.novos.length, reagendados: fila.length, inicio, por_dia: POR_DIA, antes: { leads: copia.leads, cadencias: copia.cadencias } } as unknown as Passos)})`;
    if (!EXECUTAR) throw new Ensaio();
    writeFileSync(COPIA!, JSON.stringify(copia, null, 1), { mode: 0o600 });
  });
  console.log("Gravado.");
}

/**
 * Volta tudo, menos o que alguém já mexeu depois: texto ou cadência editada,
 * cliente que já teve contato, foi adiado ou mudou de tarefa.
 */
async function desfazer(): Promise<void> {
  if (!COPIA) throw new Error("Diga qual cópia usar: --copia=<arquivo.json>");
  const c = JSON.parse(readFileSync(COPIA, "utf8")) as Copia;
  const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  await sql.begin(async (tx) => {
    const [ultima] = await tx`
      select acao, metadata ->> 'em' as em from audit_log
      where acao in ${tx([ACAO, ACAO_DESFEITA])} order by criado_em desc limit 1`;
    confere(ultima?.acao === ACAO, "não há nada aplicado para desfazer");
    confere(ultima!.em === c.em, "esta cópia não é a da última aplicação");

    const mantidos: string[] = [];
    if (c.novos.length > 0) await tx`update mensagens_template set ativa = false where id in ${tx(c.novos)}`;
    const modelos = await lerModelos(tx);
    let textos = 0;
    for (const m of c.modelos) {
      const atual = modelos.find((x) => x.id === m.id);
      if (!atual) continue;
      if (!igual(atual, c.modelosDepois.find((x) => x.id === m.id))) {
        mantidos.push(`mensagem “${atual.nome}”`);
        continue;
      }
      await tx`
        update mensagens_template set ativa = ${m.ativa}, ordem = ${m.ordem}, conteudo = ${m.conteudo}, nome = ${m.nome},
          status_aplicavel = ${m.status_aplicavel} where id = ${m.id}`;
      textos++;
    }
    const cadencias = await lerCadencias(tx);
    let etapas = 0;
    for (const x of c.cadencias) {
      const atual = cadencias.find((y) => y.id === x.id);
      if (!igual(atual, c.cadenciasDepois.find((y) => y.id === x.id))) {
        mantidos.push(`cadência ${x.status_key}/${x.produto}`);
        continue;
      }
      await tx`
        update cadencia_config set passos = ${tx.json(x.passos)}, ativa = ${x.ativa}, updated_at = now() where id = ${x.id}`;
      etapas++;
    }
    let voltaram = 0;
    for (const l of c.leads) {
      const r = await tx`
        update leads set cadencia_passo = ${l.passo}, cadencia_proxima_em = ${l.proxima}::timestamptz,
          cadencia_inicio_em = ${l.inicio}::timestamptz, cadencia_adiamentos = ${l.adiamentos}, cadencia_pulos = ${l.pulos}
        where id = ${l.id} and cadencia_passo = ${l.novoPasso}
          and date_trunc('milliseconds', cadencia_proxima_em) = ${l.novaProxima}::timestamptz
          and (ultimo_contato is null or ultimo_contato <= ${c.em}::timestamptz)`;
      voltaram += r.count;
    }
    await tx`
      insert into audit_log (acao, recurso_tipo, metadata)
      values (${ACAO_DESFEITA}, 'mensagem', ${tx.json({ em: c.em, clientes: voltaram, mantidos })})`;
    console.log(`Voltaram ${voltaram} de ${c.leads.length} clientes, ${etapas} cadências e ${textos} textos.`);
    if (mantidos.length > 0) console.log(`Alterados depois, ficaram como estão: ${mantidos.join("; ")}.`);
    if (!EXECUTAR) throw new Ensaio();
  });
}

async function principal(): Promise<void> {
  try {
    await (DESFAZER ? desfazer() : aplicar());
  } catch (e) {
    if (e instanceof Ensaio) console.log("Ensaio: nada foi gravado.");
    else {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    }
  } finally {
    await sql.end();
  }
}

void principal();
