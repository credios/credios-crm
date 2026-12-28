// Contrato de Parceria Comercial — modelo vigente.
//
// v3 (2026-10-13): passa a cobrir os DOIS produtos originados pela Credios —
// crédito com garantia de imóvel e crédito para condomínios — com a comissão
// de cada um. As versões 1 e 2 vivem no portal antigo (credios-parceiros) e
// nos contratos já assinados, que guardam o próprio texto.
//
// v4 (2026-10-13, decisões do owner): comissão de condomínio paga de UMA vez
// sobre o total contratado, mesmo com liberação em parcelas; representante
// legal do parceiro PJ identificado com CPF e declarando poderes.
//
// v5 (2026-12-04): mesma substância da v4 reescrita em linguagem simples —
// "você" no lugar de "o PARCEIRO", frases curtas, um assunto por cláusula e
// um resumo no topo com o que o parceiro procura (o que faz, quanto ganha,
// quando recebe, o que não pode, como sair). Nenhum termo de negócio mudou:
// percentuais, prazos, base de cálculo, devolução no condomínio, nota fiscal,
// LGPD, anticorrupção, rescisão e foro são os mesmos da v4.
//
// v6 (2026-12-04): o contrato é MONTADO pelos produtos do parceiro — CGI,
// condomínio ou os dois. Mesmo texto da v5; muda só o que depende do produto
// (objeto, resumo de quanto e quando recebe, cláusulas de comissão e a nota
// fiscal, que ficou neutra). Parceiro só de condomínio não assina nada de
// CGI. Incluir um produto depois = nova emissão completa, que substitui a
// anterior (6.4); até ela ser assinada, a anterior continua valendo.
// Os blocos da v6 também nunca mudam: mudou bloco → v7.
//
// v7 (2026-12-28, decisões do owner): tabela nova de comissão — imóvel por
// faixa (1,5% até R$ 1 milhão, inclusive; 2% acima, sobre o valor inteiro) e
// condomínio 3,5%. Quem tem percentual combinado no cadastro segue com o texto
// de percentual fixo da v6. Entram também: o objeto como prestação de serviço
// de intermediação por indicação, a cláusula de CPF e CNPJ (1.5) e a retirada
// de "Financiador" de tudo que é de condomínio, onde o crédito não é
// intermediado. O texto não diz quem concede o crédito ao condomínio: isso é
// declaração jurídica do owner. O resto é a v6, palavra por palavra.
//
// NUNCA edite o texto de uma versão já usada: contrato assinado guarda cópia
// do texto (corpo_html), mas a versão identifica o que o parceiro aceitou.
// Mudou cláusula → nova constante, novo número em VERSAO_MODELO.
//
// O gerador de PDF (pdf.ts) entende só <h1>, <h2>, <p> e <strong>.

export const VERSAO_MODELO = 7;

/** Contrato a partir desta versão cobre crédito para condomínios. */
export const VERSAO_MINIMA_CONDOMINIO = 3;

/** Produtos que um contrato de parceria pode cobrir. */
export const PRODUTOS_CONTRATO = ["CGI", "CONDOMINIO"] as const;
export type ProdutoContrato = (typeof PRODUTOS_CONTRATO)[number];

export function ehProdutoContrato(p: string): p is ProdutoContrato {
  return (PRODUTOS_CONTRATO as readonly string[]).includes(p);
}

/** Lista canônica (sem repetição, na ordem CGI → condomínio). */
export function normalizarProdutos(produtos: readonly string[]): ProdutoContrato[] {
  return PRODUTOS_CONTRATO.filter((p) => produtos.includes(p));
}

/**
 * O que um contrato cobre. v6 em diante grava os produtos; antes disso vale a
 * versão: v1/v2 (portal antigo) só CGI, v3 a v5 os dois.
 */
export function coberturaDoContrato(c: {
  versaoModelo: number;
  produtos?: readonly string[] | null;
}): ProdutoContrato[] {
  if (c.produtos && c.produtos.length > 0) return normalizarProdutos(c.produtos);
  if (c.versaoModelo >= 6) throw new Error("Contrato v6+ sem produtos gravados.");
  return c.versaoModelo >= VERSAO_MINIMA_CONDOMINIO ? ["CGI", "CONDOMINIO"] : ["CGI"];
}

export const CREDIOS = {
  razaoSocial: "Credios Serviços Ltda",
  cnpj: "55.986.282/0001-30",
  endereco: "Rua Ingo Hering, 20, Sala 803, Centro, Blumenau/SC, CEP 89010-205",
  emailParcerias: "parceiros@credios.com.br",
} as const;

/**
 * Percentual que os textos ATÉ A V6 imprimiam para quem não tinha o próprio.
 * Não é a tabela vigente: para calcular ou mostrar comissão, use
 * `regraDoParceiro` (src/lib/parceiros/comissao-regras.ts).
 */
export const COMISSAO_CGI_PADRAO_BPS = 300;
/** Idem, para condomínio: só os textos até a v6. */
export const COMISSAO_CONDOMINIO_BPS = 300;
export const PRAZO_CGI_DIAS_UTEIS = 10;
export const PRAZO_CONDOMINIO_DIAS_CORRIDOS = 10;

