import { describe, expect, it } from "vitest";

import { decidirEntrada, EQUIPE_ASSUMIU, humanoVenceu, type FatosDaEntrada } from "@/lib/whatsapp/parceiros/entrada";
import {
  escolherAssunto,
  falaDoProprioCredito,
  intencaoDeParceria,
  mencionaCredito,
  pediuExclusao,
  pediuParada,
  pediuParaRetomar,
  type Intencao,
} from "@/lib/whatsapp/parceiros/intencao";

/**
 * Quem escreveu, o que escreveu e onde a conversa vai parar: "claro" entra na de
 * parceiro, "ambiguo" recebe a pergunta de desempate, "nada" segue como cliente.
 */
const FRASES: [quem: string, frase: string, espera: Intencao][] = [
  // Lista da revisão independente (28/12/2026).
  ["cliente", "Oi, queria saber sobre crédito com garantia de imóvel", "nada"],
  ["cliente", "meu corretor tem parceria com vocês e me indicou, quero um emprestimo", "nada"],
  ["cliente", "O Itaú falou que tem parceria com vcs, é verdade? preciso de 300 mil", "nada"],
  ["cliente", "vcs tem parceria com a caixa?", "nada"],
  ["cliente", "vi que vcs tem parceria com vários bancos, quero simular", "nada"],
  ["cliente", "vocês podem me indicar clientes que já fizeram pra eu ver se é confiável?", "nada"],
  ["cliente", "me indicaram vcs, cobram comissão?", "nada"],
  ["cliente", "uma amiga me indicou, tem comissão pra pagar no final?", "nada"],
  ["cliente", "fui indicado pelo João da imobiliária, qual a comissão de vcs em cima do valor?", "nada"],
  ["cliente", "a imobiliaria parceira de voces me passou esse contato, quero refinanciar meu apto", "nada"],
  ["cliente", "tenho um contrato de parceria agrícola e quero crédito pra plantar", "nada"],
  ["cliente", "tenho contrato de parceria com uma construtora e preciso de capital de giro, dou meu imovel em garantia", "nada"],
  ["cliente", "eu e meu irmão somos parceiros, queremos financiar um galpão", "nada"],
  ["cliente", "sou parceiro numa construtora e preciso de credito", "nada"],
  ["cliente", "quero comprar a parte do meu parceiro na casa", "nada"],
  ["cliente", "meu parceiro precisa assinar tb?", "nada"],
  ["cliente", "minha parceira tem 40% do imovel, tem problema?", "nada"],
  ["cliente", "quero fazer uma parceria pra financiar minha obra", "nada"],
  ["cliente", "quero propor uma parceria: vcs me emprestam 500 mil e eu dou o terreno", "nada"],
  ["cliente", "tenho interesse em saber a taxa. trabalham em parceria com qual banco?", "nada"],
  ["cliente", "queria saber se vocês fazem parceria com o santander, meu financiamento é lá", "nada"],
  ["cliente", "gostaria de saber se o crédito é de vocês ou de uma parceria com banco", "nada"],
  ["cliente", "quero falar com o gabriel, ele é parceiro do meu contador", "nada"],
  ["cliente", "o corretor vai ganhar comissão por indicar? isso sai do meu bolso?", "nada"],
  ["cliente", "a comissão da indicação sai do meu valor?", "nada"],
  ["cliente", "quero cancelar o contrato de parceria que assinei com a outra financeira e pegar com vcs", "nada"],
  ["cliente", "Boa tarde meu nome e Jose, vi o anuncio no insta quero 200 mil tenho casa quitada", "nada"],
  ["cliente", "vou virar parceiro do meu cunhado num restaurante e preciso levantar 150 mil", "nada"],
  ["cliente", "quero ser parceiro do meu primo em um posto, da pra usar meu apto de garantia?", "nada"],
  ["cliente", "somos parceiros há 10 anos e nao somos casados, da pra compor renda?", "nada"],
  ["cliente", "já sou parceiro de vocês? kkk quarta simulação que faço", "ambiguo"],
  ["cliente", "eu tinha uma sociedade em parceria com vocês sabe a Credimorar? é a mesma empresa?", "nada"],
  ["cliente (áudio)", "oi boa tarde é o seguinte eu tenho uma parceria com um investidor aí ele quer sair e eu queria saber se dá pra pegar um crédito no imóvel pra pagar ele", "nada"],
  ["cliente (áudio)", "então eu queria falar sobre o empréstimo né que o meu genro que é corretor falou que tinha parceria com a credios", "nada"],
  ["cliente (áudio)", "queria saber como funciona porque o rapaz que indica os clientes pra vocês me falou que a taxa é boa", "nada"],
  ["candidato", "quero ser parceiro", "claro"],
  ["candidato", "Olá! Quero ser parceiro da Credios", "claro"],
  ["candidato", "kero ser parseiro de vcs", "claro"],
  ["candidato", "quero ser parceiro do programa", "claro"],
  ["candidato", "quero ser parceira da empresa", "claro"],
  ["candidato", "quero ser parceiro no crédito de condomínio", "claro"],
  ["candidato", "quero ser parceiro na indicação de clientes", "claro"],
  ["candidato", "como funciona a parceria?", "claro"],
  ["candidato", "como funciona o programa de parceria", "claro"],
  ["candidato", "como funciona pra corretor indicar?", "claro"],
  ["candidato", "sou corretor, tenho cliente querendo home equity, vocês pagam comissão?", "claro"],
  ["candidato", "sou corretor de imóveis e tenho uns clientes que precisam de crédito, como a gente trabalha junto?", "claro"],
  ["candidato", "vcs pagam por indicação?", "claro"],
  ["candidato", "quanto voces pagam de comissão?", "claro"],
  ["candidato", "qual a comissao pra corretor?", "claro"],
  ["candidato", "quero trabalhar com vocês", "claro"],
  ["candidato", "quero indicar", "claro"],
  ["candidato", "quero indicar um cliente", "claro"],
  ["candidato", "tenho um cliente pra indicar", "claro"],
  ["candidato", "posso indicar uma pessoa e ganhar algo?", "claro"],
  ["candidato", "programa de indicação", "claro"],
  ["candidato", "Vim pela página de parceiros", "claro"],
  ["candidato", "quero me cadastrar como corretor parceiro", "claro"],
  ["candidato", "sou correspondente bancário, quero repassar operações de CGI", "claro"],
  ["candidato", "vocês trabalham com sub? sou correspondente e quero subestabelecer", "claro"],
  ["candidato", "sou contador e quero oferecer o crédito de vcs pros meus clientes", "claro"],
  ["candidato", "tenho uma imobiliária e gostaria de oferecer home equity em parceria", "claro"],
  ["candidato", "tem parceria pra corretor?", "claro"],
  ["candidato", "vocês tem parceria com corretores?", "claro"],
  ["candidato", "Boa tarde, gostaria de saber mais sobre a parceria de vocês", "claro"],
  ["candidato", "quero representar a Credios na minha cidade", "claro"],
  ["candidato", "quero ser um corretor parceiro de vocês", "claro"],
  ["candidato", "me interessei em ser parceiro, sou de Joinville", "claro"],
  ["candidato", "quero me tornar um parceiro de negócios", "claro"],
  ["candidato", "parceria", "claro"],
  ["candidato", "Parceiros", "claro"],
  ["candidato (áudio)", "oi tudo bem eu sou corretora aqui de balneário e eu queria entender como é que funciona a parceria de vocês né a questão da comissão", "claro"],
  ["candidato (áudio)", "eu trabalho com administração de condomínio e tenho vários condomínios precisando de dinheiro queria ver como que eu ganho com isso", "claro"],
  ["parceiro", "sou parceiro de vcs, esqueci minha senha", "claro"],
  ["parceiro", "ja sou parceira credios, como mando um cliente novo?", "claro"],
  ["parceiro", "não consigo entrar no portal do parceiro", "claro"],
  ["parceiro", "não consigo entrar no portal", "ambiguo"],
  ["parceiro", "minha comissão do cliente Pedro já caiu?", "ambiguo"],
  ["parceiro", "assinei o contrato de parceria e não recebi nada", "claro"],
  ["síndico", "sou síndico e preciso de crédito pra reforma da fachada", "nada"],
  ["síndico", "sou sindica, voces tem parceria com a administradora Alfa? quero o emprestimo do condominio", "nada"],
  ["síndico", "sou síndico e quero indicar o condomínio pra receber o crédito", "ambiguo"],
  ["síndico", "sou síndico profissional e quero ser parceiro", "claro"],
  ["síndico", "a administradora parceira de vocês mandou eu chamar aqui, condomínio com 80 unidades", "nada"],
  ["fornecedor", "somos uma agência de marketing e queremos propor uma parceria", "nada"],
  ["fornecedor", "gostaria de apresentar uma proposta de parceria para divulgação no nosso podcast", "nada"],
  ["fornecedor", "temos um sistema de CRM, buscamos parceiros", "nada"],
  ["fornecedor", "sou representante da Vivo empresas, com quem falo?", "nada"],
  ["confuso", "oi", "nada"],
  ["confuso", "é da credios?", "nada"],
  ["confuso", "não quero ser parceiro, quero crédito", "nada"],
  ["confuso", "não quero parceria nenhuma só o empréstimo", "nada"],
  ["confuso", "eu não pedi parceria, pedi simulação", "nada"],
  ["confuso", "o que é ser parceiro? eu só preenchi a simulação", "ambiguo"],
  ["confuso", "me mandaram um negócio de parceria mas eu quero é o dinheiro emprestado", "nada"],
  // Acrescentadas na correção.
  ["cliente", "Quero saber mais sobre a parceria com os bancos", "nada"],
  ["cliente", "meu contador é parceiro de vocês, ele disse que a taxa é menor", "nada"],
  ["cliente", "tenho um sócio parceiro e a gente quer 500 mil", "nada"],
  ["cliente", "vocês cobram comissão do cliente?", "nada"],
  ["cliente", "qual a comissão de vocês?", "ambiguo"],
  ["cliente", "quero um parceiro pra me ajudar a quitar meu financiamento", "nada"],
  ["cliente", "quero indicar meu imóvel como garantia", "nada"],
  ["cliente", "me indica um corretor?", "nada"],
  ["cliente", "a comissão do corretor tá inclusa na parcela?", "nada"],
  ["cliente", "quero trabalhar com vocês, tem vaga?", "nada"],
  ["cliente", "trabalho com carteira assinada, consigo crédito?", "nada"],
  ["cliente", "quero mandar meu caso pra análise", "nada"],
  ["cliente", "sou corretor e o crédito é pra mim", "nada"],
  ["cliente", "meus clientes não me pagaram, preciso de 300 mil", "nada"],
  ["cliente", "sou empresário, meus clientes atrasaram, preciso de capital de giro", "nada"],
  ["cliente", "sou advogada, meus clientes atrasaram e preciso de 100 mil", "ambiguo"],
  ["cliente", "vocês são parceiros do banco inter?", "nada"],
  ["cliente", "recebi uma mensagem falando de parceria, o que é isso?", "ambiguo"],
  ["cliente", "meu corretor parceiro pediu pra eu mandar os documentos", "nada"],
  ["cliente", "é o meu crédito, meu corretor é parceiro de vocês", "nada"],
  ["cliente", "vocês têm parceiros aqui em Curitiba?", "ambiguo"],
  ["cliente", "tem alguma avaliação de clientes que já pegaram com vocês?", "nada"],
  ["cliente", "posso indicar meu irmão como avalista?", "nada"],
  ["cliente", "o corretor me falou do programa de vocês, quero 400 mil na minha casa", "nada"],
  ["cliente", "o meu corretor é parceiro de vocês, quanto ele ganha?", "nada"],
  ["cliente", "quero parceria no pagamento, dá pra parcelar?", "nada"],
  ["cliente", "qual a comissão que vocês cobram pra liberar o dinheiro?", "nada"],
  ["candidato", "quero ser parceira mas também preciso de um crédito", "ambiguo"],
  ["candidato", "Olá, sou corretor de imóveis em Blumenau e queria conhecer o trabalho de vocês", "ambiguo"],
  ["candidato", "como faço pra indicar vcs e ganhar?", "claro"],
  ["candidato", "vocês trabalham com indicação?", "claro"],
  ["candidato", "indiquei um amigo, como fica minha comissão?", "ambiguo"],
  ["candidato", "tem como eu trabalhar com vcs captando cliente?", "claro"],
  ["candidato", "me manda o contrato de parceria", "claro"],
  ["candidato", "vcs aceitam parceiros de fora de SC?", "claro"],
  ["candidato", "preciso de crédito para um cliente meu", "ambiguo"],
  ["candidato", "tenho um cliente com imóvel de 2 milhões, como faço?", "ambiguo"],
  ["candidato", "trabalho com imóveis e quero ganhar comissão indicando vocês", "claro"],
  ["candidato", "bom dia, sou da imobiliária Alfa, vocês têm programa de parceria?", "claro"],
  ["candidato", "qro ser parcero", "claro"],
  ["candidato", "oi, tudo bem? eu queria ser parceiro de vcs como faz", "claro"],
  ["candidato", "quero levar clientes pra vocês", "claro"],
  ["candidato", "vcs pagam quanto pra quem indica?", "claro"],
  ["cliente", "bom dia, é sobre a comissão do corretor, quem paga?", "nada"],
  ["cliente", "preciso de um parceiro que financie 100%", "nada"],
  ["cliente", "fiz uma parceria com meu vizinho pra comprar o terreno dele, vocês financiam?", "nada"],
  ["cliente", "o gerente falou de uma parceria de vocês com o Sicredi", "nada"],
  ["cliente", "tô com uma dúvida sobre a parceria do meu corretor com vocês", "nada"],
  ["cliente", "minha esposa é corretora e disse que vcs tem parceria com a imobiliaria dela, quero emprestimo", "nada"],
  ["cliente", "quero sair do meu consórcio e fazer com vocês", "nada"],
  ["cliente", "vocês pagam a comissão do cartório?", "nada"],
  ["cliente", "posso levar meu contador na reunião?", "nada"],
  ["cliente", "meu parceiro de negócios quer dar o imóvel dele em garantia", "nada"],
  ["cliente", "já indiquei vocês pra minha irmã, ela já fechou", "nada"],
  ["candidato", "boa tarde! trabalho no mercado imobiliário e gostaria de fazer parte da equipe de parceiros", "claro"],
  ["candidato", "quero fazer parte do time de parceiros", "claro"],
  ["candidato", "quais as vantagens de ser parceiro", "claro"],
  ["candidato", "como viro parceiro?", "claro"],
  ["candidato", "vi no instagram sobre ser parceiro credios", "claro"],
  ["candidato", "administro 12 condomínios e quero indicar vocês", "claro"],
  ["candidato", "da pra ganhar uma comissao se eu indicar?", "claro"],
  ["candidato", "Oi Heloísa, quero fazer o cadastro como parceiro", "claro"],
  ["candidato", "me explica a parceria", "claro"],
  ["candidato", "quero saber das comissões", "ambiguo"],
  ["candidato", "gostaria de uma parceria com a credios", "claro"],
  // Do ensaio com a IA real (28/12/2026).
  ["candidato", "Oi, boa tarde! Sou corretora de imóveis e vi que vocês trabalham com indicação, queria entender como funciona", "claro"],
  ["candidato", "é sobre parceria", "claro"],
  ["candidato", "queria informações sobre parceria", "claro"],
  ["candidato", "vocês pagam comissão por indicação?", "claro"],
  ["candidato", "tenho clientes pra indicar", "claro"],
  ["candidato", "sou contador e tenho clientes que precisam de crédito, vocês trabalham com parceiros?", "claro"],
  ["candidato", "como faço pra indicar um cliente?", "claro"],
  ["cliente", "gostaria de fazer um empréstimo com garantia do meu apartamento, sou corretor de imóveis", "nada"],
  ["cliente", "fui indicado por um amigo, quero um empréstimo", "nada"],
  ["cliente", "vi a indicação de vocês no Google, preciso de crédito", "nada"],
  ["confuso", "ola", "nada"],
  ["confuso", "tudo bem?", "nada"],
];

