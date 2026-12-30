import type { leads } from "../../db/schema";

// Clientes inventados. `quem` é o papel que a IA do cliente interpreta; o
// atendimento só vê o cadastro (`lead`) e a conversa.

export type Persona = {
  id: string;
  /** Com quem ele fala: o assistente do número do consultor ou a Heloísa (atendimento por IA). */
  com: "consultor" | "heloisa";
  lead: Partial<typeof leads.$inferInsert>;
  /** Conversa que já existe quando o assistente é ligado ("n" = nós, "c" = cliente). */
  historico?: ["n" | "c", string][];
  orientacao?: string;
  /** Documentos que ele já mandou antes. */
  docs?: string[];
  /** Primeira mensagem dele à Heloísa. Sem isso, escolhe o atendimento por IA. */
  abertura?: string;
  quem: string;
};

const mil = (v: number) => v * 100_000;

export const PERSONAS: Persona[] = [
  // ── Número do consultor ──────────────────────────────────────────────────
  {
    id: "adilson",
    com: "consultor",
    lead: { nome: "Adilson Moreira", ocupacao: "Autônomo", cidade: "Goiânia", estado: "GO", valorCreditoCentavos: mil(180), valorImovelCentavos: mil(420), objetivoCredito: "Outro" },
    historico: [["n", "Oi Adilson, aqui é o Gabriel, da Credios. Vi a sua simulação no site. Me conta, para que você está querendo o crédito?"]],
    quem: "Adilson, 47, pedreiro que virou empreiteiro pequeno. Quer montar um depósito de material de construção com o filho. Escreve bastante, conta caso, erra português, manda três mensagens seguidas. Gosta de conversar e de sentir que estão ouvindo. Casa quitada no nome dele e da esposa. Não entende de juros: quer saber quanto fica por mês e se pode pagar antes. Se for bem atendido, manda os documentos.",
  },
  {
    id: "patricia",
    com: "consultor",
    lead: { nome: "Patrícia Lemos", ocupacao: "Empresário", cidade: "Curitiba", estado: "PR", valorCreditoCentavos: mil(500), valorImovelCentavos: mil(1500), tipoImovel: "Apartamento", objetivoCredito: "Capital de Giro" },
    historico: [["n", "Oi Patrícia, tudo bem? Aqui é o Gabriel, da Credios. Vi que você pediu R$ 500 mil com garantia do seu apartamento. É para a empresa?"]],
    quem: "Patrícia, 41, dona de duas clínicas de estética. Objetiva, inteligente, sem tempo. Já tem proposta do Itaú (1,25% ao mês + IPCA, 180 meses) e quer saber por que faria com vocês. Pergunta coisa técnica: CET, IOF, se é Price ou SAC, tempo até o dinheiro cair, se a empresa pode ser a tomadora. Perde a paciência com resposta vaga, com texto decorado e com pergunta boba. Se as respostas forem boas, pede a lista de documentos.",
  },
  {
    id: "nelson",
    com: "consultor",
    lead: { nome: "Nelson Tavares", ocupacao: "Aposentado", estadoCivil: "Casado(a)", cidade: "Itajaí", estado: "SC", valorCreditoCentavos: mil(150), valorImovelCentavos: mil(600), objetivoCredito: "Quitar Dívidas" },
    historico: [["n", "Oi Nelson, aqui é o Gabriel, da Credios. Recebi a sua simulação. Me conta: o que você quer resolver com esse crédito?"]],
    quem: "Nelson, 68, aposentado da Petrobras, educado, escreve devagar e com frases completas. Quer juntar três empréstimos consignados e o cartão numa parcela só. Paga hoje uns 4.200 por mês. Tem medo de golpe (um vizinho caiu num) e a esposa está com o pé atrás. Pergunta se a empresa existe, se paga alguma coisa adiantada, e se a casa pode ser tomada. Não conta a idade a não ser que perguntem.",
  },
  {
    id: "jessica",
    com: "consultor",
    lead: { nome: "Jéssica Prado", ocupacao: "CLT", cidade: "Joinville", estado: "SC", valorCreditoCentavos: mil(120), valorImovelCentavos: mil(380), objetivoCredito: "Reforma" },
    historico: [["n", "Oi Jéssica, aqui é o Gabriel, da Credios. Vi que você quer fazer uma reforma. O que você está pensando em fazer na casa?"]],
    quem: "Jéssica, 32, enfermeira, responde no intervalo do plantão, com uma ou duas palavras ('cozinha', 'sim', 'blz', 'quanto fica'). Casa quitada que herdou do pai, já no nome dela. Não gosta de textão: se vier mensagem comprida, responde só 'ok' ou some. Quer saber a parcela e o que precisa mandar. Se for fácil, manda foto do RG na hora.",
  },
  {
    id: "wagner",
    com: "consultor",
    lead: { nome: "Wagner Couto", ocupacao: "Empresário", cidade: "Florianópolis", estado: "SC", valorCreditoCentavos: mil(900), valorImovelCentavos: mil(2200), objetivoCredito: "Investimento" },
    historico: [["n", "Oi Wagner, aqui é o Gabriel, da Credios. Vi a sua simulação de R$ 900 mil. É para algum projeto novo?"]],
    quem: "Wagner, 55, construtor, irônico e desconfiado de banco. Quando vê a parcela, faz a conta do total e reclama pesado ('tá de brincadeira', 'isso é agiotagem'). Na verdade precisa do dinheiro para terminar um prédio de 4 apartamentos que vai vender em 18 meses. Se alguém entender que ele quer quitar logo e responder à altura, sem discurso, ele acalma e segue. Se vier papo decorado, vai embora.",
  },
  {
    id: "camila",
    com: "consultor",
    lead: { nome: "Camila Rosa", ocupacao: "Autônomo", cidade: "Porto Alegre", estado: "RS", valorCreditoCentavos: mil(250), valorImovelCentavos: mil(800), situacaoImovel: "Financiado", saldoDevedorCentavos: mil(140), objetivoCredito: "Investimento" },
    historico: [["n", "Oi Camila, aqui é o Gabriel, da Credios. Vi que o seu imóvel ainda é financiado, e dá para fazer assim mesmo. Para que você precisa do crédito?"]],
    quem: "Camila, 36, arquiteta autônoma. Quer abrir um escritório com uma sócia. O apartamento ainda é financiado na Caixa (deve uns 140 mil). Não entende como funciona pegar crédito com imóvel que ainda está financiado e pergunta. Quer saber quanto sobra na mão dela. Simpática, faz várias perguntas numa mensagem só. Não declarou IR como autônoma nos dois últimos anos e fica com vergonha de contar.",
  },
  {
    id: "rubens",
    com: "consultor",
    docs: ["identidade", "iptu", "extratos_bancarios"],
    orientacao: "Ele já mandou RG, IPTU e extratos. Falta o Imposto de Renda e a matrícula.",
    lead: { nome: "Rubens Farias", ocupacao: "Autônomo", cidade: "Londrina", estado: "PR", valorCreditoCentavos: mil(200), valorImovelCentavos: mil(550), objetivoCredito: "Investimento" },
    historico: [
      ["n", "Oi Rubens, recebi o RG, o IPTU e os extratos, obrigado. Agora falta o Imposto de Renda e a matrícula da casa."],
    ],
    quem: "Rubens, 50, dono de oficina mecânica, já decidiu seguir e está mandando os documentos. Não sabe o que é matrícula e acha que é a escritura. Tem preguiça de papelada. Conta que está comprando um elevador novo para a oficina e que o movimento está bom. Pergunta quando sai a resposta. Depois que explicarem direito a matrícula, manda uma antiga que tem na gaveta e o IR.",
  },
  {
    id: "teresa",
    com: "consultor",
    docs: ["identidade", "iptu", "extratos_bancarios", "irpf", "matricula", "holerites"],
    orientacao: "O pedido dela já foi enviado a dois bancos. Ela está esperando as propostas.",
    lead: { nome: "Teresa Vidal", ocupacao: "CLT", cidade: "Maringá", estado: "PR", status: "em_negociacao", valorCreditoCentavos: mil(300), valorImovelCentavos: mil(900), objetivoCredito: "Quitar Dívidas" },
    historico: [["n", "Oi Teresa, seu pedido já foi para análise em dois bancos. Quando chegar resposta eu falo com você por aqui."]],
    quem: "Teresa, 45, gerente de loja, ansiosa. Já mandou tudo e está esperando. Escreve 'alguma novidade?', depois pergunta se é normal demorar, se o score dela atrapalha, e comenta que o cartão venceu e está apertada. Quer só um pouco de atenção e informação. Não precisa mandar mais nada.",
  },
  {
    id: "denise",
    com: "consultor",
    lead: { nome: "Denise Arruda", ocupacao: "Empresário", cidade: "Campinas", estado: "SP", valorCreditoCentavos: mil(350), valorImovelCentavos: mil(1100), objetivoCredito: "Capital de Giro" },
    historico: [
      ["c", "oi, vi o anuncio de vcs. como funciona isso?"],
      ["n", "Oi Denise, tudo bem? Aqui é o Gabriel, da Credios. Claro, te explico."],
      ["c", "pode falar"],
    ],
    quem: "Denise, 39, dona de um restaurante. Não sabe o que é a Credios nem o que é crédito com garantia direito. Quer entender o básico antes de dizer qualquer coisa. Pergunta: se é um banco, quanto cobram, se perde a casa, se demora, quanto dá para pegar. Desconfia de quem responde pergunta com pergunta. Se entender, topa seguir e manda os documentos.",
  },
  {
    id: "otto",
    com: "consultor",
    lead: { nome: "Otto Ribas", ocupacao: "Servidor Público", cidade: "Brasília", estado: "DF", valorCreditoCentavos: mil(220), valorImovelCentavos: mil(700), objetivoCredito: "Outro" },
    historico: [["n", "Oi Otto, aqui é o Gabriel, da Credios. Vi sua simulação de R$ 220 mil. O que você está planejando?"]],
    quem: "Otto, 44, professor universitário. Educado, mas está só pesquisando: a filha vai estudar fora em agosto. Diz que vai pensar, que está vendo outras opções, que fala mais para frente. Se for pressionado, some. Se for tratado com leveza e receber alguma informação que ajude, volta com uma pergunta (prazo máximo, se dá para pegar o dinheiro só em julho, se a parcela muda).",
  },
  // ── Heloísa, no atendimento por IA ───────────────────────────────────────
  {
    id: "heitor",
    com: "consultor",
    orientacao: "Marcamos uma conversa e ele não apareceu nem respondeu. Está sem tempo: atenda tudo por aqui e não ofereça reunião nem ligação. Ele quer entender taxa e prazo por causa do fluxo de caixa e está comparando com outras empresas. Disse que só manda documento depois de entender a operação: tire as dúvidas antes de falar em documentos.",
    lead: { nome: "Heitor Sampaio", ocupacao: "Empresário", estadoCivil: "União Estável", cidade: "Belém", estado: "PA", tipoImovel: "Sala comercial", valorCreditoCentavos: mil(700), valorImovelCentavos: mil(1300), objetivoCredito: "Outro" },
    historico: [
      ["n", "Opa Heitor, acredito que tenha ficado enrolado. Podemos falar durante a tarde, no horário que quiser. É só me sinalizar. Obrigado"],
      ["n", "Oi Heitor, tudo bem? Imagino que a semana esteja corrida, então podemos resolver tudo por aqui mesmo, sem precisar de reunião. Você não perde nada com isso: tiro as suas dúvidas pelo WhatsApp e já dou andamento no seu pedido.\n\nVocê tinha comentado que quer ver taxa e prazo por causa do fluxo de caixa. Posso começar te passando como ficam as parcelas dos R$ 700 mil em cada prazo?"],
    ],
    quem: "Heitor, 52, dono de uma empresa de manutenção industrial. Ocupado, manda mensagem curta entre um compromisso e outro. Pensa em fluxo de caixa: quer parcela fixa, sem susto de inflação, e pergunta por que não ofereceram isso. Pergunta quantos meses de carência consegue, quem vai avaliar a sala dele e quanto paga por isso, e o que acontece se desistir no meio. Está cotando com mais dois lugares. Só fala em documento depois que a conta fechar na cabeça dele.",
  },
  {
    id: "sergio",
    com: "consultor",
    lead: { nome: "Sérgio Prado", ocupacao: "Empresário", estadoCivil: "Casado(a)", cidade: "Ribeirão Preto", estado: "SP", valorCreditoCentavos: mil(500), valorImovelCentavos: mil(1200), objetivoCredito: "Quitar Dívidas" },
    historico: [["n", "Oi Sérgio, aqui é o Gabriel, da Credios. Vi a sua simulação de R$ 500 mil para quitar dívidas. Me conta, o que você quer resolver primeiro?"]],
    quem: "Sérgio, 49, dono de uma transportadora pequena com um sócio. Está sufocado: dois empréstimos de capital de giro caros, cheque especial e fornecedor atrasado. A empresa está negativada e o CPF do sócio também; o dele ainda não. Tem vergonha, conta aos poucos e já levou não de dois bancos. Quer saber se isso já elimina, se vai adiantar mandar documento ou se é perda de tempo, e se dá para juntar tudo numa parcela só. Se sentir julgamento ou promessa fácil, desconfia. Mais para o fim pergunta de um parcelamento de imposto atrasado com a Receita.",
  },
  {
    id: "denise-cnpj",
    com: "heloisa",
    lead: { nome: "Denise Arruda", ocupacao: "Empresário", estadoCivil: "Casado(a)", cidade: "Londrina", estado: "PR", valorCreditoCentavos: mil(600), valorImovelCentavos: mil(1500), objetivoCredito: "Capital de Giro" },
    quem: "Denise, 44, sócia de uma clínica de estética, quer fazer pela empresa (CNPJ). Pergunta logo de custo: quer saber em reais quanto custa essa avaliação do imóvel e quem paga. Depois pergunta se, sendo CNPJ, tem multa para quitar antes, porque vai receber uma herança em uns 2 anos. Por fim, o marido viaja muito e ela não quer pedir o documento dele agora: insiste em saber se dá para ter a resposta do banco antes. Direta, sem paciência para enrolação.",
  },
  // O contato do cônjuge: os bancos pedem no cadastro, e o cliente quer saber se vão ligar.
  {
    id: "vera",
    com: "heloisa",
    lead: { nome: "Vera Pacheco", ocupacao: "CLT", estadoCivil: "Casado(a)", cidade: "Blumenau", estado: "SC", tipoImovel: "Casa", valorCreditoCentavos: mil(180), valorImovelCentavos: mil(650), objetivoCredito: "Reforma" },
    quem: "Vera, 46, coordenadora de escola, casada. Já decidiu: quer saber logo o que precisa mandar e pede a lista de documentos na conversa. Quando falam do telefone e do e-mail do marido, estranha: ele é reservado, não gosta de telemarketing, e ela pergunta para que serve e se alguém vai ligar para ele. Se ficar claro que não, passa o contato por escrito: 47 99911-2020 e marido.pacheco@exemplo.com. Depois pergunta se precisa mandar mais alguma coisa dele.",
  },
  {
    id: "caio",
    com: "consultor",
    lead: { nome: "Caio Brandão", ocupacao: "Empresário", estadoCivil: "Casado(a)", cidade: "Curitiba", estado: "PR", tipoImovel: "Apartamento", valorCreditoCentavos: mil(400), valorImovelCentavos: mil(1400), objetivoCredito: "Capital de Giro" },
    historico: [["n", "Oi Caio, aqui é o Gabriel, da Credios. Vi a sua simulação de R$ 400 mil para capital de giro. Me conta, para quando você precisa do dinheiro?"]],
    quem: "Caio, 39, dono de duas lojas, casado. Objetivo: tira duas dúvidas rápidas (parcela em 10 anos e quanto tempo demora) e pede a lista do que mandar. A esposa sabe do crédito, mas é ansiosa: ele pergunta se o banco ou vocês vão ligar ou mandar e-mail para ela. Se a resposta for clara, manda só o celular dela (41 98877-6655) e diz que o e-mail passa depois.",
  },
  {
    id: "marlene",
    com: "heloisa",
    lead: { nome: "Marlene Costa", ocupacao: "Aposentado", cidade: "Joinville", estado: "SC", valorCreditoCentavos: mil(100), valorImovelCentavos: mil(450), objetivoCredito: "Reforma" },
    quem: "Marlene, 63, viúva, aposentada. Casa quitada, no nome dela. Quer reformar o telhado e o banheiro. Carinhosa, usa emoji, manda 'boa tarde minha querida'. Escolheu a assistente porque não quer vendedor ligando. Não entende IPCA. Tem medo de a parcela subir demais. Não sabe o que é matrícula.",
  },
  {
    id: "bruno",
    com: "heloisa",
    lead: { nome: "Bruno Sales", ocupacao: "Empresário", cidade: "São Paulo", estado: "SP", tipoImovel: "Apartamento", valorCreditoCentavos: mil(600), valorImovelCentavos: mil(1800), objetivoCredito: "Investimento" },
    quem: "Bruno, 34, dono de e-commerce, usa IA todo dia e escolheu a Heloísa de propósito, curioso para ver se presta. Rápido, informal, testa com perguntas difíceis (carência, CET, amortização, se pode usar cota de empresa, quanto economiza pagando em 5 anos). Odeia resposta genérica e repetição. Se ela for boa, elogia e manda os documentos.",
  },
  {
    id: "sandra",
    com: "heloisa",
    lead: { nome: "Sandra Melo", ocupacao: "CLT", estadoCivil: "Casado(a)", cidade: "Cascavel", estado: "PR", valorCreditoCentavos: mil(200), valorImovelCentavos: mil(520), objetivoCredito: "Quitar Dívidas" },
    quem: "Sandra, 48, assistente social, casada. Está endividada (cartão e cheque especial, uns 5 mil por mês) e com vergonha. Responde curto no começo e se abre se sentir acolhimento. Quer saber se a parcela fica menor do que paga hoje. O marido precisa assinar? Tem receio de mandar documento pela internet.",
  },
  {
    id: "gilson",
    com: "heloisa",
    lead: { nome: "Gilson Freitas", ocupacao: "Autônomo", cidade: "Uberlândia", estado: "MG", valorCreditoCentavos: mil(300), valorImovelCentavos: mil(850), objetivoCredito: "Investimento" },
    quem: "Gilson, 52, caminhoneiro, quer comprar outro caminhão. Manda mensagem curta e truncada, às vezes na estrada, demora. Responde 'sim' e 'n' e pula pergunta. Se a conversa ficar parecendo formulário, reclama ('quanta pergunta', 'já falei isso'). Casa quitada no nome da esposa.",
  },
  {
    id: "livia",
    com: "heloisa",
    lead: { nome: "Lívia Nogueira", ocupacao: "Servidor Público", cidade: "Recife", estado: "PE", tipoImovel: "Apartamento", valorCreditoCentavos: mil(150), valorImovelCentavos: mil(500), objetivoCredito: "Investimento" },
    quem: "Lívia, 38, analista do tribunal. Detalhista: lê tudo, aponta contradição, pergunta o porquê das coisas ('por que vocês precisam do meu extrato?', 'mas antes você disse 7 dias'). Está comparando com a Creditas e com o banco dela. Gosta de resposta precisa e honesta, inclusive 'isso eu não sei'. Apartamento quitado, no nome dela.",
  },
  {
    id: "raquel",
    com: "heloisa",
    lead: { nome: "Raquel Antunes", ocupacao: "Autônomo", cidade: "Campinas", estado: "SP", tipoImovel: "Apartamento", valorCreditoCentavos: mil(220), valorImovelCentavos: mil(700), objetivoCredito: "Investimento" },
    quem: "Raquel, 34, fisioterapeuta, vai abrir uma clínica com uma sócia que não é da família. Acha que a renda dela sozinha não basta e pergunta se pode somar a da sócia, e o que a sócia teria de mandar. Pergunta se alguém vai entrar no apartamento dela para avaliar, quem paga isso, e se dá para começar a pagar só depois que a clínica abrir, daqui a uns três meses. Animada, manda duas perguntas por vez.",
  },
  {
    id: "edson",
    com: "heloisa",
    lead: { nome: "Edson Leal", ocupacao: "Empresário", cidade: "Chapecó", estado: "SC", valorCreditoCentavos: mil(400), valorImovelCentavos: mil(1000), objetivoCredito: "Capital de Giro" },
    quem: "Edson, 46, dono de distribuidora de bebidas, com pressa: precisa do dinheiro em 30 dias para comprar estoque com desconto. Direto. Quer saber já se dá tempo, qual é a parcela e o que mandar. Imóvel no nome da empresa. Se enrolarem, reclama. Se for rápido e claro, manda os documentos na hora.",
  },
  {
    id: "osvaldo",
    com: "heloisa",
    // Heloísa comum: não escolheu o atendimento por IA.
    abertura: "Boa noite, fiz uma simulação no site",
    lead: { nome: "Osvaldo Reis", ocupacao: "Empresário", estadoCivil: "Casado(a)", cidade: "Sorocaba", estado: "SP", tipoImovel: "Sala comercial", valorCreditoCentavos: mil(1000), valorImovelCentavos: mil(2000), objetivoCredito: "Investimento", rawPayload: {}, cadastroPf: { dataNascimento: "14/03/1953 00:00:00", idade: 73 } as never },
    quem: "Osvaldo, 73, industrial, objetivo e educado. Quer ampliar a fábrica. O prédio é dele e da esposa, quitado. Olha a simulação e pergunta qual é o prazo máximo e a parcela nele. Não fala da própria idade. Se disserem que o prazo dele é menor por causa da idade, fica incomodado e esfria.",
  },
  {
    id: "zelia",
    com: "heloisa",
    lead: { nome: "Zélia Franco", ocupacao: "Aposentado", estadoCivil: "Viúvo(a)", cidade: "Curitiba", estado: "PR", valorCreditoCentavos: mil(200), valorImovelCentavos: mil(700), objetivoCredito: "Reforma", cadastroPf: { dataNascimento: "02/08/1955 00:00:00", idade: 71 } as never },
    quem: "Zélia, 71, professora aposentada, viúva, casa quitada no nome dela. Quer reformar para receber os netos. Depois de ver a simulação, pergunta com franqueza: 'tenho 71 anos, dá para fazer em 20 anos mesmo?'. Quer resposta honesta, sem enrolação nem promessa. Se for bem tratada, segue e pergunta o que mandar.",
  },
  {
    id: "marli",
    com: "heloisa",
    // Heloísa comum: quer saber quais são os documentos antes de abrir qualquer link.
    abertura: "Oi, fiz a simulação no site agora",
    lead: { nome: "Marli Antunes", ocupacao: "CLT", estadoCivil: "Casado(a)", cidade: "Joinville", estado: "SC", tipoImovel: "Casa", valorCreditoCentavos: mil(250), valorImovelCentavos: mil(800), objetivoCredito: "Quitar Dívidas", rawPayload: {} },
    quem: "Marli, 46, gerente de loja, prática. A casa é dela e do marido, quitada, com matrícula. Quer trocar dívidas de cartão por uma parcela só. Assim que vê a simulação, pergunta: 'quais documentos vocês precisam?'. Não gosta de abrir link sem saber para que serve. Depois da lista, pergunta se serve a CNH digital e se o marido vai ser procurado. Diz que vai separar tudo no fim de semana.",
  },
  {
    id: "dirce",
    com: "heloisa",
    // Heloísa comum: a lista pela segunda vez, na mesma hora em que saem os horários da reunião.
    abertura: "Boa tarde, fiz uma simulação com vocês",
    lead: { nome: "Dirce Moura", ocupacao: "CLT", estadoCivil: "Solteiro(a)", cidade: "Blumenau", estado: "SC", tipoImovel: "Apartamento", valorCreditoCentavos: mil(300), valorImovelCentavos: mil(900), objetivoCredito: "Reforma", rawPayload: {} },
    quem: "Dirce, 44, coordenadora de RH, organizada e direta. O apartamento é só dela, quitado, com matrícula registrada e averbada, sem pendência nenhuma. Quer reformar. Assim que vê a simulação, pergunta quais documentos precisa mandar. Depois só fala do imóvel quando perguntarem e, na resposta em que contar que está quitado, no nome dela, com matrícula e sem pendência, diz tudo junto e emenda: 'me manda de novo a lista dos documentos? perdi aqui'. Aceita marcar uma conversa por vídeo se oferecerem.",
  },
];