export const CONTRATO_MODELO_V3 = `
<h1>Contrato de Parceria Comercial — Programa de Parceiros Credios</h1>

<p><strong>CONTRATADA:</strong> {{credios.razaoSocial}}, pessoa jurídica de direito privado, inscrita no CNPJ sob nº {{credios.cnpj}}, com sede na {{credios.endereco}}, neste ato representada na forma de seu contrato social ("CREDIOS").</p>

<p><strong>PARCEIRO(A):</strong> {{parceiro.nome}}, inscrito(a) no CPF/CNPJ sob nº {{parceiro.documento}}{{parceiro.representante}}, e-mail {{parceiro.email}}, telefone {{parceiro.telefone}} ("PARCEIRO").</p>

<p>As partes acima qualificadas celebram o presente contrato, que se rege pelas cláusulas a seguir.</p>

<h2>1. Objeto</h2>
<p>1.1. Este contrato tem por objeto a indicação, pelo PARCEIRO, de potenciais clientes interessados em operações de crédito originadas pela CREDIOS, nas seguintes modalidades: (a) <strong>crédito com garantia de imóvel</strong> (home equity); e (b) <strong>crédito para condomínios</strong>.</p>
<p>1.2. O PARCEIRO pode indicar clientes apenas nas modalidades habilitadas em seu cadastro no Portal de Parceiros. A habilitação de cada modalidade é feita pela CREDIOS e pode ser revista a qualquer tempo, sem prejuízo das indicações já registradas.</p>
<p>1.3. A CREDIOS não é instituição financeira e não concede crédito. Atua como correspondente no País, nos termos da Resolução CMN nº 4.935/2021, perante as instituições financeiras parceiras, e como originadora das operações perante os demais financiadores, inclusive fundos de investimento em direitos creditórios e companhias securitizadoras ("Financiador"). A análise e a aprovação de cada operação cabem exclusivamente ao Financiador.</p>
<p>1.4. As indicações são feitas exclusivamente pelo Portal de Parceiros. Considera-se válida a indicação de cliente que, na data do registro, não possua indicação ou atendimento em andamento na CREDIOS. Havendo mais de uma indicação do mesmo cliente, prevalece a registrada primeiro. A indicação encerrada sem operação concluída perde a validade após 90 (noventa) dias do encerramento.</p>

<h2>2. Comissão — crédito com garantia de imóvel</h2>
<p>2.1. Pela indicação que resultar em operação de crédito com garantia de imóvel efetivamente liberada, o PARCEIRO faz jus a comissão de <strong>{{comissao.cgi}}% ({{comissao.cgiExtenso}})</strong> sobre o valor líquido da operação.</p>
<p>2.2. A comissão é devida somente após a liberação efetiva do crédito ao cliente e será paga em até {{comissao.cgiPrazo}} dias úteis contados da liberação.</p>

<h2>3. Comissão — crédito para condomínios</h2>
<p>3.1. Pela indicação que resultar em operação de crédito para condomínio, o PARCEIRO faz jus a comissão fixa de <strong>{{comissao.condominio}}% ({{comissao.condominioExtenso}})</strong> sobre o valor líquido do crédito liberado ao condomínio.</p>
<p>3.2. A comissão será paga em até {{comissao.condominioPrazo}} dias corridos contados da assinatura do contrato de crédito entre o condomínio e o Financiador.</p>
<p>3.3. Se, assinado o contrato de crédito, o crédito não vier a ser liberado ao condomínio, por qualquer motivo, a comissão não será devida, e o valor eventualmente já pago será restituído pelo PARCEIRO ou compensado com comissões futuras.</p>

<h2>4. Regras comuns às comissões</h2>
<p>4.1. Entende-se por valor líquido o montante efetivamente creditado ao cliente pelo Financiador, já deduzidos tributos, tarifas, seguros, custos de registro e demais encargos retidos por ocasião da liberação, bem como valores destinados à quitação de dívidas vinculadas à própria operação.</p>
<p>4.2. Não é devida comissão sobre operações não concluídas, recusadas pelo Financiador ou desistidas pelo cliente, em qualquer estágio.</p>
<p>4.3. O pagamento é feito por transferência à chave PIX ou conta de titularidade do PARCEIRO informada à CREDIOS. Sendo o PARCEIRO pessoa jurídica, o pagamento fica condicionado à emissão da respectiva nota fiscal, e o prazo de pagamento conta-se do recebimento da nota quando este for posterior aos marcos das cláusulas 2.2 e 3.2.</p>
<p>4.4. Cada parte responde pelos tributos incidentes sobre suas próprias receitas. A CREDIOS efetuará as retenções exigidas pela legislação.</p>
<p>4.5. Os percentuais deste contrato valem para as indicações registradas durante sua vigência. Alteração de percentual depende de novo instrumento aceito pelo PARCEIRO e não alcança operações já liberadas ou contratadas.</p>

<h2>5. Obrigações do parceiro</h2>
<p>5.1. O PARCEIRO obriga-se a: (a) prestar informações verdadeiras e completas sobre os clientes indicados; (b) não cobrar nem receber do cliente qualquer valor em razão da indicação ou da operação; (c) não prometer aprovação, taxa, prazo ou condição em nome da CREDIOS ou do Financiador; (d) não usar a marca Credios em material próprio sem autorização prévia e escrita; e (e) informar ao cliente que atua como parceiro indicador, sem poderes de representação.</p>
<p>5.2. O PARCEIRO declara conhecer e cumprir a Lei nº 12.846/2013 (anticorrupção) e a Lei nº 9.613/1998 (prevenção à lavagem de dinheiro), comprometendo-se a não oferecer vantagem indevida a qualquer pessoa e a comunicar à CREDIOS qualquer indício de fraude ou irregularidade de que tenha conhecimento em operação indicada.</p>

<h2>6. Não exclusividade e independência</h2>
<p>6.1. Esta parceria não estabelece exclusividade, vínculo empregatício, societário, de agência ou de representação comercial entre as partes. O PARCEIRO atua com autonomia, por sua conta e risco, sem subordinação, metas ou horário.</p>

<h2>7. Proteção de dados e confidencialidade</h2>
<p>7.1. O PARCEIRO declara que, antes de cada indicação, informou o cliente e obteve sua autorização para compartilhar com a CREDIOS os dados pessoais necessários à análise e à intermediação do crédito, nos termos da Lei nº 13.709/2018 (LGPD), e que guardará comprovação dessa autorização.</p>
<p>7.2. Cada parte é controladora independente dos dados que trata e responde pelo próprio tratamento. A CREDIOS trata os dados dos clientes indicados para a finalidade de análise, intermediação e formalização do crédito, conforme sua Política de Privacidade.</p>
<p>7.3. As partes manterão em sigilo as informações não públicas a que tiverem acesso em razão desta parceria, inclusive após sua extinção, e comunicarão uma à outra, sem demora, qualquer incidente de segurança que envolva dados de clientes indicados.</p>

<h2>8. Vigência e rescisão</h2>
<p>8.1. Este contrato vigora por prazo indeterminado a partir da assinatura eletrônica do PARCEIRO.</p>
<p>8.2. Qualquer das partes pode rescindi-lo a qualquer tempo, mediante notificação escrita, inclusive por e-mail, sem ônus, ressalvado o pagamento das comissões relativas a indicações registradas até a data da rescisão que venham a resultar em operação concluída.</p>
<p>8.3. A CREDIOS pode suspender o acesso do PARCEIRO ao Portal em caso de descumprimento deste contrato ou de indício de fraude, sem prejuízo das comissões já devidas.</p>
<p>8.4. Este instrumento substitui e consolida eventual contrato de parceria anterior entre as partes, preservados os direitos relativos a operações indicadas na vigência do instrumento anterior.</p>

<h2>9. Disposições gerais</h2>
<p>9.1. As partes reconhecem a validade da assinatura eletrônica deste instrumento, nos termos do art. 10, §2º, da Medida Provisória nº 2.200-2/2001 e da Lei nº 14.063/2020, e aceitam como prova de autoria e integridade a confirmação por código enviado ao e-mail do signatário e a trilha de auditoria que acompanha o documento.</p>
<p>9.2. A tolerância de uma parte quanto ao descumprimento de qualquer cláusula não implica renúncia nem novação.</p>
<p>9.3. Fica eleito o foro da Comarca de Blumenau/SC para dirimir controvérsias oriundas deste contrato.</p>

<p class="signature-date">Blumenau/SC, {{contrato.data}}.</p>
`;

