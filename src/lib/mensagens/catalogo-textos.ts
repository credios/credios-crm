// Os 36 textos do plano (25/12/2026), na forma em que entram no banco pela
// primeira vez (scripts/mensagens-2027.ts) e nos testes. Depois disso a fonte
// de verdade é o banco: o admin edita pela tela. `{{…}}` o sistema preenche;
// `[…]` é o consultor que completa antes de enviar.

import { MENSAGEM_JA_CONVERSOU } from "@/lib/leads/conversou";

import type { CodigoMensagem } from "./catalogo";

/** Entram desativadas: falam de custo e de quem vê os documentos (advogado). */
export const INATIVAS: readonly CodigoMensagem[] = ["R1", "R2"];

export const TEXTOS: Record<CodigoMensagem, string> = {
  "1": MENSAGEM_JA_CONVERSOU,

  "2": `{{saudacao}}, {{primeiro_nome}}! Tudo bem? Aqui é {{primeiro_nome_consultor}}, da Credios. Recebi a sua solicitação de crédito com garantia de imóvel e sou eu quem vai te atender.

Só para eu começar certo: o imóvel vale por volta de {{valor_imovel}} e a ideia é um crédito de {{valor_credito}}. É isso mesmo?`,

  "3": `Combinado! Consigo te ligar hoje às [hora] ou amanhã às [hora]. São uns 10 minutos, e a ligação sai deste mesmo número. Qual fica melhor pra você?`,

  "4": `{{saudacao}}, {{primeiro_nome}}! Aqui é {{primeiro_nome_consultor}}, da Credios. Tentei te ligar agora há pouco e não consegui falar com você, tudo bem. Qual período costuma ser mais tranquilo, manhã ou tarde? Se preferir resolver por mensagem, também dá.`,

  "5": `{{saudacao}}, {{primeiro_nome}}! Tudo bem? Aqui é {{primeiro_nome_consultor}}, da Credios. A nossa conversa por vídeo é {{reuniao_quando}}, e quis me apresentar antes.

Já vi as informações que você passou. Tem algum ponto que você quer que eu leve preparado?`,

  "6": `{{saudacao}}, {{primeiro_nome}}! A nossa conversa é {{reuniao_quando}}, neste link: {{reuniao_link}}. Leva uns 15 minutos. Continua bom pra você? Se precisar mudar, me avisa por aqui e a gente remarca.`,

  "7": `Oi, {{primeiro_nome}}! Entrei na nossa conversa e a gente acabou não se encontrando. Acontece, sem problema nenhum. Quer escolher outro horário? É só tocar aqui: {{link_agenda}}

Se for mais fácil, te ligo direto, sem vídeo.`,

  "8": `{{primeiro_nome}}, foi muito bom conversar com você! Para ficar registrado: a ideia é um crédito de [valor] para [objetivo], com [o apartamento em Blumenau] em garantia. Desse total, [valor] quita [o financiamento atual]. Anotei tudo certo?`,

  "9": `O próximo passo são os documentos, {{primeiro_nome}}. Você envia por este link, aos poucos, no seu tempo: {{link_docs}}

Se for mais fácil, pode mandar por aqui mesmo. Você já tem a matrícula do imóvel em mãos?`,

  "10": `Claro, pode mandar por aqui! Foto ou PDF, como for mais fácil:

• Matrícula do imóvel, com todas as páginas. Pode ser a que você já tem, desde que dê para ler
• Capa do IPTU
• RG ou CNH, seu e do seu cônjuge
• Imposto de renda, declaração e recibo
• Extratos dos últimos 3 meses, da conta que você mais usa

Não precisa ser tudo de uma vez. Se algum for difícil, me avisa que a gente vê junto.`,

  "11": `{{primeiro_nome}}, para a análise seguir, [o banco pediu] mais um item: [extrato do financiamento atual]. Ele serve para [confirmar o valor que falta quitar] e sai [pelo aplicativo do banco]. Você consegue me mandar por aqui? Se for difícil, me avisa que vejo com eles uma alternativa.`,

  "12": `Oi, {{primeiro_nome}}! Tudo bem por aí? Juntar documento dá trabalho mesmo, então vim ver se posso facilitar. Qual deles está mais difícil de conseguir? Se quiser, me manda o que já tem e eu te digo o que falta.`,

  "13": `{{primeiro_nome}}, conferi os seus documentos e está tudo certo. Hoje o seu caso segue para [três] instituições que combinam com o seu perfil. A análise costuma levar uns 5 dias úteis. Te dou notícia até [quinta-feira], mesmo que ainda não tenha resposta.`,

  "14": `Oi, {{primeiro_nome}}! Passando para você não ficar sem notícia. Falei com [o banco] hoje e a análise continua em andamento, agora na parte de [avaliação do imóvel]. Da sua parte não falta nada. Volto a te falar até [segunda], combinado?`,

  "15": `{{primeiro_nome}}, tenho novidade: [a documentação foi aprovada]. A próxima etapa é [a vistoria do imóvel], e [alguém vai combinar a visita com você]. Assim que eu tiver a data, te aviso. Alguma dúvida sobre essa parte?`,

  "16": `{{primeiro_nome}}, chegou uma proposta para o seu caso:

• Valor: [valor]
• Na sua mão, já descontando a quitação: [valor]
• Prazo: [prazo] meses, tabela [Price ou SAC]
• Primeira parcela: [valor], com os seguros
• Taxa: [taxa], e custo total (CET) de [CET] ao ano

Te mando o PDF completo aqui. Quer que eu te ligue para explicar com calma ou prefere olhar primeiro?`,

  "17": `{{primeiro_nome}}, tive retorno do banco. Eles não chegam a [300 mil], mas aceitam analisar [250 mil], com parcela perto de [valor]. Ainda não é aprovação, é só para eu saber se sigo com eles. Esse valor resolve pra você?`,

  "18": `Oi, {{primeiro_nome}}. Fiz questão de te dar esse retorno: a análise terminou e, desta vez, a operação não foi aprovada. Sei que não era a resposta que você esperava, e agradeço a confiança de ter me passado tudo. Se algo mudar ou surgir outro imóvel, vou gostar de olhar de novo com você. Se quiser conversar, me chama.`,

  "19": `{{saudacao}}, {{primeiro_nome}}! Tudo bem? Aqui é {{primeiro_nome_consultor}}, da Credios. Da última vez a gente falou sobre [assunto em que pararam]. Isso ainda está nos seus planos ou prefere deixar para outro momento? As duas respostas me ajudam.`,

  "20": `Oi, {{primeiro_nome}}! Como não conseguimos nos falar, vou deixar o seu atendimento em pausa, para não ficar te mandando mensagem. Se quiser retomar, é só responder aqui, hoje ou daqui a alguns meses, que eu continuo de onde paramos. Um abraço!`,

  "21": `{{primeiro_nome}}, o crédito foi liberado! Parabéns, e muito bom ter feito esse caminho com você. A primeira parcela vence em [data] e a cobrança vem direto [do banco]. Guarde este número: se surgir dúvida sobre o contrato, pode me chamar.`,

  "22": `Oi, {{primeiro_nome}}! Posso te pedir um favor? Contar no Google como foi a sua experiência com a Credios. Ajuda quem está pesquisando e ainda não conhece a gente. Leva um minutinho: https://credios.com.br/avaliar`,

  "23": `Oi, {{primeiro_nome}}! Faz um mês que o seu crédito saiu e quis saber: está tudo certo com a parcela e o contrato? E se alguém próximo estiver pensando em usar o imóvel para conseguir crédito, pode passar o meu contato.`,

  C1: `{{saudacao}}, {{sindico}}! Tudo bem? Aqui é {{primeiro_nome_consultor}}, da Credios. Recebi a solicitação de crédito do {{nome}} e vou cuidar dela com você. Aqui a mesma equipe acompanha do começo ao fim: análise, proposta, assembleia e liberação.

Para eu entender melhor: qual é a obra ou a necessidade do condomínio hoje?`,

  C2: `{{sindico}}, o caminho tem quatro passos:

1. Você me conta a necessidade e o valor.
2. Analisamos os documentos do condomínio.
3. Apresentamos a proposta, com prazo e parcela.
4. A assembleia aprova, o contrato é assinado e o recurso é liberado.

Vocês já falaram sobre isso em alguma assembleia?`,

  C3: `{{sindico}}, para a análise do {{nome}} preciso destes documentos, e a administradora costuma ter quase todos:

• Cartão do CNPJ do condomínio
• Convenção, com as alterações
• Balancetes dos últimos 3 meses
• Extratos bancários dos últimos 3 meses, se o condomínio tiver conta própria
• Relatório detalhado da inadimplência

Se a conta é da administradora, não precisa de extrato: os balancetes já bastam. A ata de eleição do síndico e a ata que aprova o crédito ficam para depois da aprovação.

Quer que eu escreva um texto para você encaminhar à administradora?`,

  C4: `Oi, {{sindico}}! Passando para você não ficar sem notícia. Nossa equipe está na parte de [análise dos balancetes] do {{nome}}, e da sua parte [não falta nada]. Volto a te falar até [dia].`,

  C5: `{{sindico}}, saiu a proposta para o {{nome}}:

• Valor: [valor]
• Prazo: [prazo] meses
• Parcela: [valor] por mês, cerca de [valor] por unidade
• Taxa: [taxa] ao mês, e custo total (CET) de [CET] ao ano

Te mando o PDF completo. O próximo passo é a assembleia: preparo um resumo de uma página para os moradores e posso participar. Já tem ideia de data?`,

  C6: `{{saudacao}}, {{sindico}}! Tudo bem? Aqui é {{primeiro_nome_consultor}}, da Credios. Da última vez falamos sobre [assunto em que pararam]. Como ficou esse assunto no condomínio?`,

  C7: `{{sindico}}, o crédito do {{nome}} foi liberado! Foi um prazer fazer esse caminho com você. Se precisar de algum documento para prestar contas aos moradores, me chama que eu te ajudo.`,

  R1: `Claro! A Credios fica em Blumenau e é especializada em crédito com garantia de imóvel. CNPJ 55.986.282/0001-30, e os nossos números oficiais estão em credios.com.br/e-a-credios. Somos correspondentes: analisamos o seu caso, levamos para as instituições parceiras que combinam com ele e te acompanhamos até a assinatura.

Você não paga nada à Credios. Os custos da operação em si aparecem todos na proposta, antes de você decidir. Quer que eu explique algum ponto?`,

  R2: `Eles ficam nos sistemas da Credios, com acesso restrito à nossa equipe, e seguem apenas para as instituições que vão avaliar a sua solicitação. Se preferir, te digo quais são antes de enviar. Quer que seja assim?`,

  R3: `Agradeço por me contar. Isso não impede: os bancos estão acostumados a atender pessoas e empresas com restrição, porque muita gente usa este crédito justamente para trocar dívidas caras por uma só, mais barata e com prazo maior. Quem dá a resposta final é a análise do banco. A restrição está no seu nome ou no da empresa?`,

  R4: `Dá para analisar, sim. Nesse caso, o crédito novo quita o que falta do financiamento e o restante vem para você. Os dois juntos podem chegar a até 60% do valor do imóvel. Quanto falta pagar hoje, mais ou menos?`,

  R5: `Entendo. Essa foi a primeira resposta que chegou, e ainda espero [outras duas instituições]. Para eu só te trazer o que vale a pena: a partir de qual taxa ou parcela faria sentido pra você?`,

  R6: `Precisa, sim, {{sindico}}, porque o condomínio assume o compromisso em nome de todos. Mas isso não fica só por sua conta: preparo um resumo simples para os moradores e posso participar para tirar dúvidas. Quer que eu te mostre como fica esse resumo?`,
};