describe("intenção de parceria", () => {
  it.each(FRASES)("%s: %s → %s", (_, frase, espera) => expect(intencaoDeParceria(frase)).toBe(espera));

  it("cliente, síndico e fornecedor nunca entram sem a pergunta", () => {
    const erradas = FRASES.filter(
      ([quem, frase]) => /^(cliente|fornecedor)/.test(quem) && intencaoDeParceria(frase) === "claro",
    );
    expect(erradas).toEqual([]);
  });

  it.each([
    "Quero ser parceiro",
    "Olá, gostaria de ser parceiro da Credios",
    "oi, como faço para virar parceira?",
    "Quero me tornar um parceiro de vocês",
    "Sou parceiro da Credios e esqueci a senha",
    "já sou parceira, como indico um cliente?",
    "Vocês têm programa de parceiros?",
    "Quero fazer o cadastro de parceiro",
    "não consigo entrar no portal de parceiros",
    "Tenho interesse na parceria",
    "Vi o vídeo e quero saber mais sobre a parceria",
    "Queria propor uma parceria com vocês",
    "Sou corretor e quero indicar clientes",
    "Tenho uma imobiliária, vocês pagam comissão por indicação?",
    "Quero ser parceiro nos dois produtos",
    // Os textos prontos dos botões do site, do e-mail e da página do link.
    "Oi! Quero continuar o meu cadastro de parceiro.",
    "Oi, Heloísa! Quero ser parceiro da Credios.",
  ])("entra direto: %s", (t) => expect(intencaoDeParceria(t)).toBe("claro"));

  it.each([
    "meu parceiro também assina?",
    "minha parceira também assina o contrato",
    "sou casado, meu parceiro tem renda",
    "Moro com meu parceiro, precisa do documento dele?",
    "sou parceira dele há 10 anos",
    "vocês têm parceria com o banco Inter?",
    "tem parceria com bancos?",
    "quero saber da parceria com o Itaú",
    "a construtora tem parceria com a Caixa",
    "quero indicar o apartamento como garantia",
    "posso indicar outro imóvel?",
    "um amigo indicou vocês",
    "fui indicado por um parceiro",
    "sou parceiro numa construtora e preciso de crédito",
    "sou sócio e parceiro de uma empresa",
    "não quero ser parceiro, quero crédito",
    "quero uma parceria para financiar a minha obra",
    "Quero simular um crédito com garantia de imóvel",
    "quanto de comissão vocês cobram?",
    "blz parceiro",
    "valeu parceiro!",
    "oi",
    "",
  ])("segue como cliente: %s", (t) => expect(intencaoDeParceria(t)).toBe("nada"));

  it("na pergunta de assunto, crédito em qualquer forma vence", () => {
    const casos: [string, ReturnType<typeof escolherAssunto>][] = [
      ["ser parceiro", "parceiro"],
      ["Sobre a parceria", "parceiro"],
      ["quero indicar clientes", "parceiro"],
      ["parceria", "parceiro"],
      ["a segunda opção", "parceiro"],
      ["2", "parceiro"],
      ["os dois", "os_dois"],
      ["a primeira", "credito"],
      ["1", "credito"],
      ["do meu crédito", "credito"],
      ["crédito", "credito"],
      ["não é parceria, é o meu crédito", "credito"],
      ["é sobre o crédito que meu corretor parceiro indicou", "credito"],
      ["crédito, depois a gente vê a parceria", "credito"],
      ["do meu crédito, e o que seria essa parceria?", "credito"],
      ["é o meu crédito, meu corretor é parceiro de vocês", "credito"],
      // Não respondeu: com pedido em andamento, é cliente.
      ["sim", "credito"],
      ["oi?", "credito"],
      ["", "credito"],
      ["minhas comissões", "credito"],
    ];
    for (const [t, espera] of casos) expect(escolherAssunto(t, true), t).toBe(espera);
    // Sem pedido nenhum, quem fala de comissão ou do portal é parceiro.
    expect(escolherAssunto("quero ver as minhas comissões", false)).toBe("parceiro");
    expect(escolherAssunto("oi?", false)).toBe("credito");
  });

  it("assunto do pedido de crédito e simples menção a crédito", () => {
    for (const t of ["segue meu holerite", "já mandei a matrícula", "quero 300 mil", "minha simulação deu quanto?", "qual a taxa?"]) {
      expect(falaDoProprioCredito(t), t).toBe(true);
    }
    for (const t of ["qual a taxa para o meu cliente?", "meu cpf é 529.982.247-25", "os dois", "Blumenau SC", "sim"]) {
      expect(falaDoProprioCredito(t), t).toBe(false);
    }
    expect(mencionaCredito("como está o financiamento?")).toBe(true);
    expect(mencionaCredito("ainda dá para fazer o cadastro?")).toBe(false);
  });

  it("apagar os dados é outro pedido, não é o pare", () => {
    for (const t of [
      "quero excluir meu cadastro",
      "quero apagar meus dados",
      "remover meus dados",
      "pode apagar o cadastro",
      "apaga meu cadastro",
      "cancelar meu cadastro",
      "quero cancelar o meu cadastro",
      "exclusão dos meus dados",
    ]) {
      expect(pediuExclusao(t), t).toBe(true);
    }
    for (const t of ["pare", "não apague meu cadastro", "quero continuar o cadastro", "mandei os dados errados", "quero cadastrar"]) {
      expect(pediuExclusao(t), t).toBe(false);
    }
  });

  it("reconhece os jeitos de dizer pare", () => {
    for (const t of [
      "PARE",
      "PARE!!!",
      "pare por favor",
      "pare por favor de me mandar msg",
      "pare de me mandar mensagem",
      "Para de me mandar lembrete",
      "Pare de encher",
      "nao manda mais msg",
      "não quero mais lembrete",
      "não quero receber mais mensagens",
      "parem de mandar mensagem",
    ]) {
      expect(pediuParada(t), t).toBe(true);
    }
    for (const t of ["não quero parar", "para condomínio", "para mim os dois", "não recebi a mensagem", "me manda mensagem amanhã", "oi"]) {
      expect(pediuParada(t), t).toBe(false);
    }
  });

  it("depois do pare, só pedido claro reabre", () => {
    for (const t of ["Quero continuar o cadastro", "podemos retomar?", "pode voltar a me mandar mensagem", "quero ser parceiro", "quero continuar"]) {
      expect(pediuParaRetomar(t), t).toBe(true);
    }
    for (const t of [
      "oi",
      "por que vocês me mandaram isso?",
      "não quero continuar",
      "obrigado",
      "Quero continuar sem receber mensagens",
      "pode me mandar o que falta pra apagar meus dados?",
      "quero voltar atrás",
    ]) {
      expect(pediuParaRetomar(t), t).toBe(false);
    }
  });
});