export const CONTRATO_MODELO_V4 = `
<h1>Contrato de Parceria Comercial — Programa de Parceiros Credios</h1>

<p><strong>CONTRATADA:</strong> {{credios.razaoSocial}}, pessoa jurídica de direito privado, inscrita no CNPJ sob nº {{credios.cnpj}}, com sede na {{credios.endereco}}, neste ato representada na forma de seu contrato social ("CREDIOS").</p>

<p><strong>PARCEIRO(A):</strong> {{parceiro.nome}}, inscrito(a) no CPF/CNPJ sob nº {{parceiro.documento}}{{parceiro.representante}}, e-mail {{parceiro.email}}, telefone {{parceiro.telefone}} ("PARCEIRO").</p>

<p>As partes acima qualificadas celebram o presente contrato, que se rege pelas cláusulas a seguir.</p>

<h2>1. Objeto</h2>
<p>1.1. Este contrato tem por objeto a indicação, pelo PARCEIRO, de potenciais clientes interessados em operações de crédito originadas pela CREDIOS, nas seguintes modalidades: (a) <strong>crédito com garantia de imóvel</strong> (home equity); e (b) <strong>crédito para condomínios</strong>.</p>
<p>1.2. O PARCEIRO pode indicar clientes apenas nas modalidades habilitadas em seu cadastro no Portal de Parceiros. A habilitação de cada modalidade é feita pela CREDIOS e pode ser revista a qualquer tempo, sem prejuízo das indicações já registradas.</p>
<p>1.3. A CREDIOS não é instituição financeira e não concede crédito. Atua como correspondente no País, nos termos da Resolução CMN nº 4.935/2021, perante as instituições financeiras parceiras, e como originadora das operações perante os demais financiadores, inclusive fundos de investimento em direitos creditórios e companhias securitizadoras ("Financiador"). A análise e a aprovação de cada operação cabem exclusivamente ao Financiador.</p>
<p>1.4. As indicações são feitas exclusivamente pelo Portal de Parceiros. Considera-se válida a indicação de cliente que, na data do registro, não possua indicação ou atendimento em andamento na CREDIOS. Havendo mais de uma indicação do mesmo cliente, prevalece a registrada primeiro. A indicação encerrada sem operação concluída perde a validade após 90 (noventa) dias do encerramento.</p>

<h2>2. Comissão — crédito com garantia de imóvel</h2>
<p>2.1. Pela indicação que resultar em operação de crédito com garantia de imóvel efetivamente liberada, o PARCEIRO faz jus a comissão de <strong>{{comissao.cgi}}% ({{comissao.cgiExtenso}})</strong> sobre o valor líquido da operação.</p>
<p>2.2. A comissão é devida somente após a liberação efetiva do crédito ao cliente e será paga em até {{comissao.cgiPrazo}} dias úteis contados da liberação.</p>

<h2>3. Comissão — crédito para condomínios</h2>
<p>3.1. Pela indicação que resultar em operação de crédito para condomínio, o PARCEIRO faz jus a comissão fixa de <strong>{{comissao.condominio}}% ({{comissao.condominioExtenso}})</strong> sobre o valor líquido total do crédito contratado pelo condomínio.</p>
<p>3.2. A comissão será paga de uma única vez, em até {{comissao.condominioPrazo}} dias corridos contados da assinatura do contrato de crédito entre o condomínio e o Financiador, ainda que a liberação do crédito ao condomínio ocorra em parcelas.</p>
<p>3.3. Se, assinado o contrato de crédito, o crédito não vier a ser liberado ao condomínio, por qualquer motivo, a comissão não será devida, e o valor já pago será restituído pelo PARCEIRO ou compensado com comissões futuras. Sendo o crédito liberado apenas em parte, em caráter definitivo, a comissão será recalculada sobre o valor líquido efetivamente liberado, com restituição ou compensação da diferença.</p>

<h2>4. Regras comuns às comissões</h2>
<p>4.1. Entende-se por valor líquido o montante efetivamente creditado ao cliente pelo Financiador, já deduzidos tributos, tarifas, seguros, custos de registro e demais encargos retidos por ocasião da liberação, bem como valores destinados à quitação de dívidas vinculadas à própria operação.</p>
<p>4.2. Não é devida comissão sobre operações não concluídas, recusadas pelo Financiador ou desistidas pelo cliente, em qualquer estágio.</p>
<p>4.3. O pagamento é feito por transferência à chave PIX ou conta de titularidade do PARCEIRO informada à CREDIOS. Sendo o PARCEIRO pessoa jurídica, o pagamento fica condicionado à emissão da respectiva nota fiscal, e o prazo de pagamento conta-se do recebimento da nota quando este for posterior aos marcos das cláusulas 2.2 e 3.2.</p>
<p>4.4. Cada parte responde pelos tributos incidentes sobre suas próprias receitas. A CREDIOS efetuará as retenções exigidas pela legislação.</p>
<p>4.5. Os percentuais deste contrato valem para as indicações registradas durante sua vigência. Alteração de percentual depende de novo instrumento aceito pelo PARCEIRO e não alcança operações já liberadas ou contratadas.</p>

<h2>5. Obrigações do parceiro</h2>
<p>5.1. O PARCEIRO obriga-se a: (a) prestar informações verdadeiras e completas sobre os clientes indicados; (b) não cobrar nem receber do cliente qualquer valor em razão da indicação ou da operação; (c) não prometer aprovação, taxa, prazo ou condição em nome da CREDIOS ou do Financiador; (d) não usar a marca Credios em material próprio sem autorização prévia e escrita; e (e) informar ao cliente que atua como parceiro indicador, sem poderes de representação.</p>
<p>5.2. O PARCEIRO declara conhecer e cumprir a Lei nº 12.846/2013 (anticorrupção) e a Lei nº 9.613/1998 (prevenção à lavagem de dinheiro), comprometendo-se a não oferecer vantagem indevida a qualquer pessoa e a comunicar à CREDIOS qualquer indício de fraude ou irregularidade de que tenha conhecimento em operação indicada.</p>

<h2>6. Não exclusividade e independência</h2>
<p>6.1. Esta parceria não estabelece exclusividade, vínculo empregatício, societário, de agência ou de representação comercial entre as partes. O PARCEIRO atua com autonomia, por sua conta e risco, sem subordinação, metas ou horário.</p>

<h2>7. Proteção de dados e confidencialidade</h2>
<p>7.1. O PARCEIRO declara que, antes de cada indicação, informou o cliente e obteve sua autorização para compartilhar com a CREDIOS os dados pessoais necessários à análise e à intermediação do crédito, nos termos da Lei nº 13.709/2018 (LGPD), e que guardará comprovação dessa autorização.</p>
<p>7.2. Cada parte é controladora independente dos dados que trata e responde pelo próprio tratamento. A CREDIOS trata os dados dos clientes indicados para a finalidade de análise, intermediação e formalização do crédito, conforme sua Política de Privacidade.</p>
<p>7.3. As partes manterão em sigilo as informações não públicas a que tiverem acesso em razão desta parceria, inclusive após sua extinção, e comunicarão uma à outra, sem demora, qualquer incidente de segurança que envolva dados de clientes indicados.</p>

<h2>8. Vigência e rescisão</h2>
<p>8.1. Este contrato vigora por prazo indeterminado a partir da assinatura eletrônica do PARCEIRO.</p>
<p>8.2. Qualquer das partes pode rescindi-lo a qualquer tempo, mediante notificação escrita, inclusive por e-mail, sem ônus, ressalvado o pagamento das comissões relativas a indicações registradas até a data da rescisão que venham a resultar em operação concluída.</p>
<p>8.3. A CREDIOS pode suspender o acesso do PARCEIRO ao Portal em caso de descumprimento deste contrato ou de indício de fraude, sem prejuízo das comissões já devidas.</p>
<p>8.4. Este instrumento substitui e consolida eventual contrato de parceria anterior entre as partes, preservados os direitos relativos a operações indicadas na vigência do instrumento anterior.</p>

<h2>9. Disposições gerais</h2>
<p>9.1. As partes reconhecem a validade da assinatura eletrônica deste instrumento, nos termos do art. 10, §2º, da Medida Provisória nº 2.200-2/2001 e da Lei nº 14.063/2020, e aceitam como prova de autoria e integridade a confirmação por código enviado ao e-mail do signatário e a trilha de auditoria que acompanha o documento.</p>
<p>9.2. Sendo o PARCEIRO pessoa jurídica, a pessoa que assina este instrumento declara, sob as penas da lei, ser seu representante legal ou procurador com poderes para obrigá-la.</p>
<p>9.3. A tolerância de uma parte quanto ao descumprimento de qualquer cláusula não implica renúncia nem novação.</p>
<p>9.4. Fica eleito o foro da Comarca de Blumenau/SC para dirimir controvérsias oriundas deste contrato.</p>

<p class="signature-date">Blumenau/SC, {{contrato.data}}.</p>
`;

