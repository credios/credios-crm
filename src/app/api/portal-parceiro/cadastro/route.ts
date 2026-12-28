import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { lerConfigParceiros } from "@/lib/parceiros/atribuicao";
import {
  avisarEquipeSobre,
  cadastrarParceiro,
  concluirAutocadastro,
  erroSemDados,
  faixaDoIp,
  registrarTentativa,
  type ResultadoCadastro,
} from "@/lib/parceiros/cadastro";
import { sendCadastroEmConferenciaEmail } from "@/lib/parceiros/email";
import { concluirLinkCadastro, lerLinkCadastro } from "@/lib/parceiros/link-cadastro";
import { reenviarAcesso } from "@/lib/portal-parceiro/conta";
import { CREDIOS } from "@/lib/portal-parceiro/contrato/modelo";
import { erro, lerJson, limitar, metaDoRequest, origemInvalida } from "@/lib/portal-parceiro/http";
import { cadastroParceiroSchema, type DadosCadastro } from "@/lib/validators/cadastro-parceiro";

// POST /api/portal-parceiro/cadastro — a pessoa se cadastra como parceira.
//
// A resposta é a MESMA para cadastro novo, completado, já existente ou com dado
// diferente: quem testa o CPF ou o e-mail de alguém não descobre se a pessoa é
// parceira. O que muda é só o e-mail que sai depois. O tempo também não conta:
// toda resposta de sucesso espera o mesmo piso.
//
// Nada do que a pessoa digitou vai para o log.

const PISO_MS = 900;

const envelope = z.object({
  /** Campo-isca: invisível na tela, só robô preenche. */
  assunto: z.string().nullish(),
  aceite: z.unknown().optional(),
  /** Código do link que a Heloísa mandou. */
  link: z.string().max(200).nullish(),
});

const LIMITES_IP = [
  { max: 10, minutos: 60 },
  { max: 30, minutos: 24 * 60 },
];
const LIMITES_EMAIL = [
  { max: 3, minutos: 60 },
  { max: 5, minutos: 24 * 60 },
];
/** Somando todo mundo: muitos IPs diferentes não viram uma enxurrada de convites. */
const LIMITES_TOTAL = [
  { max: 60, minutos: 60 },
  { max: 300, minutos: 24 * 60 },
];

/** Mudou o texto da autorização em cadastro-form.tsx, muda a versão. */
const VERSAO_ACEITE = "cadastro-2026-12-28";

async function recebido(inicio: number) {
  await new Promise((r) => setTimeout(r, Math.max(0, inicio + PISO_MS - Date.now())));
  return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  const inicio = Date.now();
  if (origemInvalida(request)) return erro("forbidden", 403);
  // Barreira barata, por instância; o limite de verdade fica no banco, abaixo.
  const limite = limitar(request, "cadastro", 40, 15 * 60_000);
  if (limite) return limite;

  const corpo = await lerJson(request);
  const env = envelope.safeParse(corpo);
  if (!env.success) return erro("inválido");
  if (env.data.assunto?.trim()) return recebido(inicio);

  try {
    const token = env.data.link?.trim() || null;
    const [link, config] = await Promise.all([token ? lerLinkCadastro(token) : null, lerConfigParceiros()]);
    if (!link && !config.cadastroPublico) {
      return erro(
        token
          ? `Este link não vale mais. Peça um novo na conversa com a Heloísa ou escreva para ${CREDIOS.emailParcerias}.`
          : `O cadastro está em atualização. Escreva para ${CREDIOS.emailParcerias}.`,
        403,
        { codigo: "fechado" },
      );
    }

    const parsed = cadastroParceiroSchema.safeParse(
      // Pelo link, o telefone é o da conversa, venha o que vier no corpo.
      link ? { ...(corpo as object), whatsapp: link.telefone } : corpo,
    );
    const campos: Record<string, string> = {};
    for (const i of parsed.error?.issues ?? []) campos[String(i.path[0] ?? "form")] ??= i.message;
    if (env.data.aceite !== true) campos.aceite = "Marque esta autorização para enviar o cadastro.";
    if (!parsed.success || campos.aceite) return erro("Confira os campos marcados.", 400, { campos });
    const dados = parsed.data;

    const { ip, userAgent } = metaDoRequest(request);
    const cabe = await registrarTentativa([
      { chave: `cadastro:ip:${faixaDoIp(ip)}`, limites: LIMITES_IP },
      { chave: `cadastro:email:${dados.email}`, limites: LIMITES_EMAIL },
      { chave: "cadastro:total", limites: LIMITES_TOTAL },
    ]);
    if (!cabe) {
      return erro(
        `Recebemos muitos envios em pouco tempo. Aguarde uma hora ou escreva para ${CREDIOS.emailParcerias}.`,
        429,
      );
    }

    const r = await cadastrarParceiro(dados, {
      origem: link ? "heloisa" : "portal",
      peloLink: !!link,
      aceite: {
        versao: VERSAO_ACEITE,
        em: new Date().toISOString(),
        canal: "portal",
        ip,
        navegador: userAgent?.slice(0, 300) ?? null,
      },
    });
    if (link) await concluirLinkCadastro(token!, r);
    after(() =>
      mandarProximoPasso(r, dados, link ? "heloisa" : "autocadastro").catch((e) =>
        console.error("[cadastro-parceiro] próximo passo falhou:", erroSemDados(e)),
      ),
    );
  } catch (e) {
    console.error("[cadastro-parceiro] envio falhou:", erroSemDados(e));
    return erro("Não conseguimos concluir agora. O que você digitou continua aqui. Tente de novo em instantes.", 500);
  }
  return recebido(inicio);
}

/** O e-mail que a tela final promete. Cada caso manda o seu; nenhum conta o que houve. */
async function mandarProximoPasso(
  r: ResultadoCadastro,
  dados: DadosCadastro,
  origem: "autocadastro" | "heloisa",
): Promise<void> {
  if (r.tipo === "criado" || r.tipo === "completado") {
    const c = await concluirAutocadastro(r.parceiroId, origem);
    if (c.ok) return;
  } else if (r.tipo === "existente") {
    // Sempre para o e-mail do cadastro, nunca para o digitado.
    const a = await reenviarAcesso(r.parceiroId);
    if (a.ok) return;
    await avisarEquipeSobre(r.parceiroId, {
      kind: "autocadastro_sem_acesso",
      tipo: "sem_acesso",
      detalhe: a.erro,
      conteudo: `Tentou se cadastrar de novo pelo portal. O e-mail de acesso não saiu: ${a.erro}`,
    });
  }
  // A equipe assume daqui: a pessoa fica sabendo que alguém vai falar com ela.
  await sendCadastroEmConferenciaEmail({ nome: dados.representanteNome ?? dados.nome, email: dados.email });
}