const AGORA = new Date("2027-01-12T15:00:00Z");
const ha = (dias: number) => new Date(AGORA.getTime() - dias * 24 * 60 * 60 * 1000);
const fatos = (f: Partial<FatosDaEntrada>): FatosDaEntrada => ({
  texto: "oi",
  conversa: null,
  leadAtivo: null,
  temCadastro: false,
  bloqueado: false,
  agora: AGORA,
  ...f,
});
type Conversa = NonNullable<FatosDaEntrada["conversa"]>;
const conversa = (c: Partial<Conversa> = {}): Conversa => ({
  etapa: "coleta",
  situacao: "ativa",
  controle: { apresentou: true },
  humanoDesde: null,
  humanoMotivo: null,
  ultimaAtividadeEm: ha(1),
  ...c,
});
const cliente = { tipo: "nao_e_parceiro" };

describe("quem entra na conversa de parceiros", () => {
  it("número desconhecido só entra com pedido explícito", () => {
    expect(decidirEntrada(fatos({}))).toEqual(cliente);
    expect(decidirEntrada(fatos({ texto: "quero um crédito" }))).toEqual(cliente);
    expect(decidirEntrada(fatos({ texto: "quero ser parceiro" }))).toEqual({ tipo: "responder" });
  });

  it("quem está em parceiros entra com qualquer mensagem, se não for cliente em andamento", () => {
    expect(decidirEntrada(fatos({ temCadastro: true }))).toEqual({ tipo: "responder" });
    // Há parceiros que também têm pedido de crédito aberto: seguem como cliente.
    expect(decidirEntrada(fatos({ temCadastro: true, leadAtivo: { criadoEm: ha(3) } }))).toEqual(cliente);
  });

  it("sem pedido nenhum, o que fica no meio do caminho também recebe a pergunta", () => {
    const pergunta = { tipo: "responder", etapa: "identificacao" };
    for (const texto of ["não consigo entrar no portal", "minha comissão do cliente Pedro já caiu?"]) {
      expect(decidirEntrada(fatos({ texto })), texto).toEqual(pergunta);
      // Em `parceiros`, não há o que perguntar.
      expect(decidirEntrada(fatos({ texto, temCadastro: true })), texto).toEqual({ tipo: "responder" });
      // Com pedido em andamento, a dúvida é do cliente.
      expect(decidirEntrada(fatos({ texto, leadAtivo: { criadoEm: ha(3) } })), texto).toEqual(cliente);
    }
    const perguntada = conversa({ etapa: "identificacao", controle: { perguntouAssunto: true, semPedido: true } });
    const f = (texto: string) => decidirEntrada(fatos({ conversa: perguntada, texto }));
    expect(f("quero ser parceiro")).toEqual({ tipo: "responder", etapa: "apresentacao", escolheuParceria: true });
    expect(f("quero um empréstimo")).toEqual({ ...cliente, escolheuCredito: true });
    expect(f("quero ver minhas comissões")).toEqual({ tipo: "responder", etapa: "apresentacao", escolheuParceria: true });
    // "Pare" e exclusão são atendidos na conversa.
    expect(f("pare")).toEqual({ tipo: "responder" });
    // Escolheu o crédito: não pergunta de novo na dúvida, mas a parceria clara entra.
    const escolheu = conversa({ situacao: "concluida", etapa: "identificacao", controle: { perguntouAssunto: true, assunto: "credito" } });
    expect(decidirEntrada(fatos({ conversa: escolheu, texto: "não consigo entrar no portal" }))).toEqual(cliente);
    expect(decidirEntrada(fatos({ conversa: escolheu, texto: "quero ser parceiro" }))).toEqual({
      tipo: "responder",
      etapa: "apresentacao",
      escolheuParceria: true,
      reabrir: true,
    });
  });

  it("documento e assunto de crédito de quem tem pedido vão sempre para o atendimento de cliente", () => {
    const leadAtivo = { criadoEm: ha(20) };
    const noMeio = conversa({ controle: { apresentou: true, assunto: "parceiro" } });
    const f = (x: Partial<FatosDaEntrada>) => decidirEntrada(fatos({ conversa: noMeio, leadAtivo, ...x }));
    expect(f({ texto: "", temArquivo: true })).toEqual(cliente);
    expect(f({ texto: "segue meu holerite" })).toEqual(cliente);
    expect(f({ texto: "e o meu crédito, saiu?" })).toEqual(cliente);
    expect(f({ texto: "Marina Silva" })).toEqual({ tipo: "responder" });
    // Com a equipe na conversa de parceiro também não fica preso.
    expect(f({ texto: "", temArquivo: true, conversa: { ...noMeio, situacao: "humano", humanoDesde: ha(1) } })).toEqual(cliente);
  });

  it("\"os dois\" segue no crédito, e a equipe fica sabendo", () => {
    const perguntada = conversa({ etapa: "identificacao", controle: { perguntouAssunto: true } });
    expect(decidirEntrada(fatos({ conversa: perguntada, leadAtivo: { criadoEm: ha(3) }, texto: "os dois" }))).toEqual({
      ...cliente,
      escolheuCredito: true,
      tambemParceria: true,
    });
  });

  it("conversa parada há mais de 7 dias não segura quem fala de crédito", () => {
    const parada = conversa({ ultimaAtividadeEm: ha(200) });
    expect(decidirEntrada(fatos({ conversa: parada, texto: "quero um empréstimo de 300 mil com meu imóvel" }))).toEqual(cliente);
    expect(decidirEntrada(fatos({ conversa: parada, texto: "qual a taxa do financiamento?" }))).toEqual(cliente);
    expect(decidirEntrada(fatos({ conversa: parada, texto: "ainda dá para fazer o cadastro?" }))).toEqual({ tipo: "responder" });
    // Quem já é parceiro pergunta de crédito para os clientes; só o próprio sai daqui.
    expect(decidirEntrada(fatos({ conversa: parada, temCadastro: true, texto: "qual a taxa hoje?" }))).toEqual({ tipo: "responder" });
    expect(decidirEntrada(fatos({ conversa: parada, temCadastro: true, texto: "preciso de um empréstimo" }))).toEqual(cliente);
  });

  it("telefone que só consta em parceiros e pede crédito para si segue como cliente", () => {
    expect(decidirEntrada(fatos({ temCadastro: true, texto: "quero simular um crédito com garantia da minha casa" }))).toEqual(cliente);
  });

  it("cliente em andamento que fala em parceria recebe a pergunta uma vez só", () => {
    const leadAtivo = { criadoEm: ha(3) };
    const t = "quero ser parceiro";
    expect(decidirEntrada(fatos({ leadAtivo, texto: t }))).toEqual({ tipo: "responder", etapa: "identificacao" });

    const perguntada = conversa({ etapa: "identificacao", controle: { perguntouAssunto: true } });
    expect(decidirEntrada(fatos({ leadAtivo, conversa: perguntada, texto: "é do meu crédito" }))).toEqual({
      ...cliente,
      escolheuCredito: true,
    });
    expect(decidirEntrada(fatos({ leadAtivo, conversa: perguntada, texto: "ser parceiro" }))).toEqual({
      tipo: "responder",
      etapa: "apresentacao",
      escolheuParceria: true,
    });

    const escolheuCredito = conversa({ etapa: "identificacao", controle: { perguntouAssunto: true, assunto: "credito" } });
    expect(decidirEntrada(fatos({ leadAtivo, conversa: escolheuCredito, texto: "e a minha proposta?" }))).toEqual(cliente);
    // Pediu de novo, com todas as letras: entra sem repetir a pergunta.
    expect(decidirEntrada(fatos({ leadAtivo, conversa: escolheuCredito, texto: t }))).toEqual({
      tipo: "responder",
      etapa: "apresentacao",
      escolheuParceria: true,
    });
  });

  it("escolheu parceria e continua; simulou depois disso, volta a ser cliente", () => {
    const c = conversa({ controle: { apresentou: true, assunto: "parceiro" } });
    expect(decidirEntrada(fatos({ conversa: c, leadAtivo: { criadoEm: ha(20) } }))).toEqual({ tipo: "responder" });
    expect(decidirEntrada(fatos({ conversa: c, leadAtivo: { criadoEm: ha(0.5) } }))).toEqual(cliente);
    const antiga = conversa({ controle: c.controle, ultimaAtividadeEm: ha(10) });
    expect(decidirEntrada(fatos({ conversa: antiga, leadAtivo: { criadoEm: ha(20) } }))).toEqual(cliente);
  });

  it("conversa de parceiro antiga não segura quem fez uma simulação", () => {
    expect(decidirEntrada(fatos({ conversa: conversa(), leadAtivo: { criadoEm: ha(0.1) }, texto: "oi, simulei" }))).toEqual(cliente);
  });

  it("com a equipe, guarda sem responder; vencido o prazo, volta", () => {
    const com = (dias: number, motivo: string) => conversa({ situacao: "humano", humanoDesde: ha(dias), humanoMotivo: motivo });
    expect(decidirEntrada(fatos({ conversa: com(1, "x") }))).toEqual({ tipo: "guardar" });
    expect(decidirEntrada(fatos({ conversa: com(3.1, "x") }))).toEqual({ tipo: "responder", reabrir: true });
    expect(decidirEntrada(fatos({ conversa: com(3.1, EQUIPE_ASSUMIU) }))).toEqual({ tipo: "guardar" });
    expect(decidirEntrada(fatos({ conversa: com(7.1, EQUIPE_ASSUMIU) }))).toEqual({ tipo: "responder", reabrir: true });
    // O "pare" vale mesmo com a equipe na conversa.
    expect(decidirEntrada(fatos({ conversa: com(1, EQUIPE_ASSUMIU), texto: "pare" }))).toEqual({ tipo: "responder" });
    expect(humanoVenceu({ desde: null, motivo: null, agora: AGORA })).toBe(true);
  });

  it("depois do pare, silêncio; só o pedido claro da própria pessoa reabre", () => {
    const parou = conversa({ situacao: "parou", controle: { apresentou: true, parouAqui: true } });
    const f = (texto: string) => decidirEntrada(fatos({ conversa: parou, bloqueado: true, texto }));
    expect(f("oi, tem alguém aí?")).toEqual({ tipo: "guardar", avisarVolta: true });
    expect(f("ok")).toEqual({ tipo: "guardar" });
    expect(f("quero continuar o cadastro")).toEqual({ tipo: "responder", reabrir: true, desbloquear: true });
  });

  it("bloqueio que veio do atendimento de cliente não se desfaz por aqui", () => {
    expect(decidirEntrada(fatos({ bloqueado: true, texto: "quero ser parceiro" }))).toEqual(cliente);
  });

  it("encerrada há pouco: agradecimento não reabre, mensagem de verdade sim", () => {
    const c = conversa({ situacao: "concluida" });
    expect(decidirEntrada(fatos({ conversa: c, texto: "obrigado" }))).toEqual({ tipo: "guardar" });
    expect(decidirEntrada(fatos({ conversa: c, texto: "mudei de ideia" }))).toEqual({ tipo: "responder", reabrir: true });
  });
});