export const CONTRATO_MODELO_V5 = `
<h1>Contrato de Parceria — Programa de Parceiros Credios</h1>

<p><strong>CREDIOS:</strong> {{credios.razaoSocial}}, CNPJ {{credios.cnpj}}, com sede na {{credios.endereco}}, representada na forma do seu contrato social.</p>

<p><strong>PARCEIRO ("você"):</strong> {{parceiro.nome}}, inscrito(a) no CPF/CNPJ sob nº {{parceiro.documento}}{{parceiro.representante}}, e-mail {{parceiro.email}}, telefone {{parceiro.telefone}}.</p>

<h2>Resumo</h2>
<p><strong>O que você faz:</strong> indica clientes pelo Portal de Parceiros.</p>
<p><strong>Quanto recebe:</strong> {{comissao.cgi}}% do valor líquido liberado (crédito com garantia de imóvel) e {{comissao.condominio}}% do valor líquido contratado (crédito para condomínio).</p>
<p><strong>Quando recebe:</strong> até {{comissao.cgiPrazo}} dias úteis após a liberação (imóvel) ou até {{comissao.condominioPrazo}} dias corridos após a assinatura do contrato de crédito (condomínio).</p>
<p><strong>O que não pode:</strong> cobrar do cliente, prometer aprovação, taxa ou prazo, ou falar em nome da Credios.</p>
<p><strong>Como sair:</strong> avise por e-mail, quando quiser, sem multa.</p>
<p>As regras completas estão nas cláusulas abaixo.</p>

<h2>1. A parceria</h2>
<p>1.1. Você indica clientes à Credios pelo Portal de Parceiros, nas modalidades liberadas no seu cadastro: crédito com garantia de imóvel (home equity) e/ou crédito para condomínio. A Credios pode mudar as modalidades liberadas a qualquer tempo, sem afetar indicações já registradas.</p>
<p>1.2. Vale a indicação de cliente que, na data do registro, não tenha outra indicação ou atendimento em andamento na Credios. Se o mesmo cliente for indicado mais de uma vez, vale a primeira. Indicação encerrada sem operação perde a validade 90 (noventa) dias depois.</p>
<p>1.3. A Credios não é instituição financeira e não concede crédito. Atua como correspondente no País das instituições financeiras (Resolução CMN nº 4.935/2021) e como originadora para os demais financiadores, como fundos de investimento e securitizadoras ("Financiador"). Só o Financiador aprova cada operação.</p>

<h2>2. Comissão</h2>
<p>2.1. <strong>Crédito com garantia de imóvel:</strong> {{comissao.cgi}}% ({{comissao.cgiExtenso}}) sobre o valor líquido liberado ao cliente, pago em até {{comissao.cgiPrazo}} dias úteis após a liberação.</p>
<p>2.2. <strong>Crédito para condomínio:</strong> {{comissao.condominio}}% ({{comissao.condominioExtenso}}) sobre o valor líquido total contratado, pago de uma só vez em até {{comissao.condominioPrazo}} dias corridos após a assinatura do contrato de crédito com o Financiador, ainda que o crédito seja liberado em parcelas. Se o crédito não for liberado, você devolve a comissão ou ela é descontada das próximas; se for liberado só em parte, de forma definitiva, ela é recalculada sobre o valor liberado, e a diferença é devolvida ou descontada.</p>
<p>2.3. Valor líquido é o que o Financiador deposita para o cliente, já descontados tributos, tarifas, seguros, custos de registro, demais encargos da liberação e valores usados para quitar dívidas da própria operação.</p>
<p>2.4. Operação não concluída, recusada ou desistida, em qualquer fase, não gera comissão.</p>
<p>2.5. O pagamento é feito por PIX ou transferência para conta em seu nome. Pessoa jurídica recebe mediante nota fiscal; se a nota chegar depois da liberação ou da assinatura do contrato de crédito, o prazo conta do recebimento dela.</p>
<p>2.6. Cada parte paga os próprios tributos; a Credios faz as retenções exigidas por lei.</p>
<p>2.7. Valem os percentuais do contrato em vigor na data da indicação. Eles só mudam por novo contrato aceito por você e nunca alcançam operações já liberadas ou contratadas.</p>

<h2>3. Seus compromissos</h2>
<p>3.1. Dar informações verdadeiras e completas sobre os clientes indicados.</p>
<p>3.2. Não cobrar nem receber nada do cliente pela indicação ou pela operação.</p>
<p>3.3. Não prometer aprovação, taxa, prazo ou condição em nome da Credios ou do Financiador.</p>
<p>3.4. Não usar a marca Credios sem autorização por escrito.</p>
<p>3.5. Informar ao cliente que você é parceiro indicador, sem poderes para representar a Credios.</p>
<p>3.6. Cumprir a Lei Anticorrupção (nº 12.846/2013) e a Lei de Lavagem de Dinheiro (nº 9.613/1998), não oferecer vantagem indevida a ninguém e avisar a Credios de qualquer indício de fraude ou irregularidade em operação indicada.</p>

<h2>4. Dados dos clientes</h2>
<p>4.1. Antes de indicar, você informa o cliente, obtém a autorização dele para compartilhar os dados com a Credios para a análise do crédito e guarda a prova dessa autorização (Lei nº 13.709/2018 — LGPD).</p>
<p>4.2. Cada parte responde pelos dados que trata, como controladora independente. A Credios usa os dados dos clientes indicados só para analisar, intermediar e formalizar o crédito, conforme sua Política de Privacidade.</p>
<p>4.3. As partes guardam sigilo sobre as informações não públicas da parceria, mesmo depois do fim dela, e avisam uma à outra, sem demora, de qualquer incidente de segurança com dados de clientes.</p>

<h2>5. Independência</h2>
<p>5.1. A parceria não é exclusiva e não cria vínculo de emprego, sociedade, agência ou representação comercial. Você atua com autonomia, por sua conta e risco, sem subordinação, metas ou horário.</p>

<h2>6. Duração e encerramento</h2>
<p>6.1. O contrato vale a partir da sua assinatura, sem prazo final.</p>
<p>6.2. Qualquer parte pode encerrá-lo a qualquer momento, por escrito (vale e-mail), sem multa. Você continua recebendo a comissão das indicações registradas até o encerramento que virarem operação concluída.</p>
<p>6.3. A Credios pode suspender seu acesso ao Portal em caso de descumprimento ou indício de fraude, sem prejuízo das comissões já devidas.</p>
<p>6.4. Este contrato substitui qualquer contrato de parceria anterior entre as partes, mantidos os direitos das operações indicadas na vigência do anterior.</p>

<h2>7. Disposições finais</h2>
<p>7.1. As partes reconhecem a validade da assinatura eletrônica (art. 10, §2º, da MP nº 2.200-2/2001 e Lei nº 14.063/2020) e aceitam como prova de autoria e integridade o código enviado ao e-mail de quem assina e a trilha de auditoria anexa.</p>
<p>7.2. Sendo o PARCEIRO pessoa jurídica, quem assina declara, sob as penas da lei, ser seu representante legal ou procurador com poderes para obrigá-la.</p>
<p>7.3. Tolerar um descumprimento não significa abrir mão da regra nem alterar o contrato.</p>
<p>7.4. Fica eleito o foro da Comarca de Blumenau/SC.</p>

<p class="signature-date">Blumenau/SC, {{contrato.data}}.</p>
`;

// ── v6: blocos montados por produto ─────────────────────────────────────────
// Parágrafos SEM número: a montagem numera as cláusulas, assim nunca sobra
// "2.2" sem "2.1". Só <h1>, <h2>, <p> e <strong> (limite do pdf.ts).

const V6_CABECALHO = `<h1>Contrato de Parceria — Programa de Parceiros Credios</h1>

<p><strong>CREDIOS:</strong> {{credios.razaoSocial}}, CNPJ {{credios.cnpj}}, com sede na {{credios.endereco}}, representada na forma do seu contrato social.</p>

<p><strong>PARCEIRO ("você"):</strong> {{parceiro.nome}}, inscrito(a) no CPF/CNPJ sob nº {{parceiro.documento}}{{parceiro.representante}}, e-mail {{parceiro.email}}, telefone {{parceiro.telefone}}.</p>`;

type Bloco = { so?: ProdutoContrato; texto: string };

export const MODULOS_V6 = {
  resumo: {
    faz: {
      ambos: "indica clientes pelo Portal de Parceiros.",
      CGI: "indica clientes pelo Portal de Parceiros.",
      CONDOMINIO: "indica condomínios pelo Portal de Parceiros.",
    },
    quanto: {
      ambos:
        "{{comissao.cgi}}% do valor líquido liberado (crédito com garantia de imóvel) e {{comissao.condominio}}% do valor líquido contratado (crédito para condomínio).",
      CGI: "{{comissao.cgi}}% do valor líquido liberado ao cliente.",
      CONDOMINIO: "{{comissao.condominio}}% do valor líquido contratado pelo condomínio.",
    },
    quando: {
      ambos:
        "até {{comissao.cgiPrazo}} dias úteis após a liberação (imóvel) ou até {{comissao.condominioPrazo}} dias corridos após a assinatura do contrato de crédito (condomínio).",
      CGI: "até {{comissao.cgiPrazo}} dias úteis após a liberação do crédito.",
      CONDOMINIO: "até {{comissao.condominioPrazo}} dias corridos após a assinatura do contrato de crédito.",
    },
    naoPode: "cobrar do cliente, prometer aprovação, taxa ou prazo, ou falar em nome da Credios.",
    sair: "avise por e-mail, quando quiser, sem multa.",
  },
  objeto: {
    ambos:
      "Você indica clientes à Credios pelo Portal de Parceiros. Este contrato cobre duas modalidades: crédito com garantia de imóvel (home equity) e crédito para condomínio.",
    CGI: "Você indica clientes à Credios pelo Portal de Parceiros. Este contrato cobre uma modalidade: crédito com garantia de imóvel (home equity).",
    CONDOMINIO:
      "Você indica condomínios à Credios pelo Portal de Parceiros. Este contrato cobre uma modalidade: crédito para condomínio.",
  },
  parceria: [
    {
      texto:
        "Para incluir outra modalidade, a Credios emite nova versão deste contrato, que você assina pelo Portal; até lá, esta continua valendo. A Credios pode suspender uma modalidade a qualquer tempo, sem afetar indicações já registradas.",
    },
    {
      texto:
        "Vale a indicação de cliente que, na data do registro, não tenha outra indicação ou atendimento em andamento na Credios. Se o mesmo cliente for indicado mais de uma vez, vale a primeira. Indicação encerrada sem operação perde a validade 90 (noventa) dias depois.",
    },
  ] as Bloco[],
  naoInstituicao: {
    comCgi:
      "A Credios não é instituição financeira e não concede crédito. Atua como correspondente no País das instituições financeiras (Resolução CMN nº 4.935/2021) e como originadora para os demais financiadores, como fundos de investimento e securitizadoras (\"Financiador\"). Só o Financiador aprova cada operação.",
    soCondominio:
      "A Credios não é instituição financeira. O crédito para condomínio é concedido por um financiador parceiro (\"Financiador\"), que aprova cada operação.",
  },
  comissao: [
    {
      so: "CGI",
      texto:
        "<strong>Crédito com garantia de imóvel:</strong> {{comissao.cgi}}% ({{comissao.cgiExtenso}}) sobre o valor líquido liberado ao cliente, pago em até {{comissao.cgiPrazo}} dias úteis após a liberação.",
    },
    {
      so: "CONDOMINIO",
      texto:
        "<strong>Crédito para condomínio:</strong> {{comissao.condominio}}% ({{comissao.condominioExtenso}}) sobre o valor líquido total contratado, pago de uma só vez em até {{comissao.condominioPrazo}} dias corridos após a assinatura do contrato de crédito com o Financiador, ainda que o crédito seja liberado em parcelas. Se o crédito não for liberado, você devolve a comissão ou ela é descontada das próximas; se for liberado só em parte, de forma definitiva, ela é recalculada sobre o valor liberado, e a diferença é devolvida ou descontada.",
    },
    {
      texto:
        "Valor líquido é o que o Financiador deposita para o cliente, já descontados tributos, tarifas, seguros, custos de registro, demais encargos da liberação e valores usados para quitar dívidas da própria operação.",
    },
    { texto: "Operação não concluída, recusada ou desistida, em qualquer fase, não gera comissão." },
    {
      texto:
        "O pagamento é feito por PIX ou transferência para conta em seu nome. Pessoa jurídica recebe mediante nota fiscal; se a nota chegar depois do início do prazo de pagamento, o prazo conta do recebimento dela.",
    },
    { texto: "Cada parte paga os próprios tributos; a Credios faz as retenções exigidas por lei." },
    {
      texto:
        "Valem os percentuais do contrato em vigor na data da indicação. Eles só mudam por novo contrato aceito por você e nunca alcançam operações já liberadas ou contratadas.",
    },
  ] as Bloco[],
} as const;

// Seções 3 a 7: iguais à v5, palavra por palavra (já numeradas).
const V6_FIXO = CONTRATO_MODELO_V5.slice(
  CONTRATO_MODELO_V5.indexOf("<h2>3. Seus compromissos</h2>"),
).trim();

function chave(produtos: ProdutoContrato[]): "ambos" | ProdutoContrato {
  return produtos.length === 2 ? "ambos" : produtos[0]!;
}

function numerar(secao: number, paragrafos: string[]): string {
  return paragrafos.map((t, i) => `<p>${secao}.${i + 1}. ${t}</p>`).join("\n");
}

function produtosDoModelo(entrada: readonly string[]): ProdutoContrato[] {
  const produtos = normalizarProdutos(entrada);
  if (produtos.length === 0 || produtos.length !== new Set(entrada).size) {
    throw new Error(`Produtos inválidos para o contrato: ${entrada.join(", ") || "(nenhum)"}`);
  }
  return produtos;
}

/** Esqueleto comum da v6 e da v7: cabeçalho, resumo, seções 1 e 2 e o fixo. */
function montar(partes: {
  resumo: { faz: string; quanto: string; quando: string; naoPode: string; sair: string };
  parceria: string[];
  comissao: string[];
  fixo: string;
}): string {
  const r = partes.resumo;
  const resumo = [
    `<p><strong>O que você faz:</strong> ${r.faz}</p>`,
    `<p><strong>Quanto recebe:</strong> ${r.quanto}</p>`,
    `<p><strong>Quando recebe:</strong> ${r.quando}</p>`,
    `<p><strong>O que não pode:</strong> ${r.naoPode}</p>`,
    `<p><strong>Como sair:</strong> ${r.sair}</p>`,
    "<p>As regras completas estão nas cláusulas abaixo.</p>",
  ].join("\n");

  return `
${V6_CABECALHO}

<h2>Resumo</h2>
${resumo}

<h2>1. A parceria</h2>
${numerar(1, partes.parceria)}

<h2>2. Comissão</h2>
${numerar(2, partes.comissao)}

${partes.fixo}
`;
}

/** Texto da v6 para os produtos dados (com os campos {{...}} por preencher). */
export function montarModeloV6(produtosEntrada: readonly string[]): string {
  const produtos = produtosDoModelo(produtosEntrada);
  const k = chave(produtos);
  const m = MODULOS_V6;
  const cobre = (b: Bloco) => !b.so || produtos.includes(b.so);
  return montar({
    resumo: {
      faz: m.resumo.faz[k],
      quanto: m.resumo.quanto[k],
      quando: m.resumo.quando[k],
      naoPode: m.resumo.naoPode,
      sair: m.resumo.sair,
    },
    parceria: [
      m.objeto[k],
      ...m.parceria.filter(cobre).map((b) => b.texto),
      produtos.includes("CGI") ? m.naoInstituicao.comCgi : m.naoInstituicao.soCondominio,
    ],
    comissao: m.comissao.filter(cobre).map((b) => b.texto),
    fixo: V6_FIXO,
  });
}

// ── v7: tabela nova, CPF/CNPJ e condomínio sem "Financiador" ────────────────
// Só o que muda em relação à v6; o que não está aqui sai dos blocos da v6.
// A cláusula e o resumo de CGI têm duas redações (percentual fixo ou faixas):
// o modelo traz {{regra.cgi…}} e a mescla escolhe pela regra do parceiro.

export const MODULOS_V7 = {
  resumo: {
    quanto: {
      ambos:
        "{{regra.cgiResumoAmbos}} (crédito com garantia de imóvel) e {{condominio.pct}}% do valor líquido contratado (crédito para condomínio).",
      CGI: "{{regra.cgiResumo}}.",
      CONDOMINIO: "{{condominio.pct}}% do valor líquido contratado pelo condomínio.",
    },
  },
  objeto: {
    ambos:
      "Este é um contrato de prestação de serviço de intermediação por indicação: você indica clientes à Credios pelo Portal de Parceiros e recebe a comissão prevista na cláusula 2. Ele cobre duas modalidades: crédito com garantia de imóvel (home equity) e crédito para condomínio.",
    CGI: "Este é um contrato de prestação de serviço de intermediação por indicação: você indica clientes à Credios pelo Portal de Parceiros e recebe a comissão prevista na cláusula 2. Ele cobre uma modalidade: crédito com garantia de imóvel (home equity).",
    CONDOMINIO:
      "Este é um contrato de prestação de serviço de intermediação por indicação: você indica condomínios à Credios pelo Portal de Parceiros e recebe a comissão prevista na cláusula 2. Ele cobre uma modalidade: crédito para condomínio.",
  },
  naoInstituicao: {
    ambos:
      "A Credios não é instituição financeira. No crédito com garantia de imóvel, ela atua como correspondente no País das instituições financeiras (Resolução CMN nº 4.935/2021) e como originadora para os demais financiadores, como fundos de investimento e securitizadoras (\"Financiador\"). Só o Financiador concede o crédito e aprova cada operação dessa modalidade. No crédito para condomínio, cada operação depende de análise e aprovação.",
    CGI: MODULOS_V6.naoInstituicao.comCgi,
    CONDOMINIO:
      "A Credios não é instituição financeira. Cada operação depende de análise e aprovação.",
  },
  cpfCnpj:
    "A parceria é, de preferência, com pessoa jurídica cuja atividade inclua a intermediação de negócios. Pessoa física também é aceita no início. Se o volume de operações se tornar considerável, a Credios pode exigir um CNPJ para a emissão de nota fiscal e avisa você por escrito. A comissão das operações já indicadas continua devida.",
  /** Por tipo de regra (RegraComissao["tipo"]). A redação fixa é a da v6. */
  regraCgi: {
    fixa: {
      cgiResumo: "{{cgi.pct}}% do valor líquido liberado ao cliente",
      cgiResumoAmbos: "{{cgi.pct}}% do valor líquido liberado",
      cgiClausula:
        "<strong>Crédito com garantia de imóvel:</strong> {{cgi.pct}}% ({{cgi.extenso}}) sobre o valor líquido liberado ao cliente, pago em até {{comissao.cgiPrazo}} dias úteis após a liberação.",
    },
    faixas: {
      cgiResumo:
        "{{cgi.ate.pct}}% do valor líquido liberado ao cliente, ou {{cgi.acima.pct}}% se ele passar de {{cgi.limite}}",
      cgiResumoAmbos:
        "{{cgi.ate.pct}}% do valor líquido liberado, ou {{cgi.acima.pct}}% se ele passar de {{cgi.limite}}",
      cgiClausula:
        "<strong>Crédito com garantia de imóvel:</strong> {{cgi.ate.pct}}% ({{cgi.ate.extenso}}) sobre o valor líquido liberado ao cliente, quando esse valor for de até {{cgi.limite}}, inclusive; ou {{cgi.acima.pct}}% ({{cgi.acima.extenso}}), quando passar de {{cgi.limite}}. O percentual da faixa vale para o valor líquido inteiro da operação, e não só para a parte acima do limite. Exemplo: valor líquido de {{cgi.limite}} gera comissão de {{cgi.ate.exemplo}}; valor líquido de {{cgi.acima.base}} gera comissão de {{cgi.acima.exemplo}}. A comissão é paga em até {{comissao.cgiPrazo}} dias úteis após a liberação.",
    },
  },
  comissaoCondominio:
    "<strong>Crédito para condomínio:</strong> {{condominio.pct}}% ({{condominio.extenso}}) sobre o valor líquido total contratado, pago de uma só vez em até {{comissao.condominioPrazo}} dias corridos após a assinatura do contrato de crédito, ainda que o crédito seja liberado em parcelas. Se o crédito não for liberado, você devolve a comissão ou ela é descontada das próximas; se for liberado só em parte, de forma definitiva, ela é recalculada sobre o valor liberado, e a diferença é devolvida ou descontada.",
  valorLiquido: {
    comFinanciador: MODULOS_V6.comissao[2]!.texto,
    // Serve aos dois produtos: não diz quem deposita.
    neutro:
      "Valor líquido é o valor efetivamente depositado para o cliente, já descontados tributos, tarifas, seguros, custos de registro, demais encargos da liberação e valores usados para quitar dívidas da própria operação.",
  },
  /** Operação não concluída, pagamento, tributos e vigência do percentual: v6. */
  comissaoComum: MODULOS_V6.comissao.slice(3).map((b) => b.texto),
} as const;

// Seções 3 a 7: as da v6. Só de condomínio, a 3.3 perde o "Financiador", que
// esse contrato não define, e a 4.2 perde o "intermediar": crédito para
// condomínio não é intermediação (decisão do owner, 20/10/2026).
const V7_FIXO_SO_CONDOMINIO = V6_FIXO.replace(
  "em nome da Credios ou do Financiador.",
  "em nome da Credios.",
).replace("analisar, intermediar e formalizar o crédito", "analisar e formalizar o crédito");

/** Texto da v7 para os produtos dados (com os campos {{...}} por preencher). */
export function montarModeloV7(produtosEntrada: readonly string[]): string {
  const produtos = produtosDoModelo(produtosEntrada);
  const k = chave(produtos);
  const m = MODULOS_V7;
  const igual = MODULOS_V6;
  const cgi = produtos.includes("CGI");
  const condominio = produtos.includes("CONDOMINIO");
  return montar({
    resumo: {
      faz: igual.resumo.faz[k],
      quanto: m.resumo.quanto[k],
      quando: igual.resumo.quando[k],
      naoPode: igual.resumo.naoPode,
      sair: igual.resumo.sair,
    },
    parceria: [
      m.objeto[k],
      ...igual.parceria.map((b) => b.texto),
      m.naoInstituicao[k],
      m.cpfCnpj,
    ],
    comissao: [
      ...(cgi ? ["{{regra.cgiClausula}}"] : []),
      ...(condominio ? [m.comissaoCondominio] : []),
      condominio ? m.valorLiquido.neutro : m.valorLiquido.comFinanciador,
      ...m.comissaoComum,
    ],
    fixo: cgi ? V6_FIXO : V7_FIXO_SO_CONDOMINIO,
  });
}

/** Modelo para gerar um contrato novo com estes produtos. */
export function modeloVigente(produtos: readonly string[]): string {
  return montarModeloV7(produtos);
}

/** Modelo v5 (os dois produtos), mantido para referência e testes. */
export const CONTRATO_MODELO_VIGENTE = CONTRATO_MODELO_V5;
